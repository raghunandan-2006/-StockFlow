-- F02/F21. Owner-only metadata, read without renewing the session or locking a writer.
BEGIN;
CREATE FUNCTION identity_api.audit_history(session_hash bytea, filters jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE
  viewer membership;
  sites uuid[];
  selected_site uuid;
  selected_actor uuid;
  people_cursor uuid;
  anchor uuid;
  zone text;
  today date;
  first_day date;
  last_day date;
  all_sites boolean;
  result jsonb;
  -- Match both fields and the originating scope. A new writer requires explicit review.
  local_types constant jsonb := '{
    "sale.post":"sale","order.create":"purchase_order","order.submit":"purchase_order",
    "order.cancel":"purchase_order","order.receive":"goods_receipt","return.request":"return_item",
    "refund.post":"refund","forecast.publish":"forecast_run","reorder.approved":"recommendation",
    "reorder.rejected":"recommendation","retail.counts":"counts","retail.returns":"returns",
    "retail.decisions":"decisions","retail.adjustments":"adjustments","retail.reconcile":"reconcile",
    "retail.cancel":"cancel","retail.policy":"policy","retail.acknowledge":"acknowledge"}';
  shared_types constant jsonb := '{
    "products.save":"products","categories.save":"categories","tax_codes.save":"tax-codes",
    "suppliers.save":"suppliers","offers.save":"offers","catalog.import":"product",
    "employee.created":"employee","employee.updated":"employee","employee.activated":"employee",
    "employee.deactivated":"employee","invite.issued":"employee","role.assigned":"employee",
    "branches.assigned":"employee","reset.issued":"employee","reset.secured":"employee",
    "password.changed":"employee","password.reset":"employee","login.failed":"employee",
    "login.success":"employee","logout":"employee","reauth.failed":"employee",
    "owner.provisioned":"employee","session.rotated":"employee","session.revoked":"employee"}';
BEGIN
  SELECT m.* INTO viewer FROM auth_session s
    JOIN membership m ON (m.business_id,m.id)=(s.business_id,s.member_id)
    JOIN app_user u ON u.id=m.user_id
    WHERE s.token_digest=session_hash AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
      AND s.last_seen>statement_timestamp()-interval '30 minutes'
      AND m.active AND u.active AND u.password_digest IS NOT NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;
  sites:=identity_private.branches(viewer.id);
  IF cardinality(sites)=0 THEN RETURN NULL; END IF;
  IF viewer.role <> 'owner' THEN RAISE insufficient_privilege; END IF;

  IF jsonb_typeof(filters) IS DISTINCT FROM 'object' OR EXISTS (
    SELECT FROM jsonb_each(filters) f WHERE f.key NOT IN ('branch','actor','after','peopleAfter','action','from','to')
      OR jsonb_typeof(f.value)<>'string'
  ) THEN RAISE invalid_parameter_value; END IF;
  selected_site:=(filters->>'branch')::uuid;
  selected_actor:=(filters->>'actor')::uuid;
  anchor:=(filters->>'after')::uuid;
  people_cursor:=(filters->>'peopleAfter')::uuid;
  IF selected_site IS NOT NULL AND NOT selected_site=ANY(sites) THEN RAISE insufficient_privilege; END IF;
  all_sites:=selected_site IS NULL AND NOT EXISTS (
    SELECT FROM branch b WHERE b.business_id=viewer.business_id AND NOT b.id=ANY(sites)
  );
  IF filters?'action' AND NOT (local_types?(filters->>'action') OR shared_types?(filters->>'action'))
    THEN RAISE invalid_parameter_value; END IF;
  SELECT b.timezone INTO STRICT zone FROM business b WHERE b.id=viewer.business_id;
  today:=(statement_timestamp() AT TIME ZONE zone)::date;
  IF (filters?'from')<>(filters?'to') OR EXISTS (
    SELECT FROM jsonb_each_text(filters) d WHERE d.key IN ('from','to') AND d.value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  ) THEN RAISE invalid_parameter_value; END IF;
  first_day:=coalesce((filters->>'from')::date,today-29);
  last_day:=coalesce((filters->>'to')::date,today);
  IF last_day>today OR last_day-first_day NOT BETWEEN 0 AND 365 THEN RAISE invalid_parameter_value; END IF;

  -- Never join to login names or credential material for display. Mask out-of-scope actors.
  WITH staff AS MATERIALIZED (
    SELECT m.id,coalesce(m.display_name,'Staff member') AS name
    FROM membership m WHERE m.business_id=viewer.business_id
      AND EXISTS (SELECT FROM branch_assignment a WHERE a.member_id=m.id AND a.active)
      AND NOT EXISTS (SELECT FROM branch_assignment a WHERE a.member_id=m.id AND a.active AND NOT a.branch_id=ANY(sites))
  ), choices AS (
    SELECT id,name FROM staff WHERE people_cursor IS NULL OR id>people_cursor ORDER BY id LIMIT 26
  ), visible AS NOT MATERIALIZED (
    SELECT e.id,e.created_at,e.action,e.resource_type,e.resource_id,e.outcome,
      b.id AS branch_id,b.name AS branch_name,a.id AS actor_id,a.name AS actor_name
    FROM audit_event e
    LEFT JOIN branch b ON (b.business_id,b.id)=(e.business_id,e.branch_id)
    LEFT JOIN staff a ON a.id=e.actor_id
    WHERE e.business_id=viewer.business_id
      AND e.created_at >= (first_day::timestamp AT TIME ZONE zone)
      AND e.created_at < ((last_day+1)::timestamp AT TIME ZONE zone)
      AND (selected_actor IS NULL OR a.id=selected_actor)
      AND (NOT filters?'action' OR e.action=filters->>'action')
      AND (
        (b.id=ANY(sites) AND (selected_site IS NULL OR b.id=selected_site)
          AND e.resource_type=local_types->>e.action)
        OR (all_sites AND e.branch_id IS NULL AND e.resource_type=shared_types->>e.action
          AND (e.resource_type<>'employee' OR EXISTS(SELECT FROM staff t WHERE t.id=e.resource_id)))
      )
  ), boundary AS (
    SELECT created_at,id FROM visible WHERE id=anchor
  ), page AS (
    SELECT v.* FROM visible v WHERE anchor IS NULL OR (v.created_at,v.id)<(SELECT created_at,id FROM boundary)
    ORDER BY v.created_at DESC,v.id DESC LIMIT 26
  )
  SELECT CASE WHEN (selected_actor IS NOT NULL AND NOT EXISTS(SELECT FROM staff WHERE id=selected_actor))
    OR (people_cursor IS NOT NULL AND NOT EXISTS(SELECT FROM staff WHERE id=people_cursor))
    OR (anchor IS NOT NULL AND NOT EXISTS(SELECT FROM boundary)) THEN NULL
  ELSE jsonb_build_object(
    'role',viewer.role,'timezone',zone,'from',first_day,'to',last_day,'businessEvents',all_sites,
    'actions',(SELECT jsonb_agg(k ORDER BY k) FROM jsonb_object_keys(local_types||CASE WHEN all_sites THEN shared_types ELSE '{}'::jsonb END) k),
    'actors',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) ORDER BY c.id)
      FROM (SELECT * FROM choices ORDER BY id LIMIT 25) c),'[]'),
    'peopleAfter',CASE WHEN (SELECT count(*) FROM choices)>25 THEN (SELECT id FROM choices ORDER BY id OFFSET 24 LIMIT 1) END,
    'after',CASE WHEN (SELECT count(*) FROM page)>25 THEN (SELECT id FROM page ORDER BY created_at DESC,id DESC OFFSET 24 LIMIT 1) END,
    'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',p.id,'timestamp',p.created_at,'action',p.action,'resourceType',p.resource_type,
      'resourceId',p.resource_id,'outcome',p.outcome,
      'branch',CASE WHEN p.branch_id IS NOT NULL THEN jsonb_build_object('id',p.branch_id,'name',p.branch_name) END,
      'actor',CASE WHEN p.actor_id IS NOT NULL THEN jsonb_build_object('id',p.actor_id,'name',p.actor_name) END
      ) ORDER BY p.created_at DESC,p.id DESC) FROM (SELECT * FROM page ORDER BY created_at DESC,id DESC LIMIT 25) p),'[]')
  ) END INTO result;
  IF result IS NULL THEN RAISE insufficient_privilege; END IF;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION identity_api.audit_history(bytea,jsonb) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 12 $$;
COMMIT;
