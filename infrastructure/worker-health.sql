-- F02/F17/F18. Single read-only operator statement. No new grants.
-- Includes the previous due cutoff until today's business-local start time.
WITH due AS (
  SELECT s.business_id, s.branch_id, s.expires_at,
    local_now::date - CASE WHEN local_now::time >= local_start THEN 1 ELSE 2 END AS expected
  FROM planning_private.schedule s
  JOIN business b ON b.id=s.business_id
  CROSS JOIN LATERAL (SELECT now() AT TIME ZONE b.timezone AS local_now) clock
  WHERE s.enabled
), status AS (
  SELECT d.*, r.cutoff AS published, j.state, j.failure, j.attempt, j.lease_until,
    j.finished_at, j.started_at
  FROM due d
  LEFT JOIN forecast_run r ON r.id=planning_private.latest(d.business_id,d.branch_id)
  LEFT JOIN LATERAL (
    SELECT * FROM planning_private.job j WHERE j.branch_id=d.branch_id
      AND j.cutoff=d.expected ORDER BY attempt DESC LIMIT 1
  ) j ON true
)
SELECT count(*) AS enabled,
  count(*) FILTER (WHERE expires_at<=now()) AS expired,
  count(*) FILTER (WHERE published IS NULL OR published<expected) AS stale,
  count(*) FILTER (WHERE state='failed') AS failed,
  count(*) FILTER (WHERE state='failed' AND attempt=3) AS exhausted,
  count(*) FILTER (WHERE state='complete' AND attempt>1) AS recovered,
  (SELECT count(*) FROM planning_private.job
    WHERE state='running' AND lease_until<=now()) AS overdue_leases,
  (SELECT count(*) FROM planning_private.job
    WHERE failure='abandoned' AND finished_at>now()-interval '1 hour') AS abandoned_hour,
  coalesce(max(extract(epoch FROM finished_at-started_at)),0) AS max_duration_seconds,
  (SELECT count(*) FROM pg_stat_activity WHERE datname=current_database()
    AND wait_event_type='Lock' AND application_name IN ('stockflow-api','stockflow-scheduler')) AS lock_waiters
FROM status;
