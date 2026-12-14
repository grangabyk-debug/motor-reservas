-- Separate deployment step. Runs read-only reviews and writes audit metadata, not financial data.
select cron.schedule('hl-night-audit-review','*/5 * * * *','select private.hl_night_audit_worker();');
