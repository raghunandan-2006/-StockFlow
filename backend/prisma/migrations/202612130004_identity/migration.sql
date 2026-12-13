BEGIN;
-- F01/F02/F03/F21. Preserve historical branch keys and restrict credentials to one tenant.
ALTER TABLE membership ADD UNIQUE (user_id),
  ADD COLUMN display_name text CHECK (length(btrim(display_name)) BETWEEN 1 AND 80),
  ADD COLUMN code_digest bytea UNIQUE CHECK (octet_length(code_digest)=32),
  ADD COLUMN code_expires timestamptz(3),
  ADD CHECK ((code_digest IS NULL) = (code_expires IS NULL));
ALTER TABLE branch_assignment ADD COLUMN active boolean NOT NULL DEFAULT true;
ALTER TABLE auth_session ADD COLUMN last_seen timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX session_member ON auth_session(business_id, member_id);

CREATE TABLE login_limit (
  bucket bytea PRIMARY KEY CHECK (octet_length(bucket)=32),
  attempts integer NOT NULL, started_at timestamptz(3) NOT NULL, retry_at timestamptz(3) NOT NULL
);
-- No trusted tenant exists for an unknown login, invalid code or throttled request.
CREATE TABLE anonymous_failure (
  request_id uuid PRIMARY KEY,
  action text NOT NULL CHECK (action IN ('login.failed','credential.throttled','code.failed')),
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TRIGGER failure_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON anonymous_failure
  FOR EACH STATEMENT EXECUTE FUNCTION reject_mutation();

CREATE SCHEMA identity_api;
CREATE SCHEMA identity_private;
REVOKE ALL ON SCHEMA identity_api, identity_private FROM PUBLIC;

CREATE FUNCTION identity_private.event(actor uuid, target uuid, operation text, rid uuid, result text DEFAULT 'success')
RETURNS void LANGUAGE sql AS $$
  INSERT INTO audit_event(business_id,actor_id,action,resource_type,resource_id,request_id,outcome)
    SELECT business_id,actor,operation,'employee',id,rid,result FROM membership WHERE id=target
$$;

CREATE FUNCTION identity_private.revoke_sessions(actor uuid, target uuid, rid uuid, only_digest bytea DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE auth_session SET revoked_at=clock_timestamp() WHERE member_id=target
    AND revoked_at IS NULL AND (only_digest IS NULL OR token_digest=only_digest);
  IF FOUND THEN PERFORM identity_private.event(actor,target,'session.revoked',rid); END IF;
END $$;

-- Transaction-scoped per-business lock. All identity writes re-read after acquiring it.
CREATE FUNCTION identity_private.lock_business(tenant uuid) RETURNS void LANGUAGE sql AS $$
  SELECT pg_advisory_xact_lock(hashtextextended(tenant::text, 301))
$$;
CREATE FUNCTION identity_private.branches(employee uuid) RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT ARRAY(SELECT branch_id FROM branch_assignment WHERE member_id=employee AND active ORDER BY branch_id)
$$;

CREATE FUNCTION identity_api.throttle(key_hash bytea, allowance integer, rid uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE t timestamptz:=clock_timestamp(); n integer;
BEGIN
  INSERT INTO login_limit AS l VALUES(key_hash,1,t,t)
    ON CONFLICT(bucket) DO UPDATE SET
      started_at=CASE WHEN l.started_at<=t-interval '15 minutes' THEN t ELSE l.started_at END,
      attempts=CASE WHEN l.started_at<=t-interval '15 minutes' THEN 1 ELSE l.attempts+1 END,
      retry_at=CASE WHEN l.started_at<=t-interval '15 minutes' THEN t
        WHEN l.attempts+1>=allowance THEN t+make_interval(secs=>5*power(2,least(l.attempts+1-allowance,6)))
        ELSE t END
    WHERE l.retry_at<=t RETURNING attempts INTO n;
  IF n IS NULL THEN
    INSERT INTO anonymous_failure(request_id,action) VALUES(rid,'credential.throttled');
    RETURN false;
  END IF;
  RETURN true;
END $$;

CREATE FUNCTION identity_api.credential(login text) RETURNS text LANGUAGE sql STABLE
SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
  SELECT password_digest FROM app_user WHERE login_name=login
$$;

CREATE FUNCTION identity_api.sign_in(login text, verified text, fresh bytea, previous bytea, rid uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE person membership; prior uuid;
BEGIN
  SELECT m.* INTO person FROM membership m JOIN app_user u ON m.user_id=u.id WHERE u.login_name=login;
  IF NOT FOUND THEN
    INSERT INTO anonymous_failure(request_id,action) VALUES(rid,'login.failed');
    RETURN false;
  END IF;
  PERFORM identity_private.lock_business(person.business_id);
  SELECT * INTO person FROM membership WHERE id=person.id;
  IF NOT person.active OR NOT EXISTS(SELECT FROM app_user WHERE id=person.user_id AND active AND password_digest=verified)
     OR cardinality(identity_private.branches(person.id))=0 THEN
    PERFORM identity_private.event(NULL,person.id,'login.failed',rid,'denied');
    RETURN false;
  END IF;
  SELECT member_id INTO prior FROM auth_session WHERE token_digest=previous;
  IF FOUND THEN PERFORM identity_private.revoke_sessions(prior,prior,rid,previous); END IF;
  INSERT INTO auth_session(business_id,member_id,token_digest,expires_at)
    VALUES(person.business_id,person.id,fresh,clock_timestamp()+interval '8 hours');
  PERFORM identity_private.event(person.id,person.id,'login.success',rid);
  RETURN true;
END $$;

CREATE FUNCTION identity_private.authenticate(digest bytea) RETURNS membership LANGUAGE plpgsql AS $$
DECLARE person membership;
BEGIN
  PERFORM identity_private.lock_business(s.business_id) FROM auth_session s WHERE s.token_digest=digest;
  SELECT m.* INTO person FROM auth_session s JOIN membership m ON m.id=s.member_id AND m.business_id=s.business_id
    JOIN app_user u ON u.id=m.user_id WHERE s.token_digest=digest AND s.revoked_at IS NULL
    AND s.expires_at>clock_timestamp() AND s.last_seen>clock_timestamp()-interval '30 minutes'
    AND u.active AND m.active AND u.password_digest IS NOT NULL
    AND cardinality(identity_private.branches(m.id))>0 FOR UPDATE OF s;
  IF FOUND THEN UPDATE auth_session SET last_seen=clock_timestamp() WHERE token_digest=digest; END IF;
  RETURN person;
END $$;

CREATE FUNCTION identity_api.current_employee(digest bytea) RETURNS jsonb LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE person membership:=identity_private.authenticate(digest);
BEGIN
  RETURN (SELECT jsonb_build_object('id',person.id,'login',u.login_name,'name',coalesce(person.display_name,u.login_name),
    'role',person.role,'business',b.name,'branches',(SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) ORDER BY s.name,s.id)
       FROM branch s WHERE s.id=ANY(identity_private.branches(person.id))))
    FROM app_user u JOIN business b ON b.id=person.business_id WHERE u.id=person.user_id);
END $$;

CREATE FUNCTION identity_api.end_session(digest bytea, replacement bytea, rid uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE person membership:=identity_private.authenticate(digest);
BEGIN
  IF person.id IS NULL THEN RETURN false; END IF;
  PERFORM identity_private.revoke_sessions(person.id,person.id,rid,digest);
  IF replacement IS NOT NULL THEN
    INSERT INTO auth_session(business_id,member_id,token_digest,expires_at)
      SELECT business_id,member_id,replacement,expires_at FROM auth_session WHERE token_digest=digest;
    PERFORM identity_private.event(person.id,person.id,'session.rotated',rid);
  ELSE
    PERFORM identity_private.event(person.id,person.id,'logout',rid);
  END IF;
  RETURN true;
END $$;

CREATE FUNCTION identity_private.visible(person membership, target membership) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT person.role='owner' AND person.business_id=target.business_id
    AND cardinality(identity_private.branches(target.id))>0
    AND identity_private.branches(target.id)<@identity_private.branches(person.id)
$$;

CREATE FUNCTION identity_api.directory(digest bytea, term text, cursor_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE person membership:=identity_private.authenticate(digest);
BEGIN
  IF person.id IS NULL THEN RETURN NULL; END IF;
  IF person.role<>'owner' THEN RETURN '{"error":"forbidden"}'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(list ORDER BY list.id),'[]') FROM (
    SELECT m.id,u.login_name AS login,coalesce(m.display_name,u.login_name) AS name,m.role,
      m.active AND u.active AS active,u.password_digest IS NULL AS pending,identity_private.branches(m.id) AS branches
      FROM membership m JOIN app_user u ON u.id=m.user_id
      WHERE m.business_id=person.business_id AND identity_private.visible(person,m)
      AND (cursor_id IS NULL OR m.id>cursor_id)
      AND strpos(lower(concat_ws(' ',u.login_name,m.display_name)),lower(term))>0
      ORDER BY m.id LIMIT 51) list);
END $$;

CREATE FUNCTION identity_api.save_employee(digest bytea, target_id uuid, login text, full_name text,
  new_role text, sites uuid[], enabled boolean, invitation bytea, rid uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE person membership:=identity_private.authenticate(digest); target membership; account uuid;
  changed boolean:=false; created boolean:=target_id IS NULL;
BEGIN
  IF person.id IS NULL THEN RETURN 'unauthorized'; END IF;
  IF person.role<>'owner' OR coalesce(cardinality(sites),0)=0 OR NOT sites<@identity_private.branches(person.id)
    THEN RETURN 'forbidden'; END IF;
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
    IF NOT FOUND OR NOT identity_private.visible(person,target) THEN RETURN 'forbidden'; END IF;
    -- Pending invitations cannot serve as a replacement owner.
    IF target.active AND target.role='owner' AND (NOT enabled OR new_role<>'owner')
      AND NOT EXISTS(SELECT FROM membership m JOIN app_user u ON u.id=m.user_id
        WHERE m.business_id=person.business_id AND m.id<>target.id AND m.role='owner' AND m.active AND u.active
        AND u.password_digest IS NOT NULL AND cardinality(identity_private.branches(m.id))>0)
      THEN RETURN 'last_owner'; END IF;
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

CREATE FUNCTION identity_api.password_action(digest bytea, verified text, target_id uuid,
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
    UPDATE app_user SET password_digest=replacement WHERE id=person.user_id;
    UPDATE membership SET code_digest=NULL,code_expires=NULL WHERE id=person.id;
    PERFORM identity_private.event(person.id,person.id,'password.changed',rid);
  ELSE
    SELECT * INTO target FROM membership WHERE id=target_id AND business_id=person.business_id AND active;
    IF NOT FOUND OR target.id=person.id OR NOT identity_private.visible(person,target) THEN RETURN 'forbidden'; END IF;
    UPDATE membership SET code_digest=reset_code,code_expires=clock_timestamp()+interval '15 minutes' WHERE id=target.id;
    PERFORM identity_private.event(person.id,target.id,'reset.issued',rid);
  END IF;
  PERFORM identity_private.revoke_sessions(person.id,target.id,rid);
  RETURN 'ok';
END $$;

CREATE FUNCTION identity_api.redeem(code_hash bytea, replacement text, rid uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE target membership;
BEGIN
  PERFORM identity_private.lock_business(business_id) FROM membership WHERE code_digest=code_hash;
  UPDATE membership m SET code_digest=NULL,code_expires=NULL
    WHERE m.code_digest=code_hash AND m.code_expires>clock_timestamp() AND m.active
      AND cardinality(identity_private.branches(m.id))>0 AND EXISTS(SELECT FROM app_user WHERE id=m.user_id AND active)
    RETURNING * INTO target;
  IF NOT FOUND THEN
    INSERT INTO anonymous_failure(request_id,action) VALUES(rid,'code.failed');
    RETURN false;
  END IF;
  UPDATE app_user SET password_digest=replacement WHERE id=target.user_id;
  PERFORM identity_private.revoke_sessions(target.id,target.id,rid);
  PERFORM identity_private.event(target.id,target.id,'password.reset',rid);
  RETURN true;
END $$;

-- Operator-only bootstrap for an existing business and branch, never granted to the web login.
CREATE FUNCTION identity_private.bootstrap(tenant uuid, site uuid, login text, full_name text, credential text, rid uuid)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE account uuid; employee uuid;
BEGIN
  PERFORM identity_private.lock_business(tenant);
  IF EXISTS(SELECT FROM membership WHERE business_id=tenant) OR credential IS NULL THEN
    RAISE EXCEPTION 'bootstrap unavailable';
  END IF;
  INSERT INTO app_user(login_name,password_digest) VALUES(login,credential) RETURNING id INTO account;
  INSERT INTO membership(business_id,user_id,role,display_name) VALUES(tenant,account,'owner',full_name) RETURNING id INTO employee;
  INSERT INTO branch_assignment(business_id,branch_id,member_id) VALUES(tenant,site,employee);
  PERFORM identity_private.event(employee,employee,'owner.provisioned',rid);
  RETURN employee;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity_private,identity_api FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 4 $$;

-- Preserve Phase 2 posting and its grants. Require a current branch assignment even for replay.
CREATE OR REPLACE FUNCTION post_sale(tenant uuid, site uuid, employee uuid, item uuid, units numeric, request uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
DECLARE
  sale_key uuid := gen_random_uuid(); line_key uuid := gen_random_uuid(); replay idempotency_record;
  details jsonb := jsonb_build_object('item', item, 'units', units); catalog product; batch lot;
  pending numeric := units; taken numeric; local_day date; billing_currency text; tax_rate numeric; subtotal numeric;
BEGIN
  IF units IS NULL OR units <= 0 OR units >= 1000000000000 OR scale(units) > 3 THEN RAISE EXCEPTION 'invalid quantity' USING ERRCODE='23514'; END IF;
  PERFORM 1 FROM branch_assignment a JOIN membership m ON m.id=a.member_id JOIN app_user u ON u.id=m.user_id
    JOIN role_permission p ON p.role=m.role AND p.permission='sale.post'
    WHERE a.business_id=tenant AND a.branch_id=site AND a.member_id=employee AND a.active AND m.active AND u.active FOR SHARE OF a,m,u,p;
  IF NOT FOUND THEN RAISE EXCEPTION 'assignment required' USING ERRCODE='42501'; END IF;
  INSERT INTO idempotency_record (business_id,branch_id,actor_id,operation,request_key,payload,sale_id)
    VALUES (tenant,site,employee,'sale.post',request,details,sale_key)
    ON CONFLICT (business_id,branch_id,actor_id,operation,request_key) DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO STRICT replay FROM idempotency_record WHERE business_id=tenant AND branch_id=site
      AND actor_id=employee AND operation='sale.post' AND request_key=request;
    IF replay.payload <> details THEN RAISE EXCEPTION 'idempotency payload conflict' USING ERRCODE='23505'; END IF;
    RETURN replay.sale_id;
  END IF;
  SELECT * INTO STRICT catalog FROM product WHERE business_id=tenant AND id=item AND active FOR UPDATE;
  IF catalog.unit='each' AND trunc(units) <> units THEN RAISE EXCEPTION 'whole units required' USING ERRCODE='23514'; END IF;
  SELECT currency, (clock_timestamp() AT TIME ZONE timezone)::date INTO STRICT billing_currency,local_day FROM business WHERE id=tenant FOR SHARE;
  SELECT rate INTO STRICT tax_rate FROM tax_code WHERE id=catalog.tax_id FOR SHARE;
  subtotal := round(catalog.unit_price * units,2);
  INSERT INTO sale (id,business_id,branch_id,actor_id,currency) VALUES (sale_key,tenant,site,employee,billing_currency);
  INSERT INTO sale_line (id,business_id,branch_id,sale_id,product_id,quantity,unit_price,rate,discount,net,tax)
    VALUES (line_key,tenant,site,sale_key,item,units,catalog.unit_price,tax_rate,0,subtotal,round(subtotal*tax_rate/100,2));
  FOR batch IN SELECT * FROM lot WHERE business_id=tenant AND branch_id=site AND product_id=item
      AND on_hand>0 AND NOT quarantined AND (expiry IS NULL OR expiry>local_day)
      ORDER BY expiry ASC NULLS LAST,id FOR UPDATE
  LOOP
    taken := least(pending,batch.on_hand);
    INSERT INTO allocation (business_id,branch_id,line_id,product_id,lot_id,quantity,unit_cost)
      VALUES (tenant,site,line_key,item,batch.id,taken,batch.unit_cost);
    pending := pending-taken;
    EXIT WHEN pending=0;
  END LOOP;
  IF pending<>0 THEN RAISE EXCEPTION 'insufficient sellable inventory' USING ERRCODE='23514'; END IF;
  INSERT INTO audit_event (business_id,branch_id,actor_id,action,resource_type,resource_id,request_id,outcome)
    VALUES (tenant,site,employee,'sale.post','sale',sale_key,request,'success');
  RETURN sale_key;
END $$;
COMMIT;
