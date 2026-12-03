-- Install once in the Supabase SQL editor after configuring the two Vault secrets.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule('hackerrank-live-sync', '5 seconds', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'hackerrank_sync_url'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'hackerrank_sync_secret')),
    body := jsonb_build_object('setId', s.set_id),
    timeout_milliseconds := 125000
  )
  from public.due_hackerrank_sets s;
$job$);
