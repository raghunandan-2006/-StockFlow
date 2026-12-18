BEGIN;
-- F01–F03/F21. Keep owner-only visibility (including recovery and audit) unchanged.
-- authenticate takes the transaction-scoped business lock before resolving either party.
SET LOCAL search_path=pg_catalog,public,pg_temp;
CREATE FUNCTION identity_private.staff_target(person membership, target membership)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT identity_private.visible(person,target) OR (
    person.role='manager' AND target.role='cashier' AND person.business_id=target.business_id
    AND person.user_id<>target.user_id AND cardinality(identity_private.branches(target.id))>0
    AND identity_private.branches(target.id)<@identity_private.branches(person.id)
    -- Membership has UNIQUE(user_id). Fail closed even if that invariant changes later.
    AND NOT EXISTS(SELECT FROM membership other WHERE other.user_id=target.user_id AND other.id<>target.id)
  )
$$;
REVOKE ALL ON FUNCTION identity_private.staff_target(membership,membership) FROM PUBLIC;

CREATE OR REPLACE FUNCTION identity_api.directory(digest bytea, term text, cursor_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE person membership:=identity_private.authenticate(digest);
BEGIN
  IF person.id IS NULL THEN RETURN NULL; END IF;
  IF person.role NOT IN ('owner','manager') THEN RETURN '{"error":"forbidden"}'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(list ORDER BY list.id),'[]') FROM (
    SELECT m.id,u.login_name AS login,coalesce(m.display_name,u.login_name) AS name,m.role,
      m.active AND u.active AS active,u.password_digest IS NULL AS pending,identity_private.branches(m.id) AS branches
      FROM membership m JOIN app_user u ON u.id=m.user_id
      WHERE m.business_id=person.business_id AND identity_private.staff_target(person,m)
      AND (cursor_id IS NULL OR m.id>cursor_id)
      AND strpos(lower(concat_ws(' ',u.login_name,m.display_name)),lower(term))>0
      ORDER BY m.id LIMIT 51) list);
END $$;

CREATE OR REPLACE FUNCTION identity_api.save_employee(digest bytea, target_id uuid, login text, full_name text,
  new_role text, sites uuid[], enabled boolean, invitation bytea, rid uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE person membership:=identity_private.authenticate(digest); target membership; account uuid;
  changed boolean:=false; created boolean:=target_id IS NULL;
BEGIN
  IF person.id IS NULL THEN RETURN 'unauthorized'; END IF;
  IF person.role NOT IN ('owner','manager') OR coalesce(cardinality(sites),0)=0 OR NOT sites<@identity_private.branches(person.id)
    THEN RETURN 'forbidden'; END IF;
  IF person.role='manager' THEN
    IF new_role IS DISTINCT FROM 'cashier' OR (created AND invitation IS NULL) THEN RETURN 'forbidden'; END IF;
    -- No delegated assignment may strand a cashier without full-scope owner recovery.
    IF NOT EXISTS (SELECT FROM membership m JOIN app_user u ON u.id=m.user_id
        WHERE m.business_id=person.business_id AND m.role='owner' AND m.active AND u.active
          AND u.password_digest IS NOT NULL AND sites<@identity_private.branches(m.id))
      THEN RETURN 'forbidden'; END IF;
  END IF;
  IF created THEN
    INSERT INTO app_user(login_name) VALUES(login) ON CONFLICT DO NOTHING RETURNING id INTO account;
    IF NOT FOUND THEN RETURN 'conflict'; END IF;
    INSERT INTO membership(business_id,user_id,role,display_name,code_digest,code_expires)
      VALUES(person.business_id,account,new_role,full_name,invitation,clock_timestamp()+interval '15 minutes')
      RETURNING * INTO target;
    PERFORM identity_private.event(person.id,target.id,'employee.created',rid);
    PERFORM identity_private.event(person.id,target.id,'invite.issued',rid);
  ELSE
    SELECT * INTO target FROM membership WHERE id=target_id AND business_id=person.business_id;
    IF NOT FOUND OR NOT identity_private.staff_target(person,target) THEN RETURN 'forbidden'; END IF;
    -- Pending invitations cannot serve as a replacement owner.
    IF target.active AND target.role='owner' AND (NOT enabled OR new_role<>'owner')
      AND NOT EXISTS(SELECT FROM membership m JOIN app_user u ON u.id=m.user_id
        WHERE m.business_id=person.business_id AND m.id<>target.id AND m.role='owner' AND m.active AND u.active
        AND u.password_digest IS NOT NULL AND cardinality(identity_private.branches(m.id))>0)
      THEN RETURN 'last_owner'; END IF;
    -- Only a self-edit can remove the acting owner's coverage. Peer edits leave
    -- the acting owner in scope. Check disabled pending accounts too, for reactivation.
    IF target.id=person.id AND EXISTS (
      SELECT FROM membership pending JOIN app_user pu ON pu.id=pending.user_id
      WHERE pending.business_id=person.business_id AND pu.active AND pu.password_digest IS NULL
        AND identity_private.visible(person,pending)
        AND NOT (enabled AND new_role='owner' AND identity_private.branches(pending.id)<@sites)
        AND NOT identity_private.has_recovery_owner(pending,person.id)
    ) THEN RETURN 'recovery_owner_required'; END IF;
    IF target.active<>enabled THEN
      changed:=true;
      PERFORM identity_private.event(person.id,target.id,CASE WHEN enabled THEN 'employee.activated' ELSE 'employee.deactivated' END,rid);
    END IF;
    UPDATE membership SET display_name=full_name,role=new_role,active=enabled WHERE id=target.id;
    PERFORM identity_private.event(person.id,target.id,'employee.updated',rid);
  END IF;
  IF created OR target.role<>new_role THEN
    changed:=true;
    PERFORM identity_private.event(person.id,target.id,'role.assigned',rid);
  END IF;
  IF created OR NOT (identity_private.branches(target.id) @> sites AND identity_private.branches(target.id) <@ sites) THEN
    changed:=true;
    UPDATE branch_assignment SET active=false WHERE member_id=target.id AND active AND NOT branch_id=ANY(sites);
    INSERT INTO branch_assignment(business_id,branch_id,member_id)
      SELECT person.business_id,site,target.id FROM unnest(sites) site
      ON CONFLICT(business_id,branch_id,member_id) DO UPDATE SET active=true;
    PERFORM identity_private.event(person.id,target.id,'branches.assigned',rid);
  END IF;
  IF changed AND NOT created THEN
    UPDATE membership SET code_digest=NULL,code_expires=NULL WHERE id=target.id;
    PERFORM identity_private.revoke_sessions(person.id,target.id,rid);
  END IF;
  RETURN 'ok';
END $$;

CREATE OR REPLACE FUNCTION identity_api.password_action(digest bytea, verified text, target_id uuid,
  replacement text, reset_code bytea, rid uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE person membership:=identity_private.authenticate(digest); target membership;
BEGIN
  IF person.id IS NULL THEN RETURN 'unauthorized'; END IF;
  IF NOT EXISTS(SELECT FROM app_user WHERE id=person.user_id AND password_digest=verified) THEN
    PERFORM identity_private.event(person.id,person.id,'reauth.failed',rid,'denied');
    RETURN 'reauth_failed';
  END IF;
  IF target_id IS NULL THEN
    target:=person;
    IF replacement IS NULL THEN RETURN 'forbidden'; END IF;
    UPDATE app_user SET password_digest=replacement WHERE id=person.user_id;
    UPDATE membership SET code_digest=NULL,code_expires=NULL WHERE id=person.id;
    PERFORM identity_private.event(person.id,person.id,'password.changed',rid);
  ELSE
    SELECT * INTO target FROM membership WHERE id=target_id AND business_id=person.business_id AND active;
    IF NOT FOUND OR target.id=person.id OR NOT identity_private.staff_target(person,target) THEN RETURN 'forbidden'; END IF;
    -- Retire the verifier permanently, even after expiry or permission changes.
    IF person.role='manager' AND NOT identity_private.has_recovery_owner(target,person.id)
      THEN RETURN 'forbidden'; END IF;
    IF reset_code IS NULL OR NOT EXISTS (SELECT FROM app_user WHERE id=target.user_id AND active)
      THEN RETURN 'forbidden'; END IF;
    UPDATE app_user SET password_digest=NULL WHERE id=target.user_id;
    UPDATE membership SET code_digest=reset_code,code_expires=clock_timestamp()+interval '15 minutes' WHERE id=target.id;
    PERFORM identity_private.event(person.id,target.id,'reset.issued',rid);
  END IF;
  PERFORM identity_private.revoke_sessions(person.id,target.id,rid);
  RETURN 'ok';
END $$;

CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 14 $$;
COMMIT;
