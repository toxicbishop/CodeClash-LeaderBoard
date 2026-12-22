-- Install after the cutoff migration and Vault setup. Leave paused until sets are approved.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $install$
declare
  sync_job bigint;
  dispatch text := $job$
do $tick$
begin
  -- A live set may be waiting on a lease or retry delay. Only pause when none remain.
  if not exists (select 1 from public.live_hackerrank_sets) then
    perform cron.alter_job(job_id := jobid, active := false)
    from cron.job where jobname = 'hackerrank-live-sync' and username = current_user;
    return;
  end if;
  perform net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'hackerrank_sync_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'hackerrank_sync_secret')),
    body := jsonb_build_object('setId', s.set_id),
    timeout_milliseconds := 125000
  )
  from public.due_hackerrank_sets s;
end
$tick$;
$job$;
begin
  select jobid into sync_job from cron.job
    where jobname = 'hackerrank-live-sync' and username = current_user;
  if sync_job is null then
    sync_job := cron.schedule('hackerrank-live-sync', '30 seconds', dispatch);
  end if;
  perform cron.alter_job(job_id := sync_job, schedule := '30 seconds', command := dispatch, active := false);
end
$install$;
