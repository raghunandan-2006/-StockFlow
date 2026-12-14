-- F02/F07/F14/F21. Retire the actor-ID posting entry point from all service roles.
BEGIN;
DO $$
DECLARE grantee_role record;
BEGIN
  FOR grantee_role IN
    SELECT DISTINCT acl.grantee, r.rolname
    FROM pg_catalog.pg_proc p
    CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) acl
    LEFT JOIN pg_catalog.pg_roles r ON r.oid=acl.grantee
    WHERE p.oid='public.post_sale(uuid,uuid,uuid,uuid,numeric,uuid)'::pg_catalog.regprocedure
      AND acl.grantee<>p.proowner AND acl.privilege_type='EXECUTE'
  LOOP
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.post_sale(uuid,uuid,uuid,uuid,numeric,uuid) FROM '
      || CASE WHEN grantee_role.grantee=0 THEN 'PUBLIC' ELSE pg_catalog.quote_ident(grantee_role.rolname) END
      || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.stockflow_schema_version() RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT 8 $$;
COMMIT;
