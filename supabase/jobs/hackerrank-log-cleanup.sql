-- Install independently so the sync job can stay paused.
create extension if not exists pg_cron;

select cron.schedule('hackerrank-log-cleanup', '16 * * * *', $job$
  with retention as materialized (
    select now() - case
      when pg_database_size(current_database()) >= 400000000 then interval '1 hour'
      else interval '24 hours'
    end as cutoff
  )
  delete from cron.job_run_details as run
  using cron.job as job, retention
  where run.jobid = job.jobid
    and job.username = current_user
    and job.jobname in ('hackerrank-live-sync', 'hackerrank-log-cleanup')
    and run.end_time < retention.cutoff;
$job$);
