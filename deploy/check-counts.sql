-- Angka acuan migrasi Kosalla. Hasil di cPanel dan di server baru WAJIB sama.
-- cPanel :  psql -h localhost -U viriyadb_postgres -d viriyadb_kosalla -f check-counts.sql
-- Server :  docker exec -i <container-db> psql -U <user> -d <db> < check-counts.sql
SELECT 'tickets'            AS tabel, count(*) AS jumlah FROM tickets
UNION ALL SELECT 'ticket_comments',    count(*) FROM ticket_comments
UNION ALL SELECT 'ticket_attachments', count(*) FROM ticket_attachments
UNION ALL SELECT 'users',              count(*) FROM users
UNION ALL SELECT 'organizations',      count(*) FROM organizations
UNION ALL SELECT 'jobs',               count(*) FROM jobs
UNION ALL SELECT 'failed_jobs',        count(*) FROM failed_jobs;
