-- Read-only preflight/post-deployment audit, run as an administrator.
-- Counts only: no names, email addresses, or encrypted message bodies.
-- Preserve existing excess records; do not automatically delete them.
SELECT 'caregivers' AS resource, user_id, count(*) AS stored_count, 2 AS allowed_count
  FROM public.caregivers
 GROUP BY user_id
HAVING count(*) > 2
UNION ALL
SELECT 'secret_messages', user_id, count(*), 2
  FROM public.messages
 GROUP BY user_id
HAVING count(*) > 2
ORDER BY resource, user_id;
