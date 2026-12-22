begin;
create extension if not exists pgtap with schema extensions;
select plan(2);
select ok(not has_function_privilege('authenticated', 'public.claim_contest_sync(uuid,uuid,boolean)', 'execute'),
  'only the backend can claim a sync');
select lives_ok($test$
do $fixture$
declare
  actor uuid := gen_random_uuid();
  comp uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  token uuid := gen_random_uuid();
  replacement uuid := gen_random_uuid();
  today_ist date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
begin
  insert into auth.users (id) values (actor);
  insert into public.users (user_id,name,email,role) values (actor,'Admin','jobs@example.invalid','SUPER_ADMIN');
  insert into public.competitions (competition_id,slug,competition_name,contest_date,created_by)
    values (comp,'sync-test','Sync test',today_ist,actor);
  insert into public.contest_sets (set_id,competition_id,set_code,set_name,hackerrank_slug,
    assigned_lab_admin_id,lab_incharge_name) values (a,comp,'A','Set A','a',actor,'Admin'),
    (b,comp,'B','Set B','b',actor,'Admin');
  assert not public.claim_contest_sync(a,token,true), 'pending set cannot run unattended';
  update public.contest_sets set auto_sync_status = 'APPROVED' where set_id = a;
  assert public.claim_contest_sync(a,token,true), 'approved set can start before first publication';
  assert not public.claim_contest_sync(b,replacement,false), 'manual imports share the competition lock';
  update public.contest_sync_leases set expires_at = now() - interval '1 second' where set_id = a;
  assert public.claim_contest_sync(a,replacement,true), 'a crashed worker can be replaced';
  perform public.finish_contest_sync(a,token,true,null,5);
  assert exists (select 1 from public.contest_sync_leases l where l.token = replacement);
  assert (select sync_succeeded_at is null from public.contest_sets where set_id = a);
  update public.contest_sets set auto_sync_status = 'REJECTED' where set_id = a;
  begin
    perform public.check_contest_sync(a,replacement,true);
    raise exception 'unexpected approval';
  exception when raise_exception then
    if sqlerrm <> 'Sync expired or the contest set is no longer live.' then raise; end if;
  end;
  perform public.finish_contest_sync(a,replacement,false,'Retry later',90);
  update public.contest_sets set auto_sync_status = 'APPROVED' where set_id in (a,b);
  assert not public.claim_contest_sync(a,token,true), 'retry delay survives new invocations';
  assert public.claim_contest_sync(b,token,true), 'another set gets its turn';
  perform public.save_synced_snapshot(b,token,comp,1,actor,'[]',true,'LEADERBOARD_AUTO_PUBLISHED');
  perform public.finish_contest_sync(b,token,true,null,5);
  assert (select sync_succeeded_at is not null from public.contest_sets where set_id = b);
  assert exists (select 1 from public.live_hackerrank_sets where competition_id = comp),
    'a cooldown does not mean the competition has ended';
  update public.contest_sets set sync_next_at = null where set_id = b;
  assert public.claim_contest_sync(b,token,true);
  update public.competitions set contest_date = today_ist - 1 where competition_id = comp;
  assert not exists (select 1 from public.live_hackerrank_sets where competition_id = comp),
    'past contest dates expire even if standings remain published';
  begin
    perform public.check_contest_sync(b,token,true);
    raise exception 'late sync accepted';
  exception when raise_exception then
    if sqlerrm <> 'Sync expired or the contest set is no longer live.' then raise; end if;
  end;
  perform public.finish_contest_sync(b,token,false,'Expired',30);
  update public.contest_sets set sync_next_at = null where set_id = b;
  assert not public.claim_contest_sync(b,token,true), 'no unattended sync after midnight';
  assert public.claim_contest_sync(b,token,false) is null, 'an open upload tab cannot restart sync';
  assert exists (select 1 from public.leaderboard_snapshots where competition_id = comp and status = 'PUBLISHED');
  update public.competitions set contest_date = today_ist where competition_id = comp;
  assert exists (select 1 from public.due_hackerrank_sets where competition_id = comp);
  perform public.end_published_leaderboard(comp);
  assert not exists (select 1 from public.live_hackerrank_sets where competition_id = comp),
    'ending a published contest stops unattended work';
end
$fixture$
$test$, 'background sync respects approval, serialization, expiry, retry delays and contest end');
select * from finish();
rollback;
