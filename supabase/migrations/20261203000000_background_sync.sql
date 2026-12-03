-- Serialize ingestion per competition: different sets can contribute to the same snapshot.
create table public.contest_sync_leases (
  competition_id uuid primary key references public.competitions on delete cascade,
  set_id uuid not null references public.contest_sets on delete cascade,
  token uuid not null,
  expires_at timestamptz not null
);
alter table public.contest_sync_leases enable row level security;
revoke all on public.contest_sync_leases from public, anon, authenticated;
grant all on public.contest_sync_leases to service_role;

alter table public.contest_sets
  add column sync_next_at timestamptz,
  add column sync_succeeded_at timestamptz,
  add column sync_error text;

create view public.live_hackerrank_sets with (security_invoker = true) as
select s.set_id, s.competition_id, s.sync_next_at
from public.contest_sets s join public.competitions c using (competition_id)
where s.is_active and s.auto_sync_status = 'APPROVED'
  and coalesce(s.assigned_lab_admin_id, s.auto_sync_approved_by) is not null
  and nullif(btrim(s.lab_incharge_name), '') is not null
  and (c.status = 'PUBLISHED' or not exists (
    select 1 from public.leaderboard_snapshots p
    where p.competition_id = c.competition_id and p.published_at is not null
  ))
  and not exists (
    select 1 from public.leaderboard_snapshots p where p.competition_id = c.competition_id
      and p.status = 'PUBLISHED' and p.round_number > s.round_number
  );

create view public.due_hackerrank_sets with (security_invoker = true) as
select distinct on (s.competition_id) s.competition_id, s.set_id
from public.live_hackerrank_sets s
where (s.sync_next_at is null or s.sync_next_at <= now())
  and not exists (select 1 from public.contest_sync_leases l
    where l.competition_id = s.competition_id and l.expires_at > now())
order by s.competition_id, s.sync_next_at nulls first, s.set_id;
revoke all on public.live_hackerrank_sets, public.due_hackerrank_sets from public, anon, authenticated;
grant select on public.live_hackerrank_sets, public.due_hackerrank_sets to service_role;

create function public.claim_contest_sync(p_set uuid, p_token uuid, p_background boolean)
returns boolean language plpgsql set search_path = '' as $$
declare comp uuid;
begin
  select c.competition_id into comp from public.competitions c join public.contest_sets s using (competition_id)
    where s.set_id = p_set for update of c;
  if not found or (p_background and not exists (
    select 1 from public.due_hackerrank_sets where set_id = p_set
  )) then return false; end if;
  insert into public.contest_sync_leases as l values (comp, p_set, p_token, now() + interval '3 minutes')
    on conflict (competition_id) do update set set_id = excluded.set_id, token = excluded.token,
      expires_at = excluded.expires_at where l.expires_at <= now();
  if not found then return false; end if;
  -- A repeatedly timing-out set still goes to the back of the queue.
  update public.contest_sets set sync_next_at = now() where set_id = p_set;
  return true;
end;
$$;

-- Recheck ownership and approval inside each transaction that makes scores visible.
create function public.check_contest_sync(p_set uuid, p_token uuid, p_approved boolean)
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.competitions c join public.contest_sets s using (competition_id)
    where s.set_id = p_set for update of c, s;
  if not exists (select 1 from public.contest_sync_leases
      where set_id = p_set and token = p_token and expires_at > clock_timestamp())
    or (p_approved and not exists (select 1 from public.live_hackerrank_sets where set_id = p_set))
  then raise exception 'Sync expired or the contest set is no longer live.'; end if;
end;
$$;

create function public.finalize_contest_upload(p_set uuid, p_token uuid, p_upload uuid, p_status public.upload_status)
returns void language plpgsql set search_path = '' as $$
begin
  perform public.check_contest_sync(p_set, p_token, p_status = 'APPROVED');
  update public.uploads set status = p_status where upload_id = p_upload and set_id = p_set and status = 'SYNCING';
  if not found then raise exception 'Upload is no longer pending finalization.'; end if;
end;
$$;

create function public.save_synced_snapshot(p_set uuid, p_token uuid, p_competition uuid,
  p_round integer, p_actor uuid, p_entries jsonb, p_publish boolean, p_audit_action text)
returns jsonb language plpgsql set search_path = '' as $$
begin
  perform public.check_contest_sync(p_set, p_token, true);
  if not exists (select 1 from public.contest_sets
      where set_id = p_set and competition_id = p_competition and round_number = p_round)
    then raise exception 'The contest set changed rounds during sync.'; end if;
  return public.save_ranked_snapshot(p_competition,p_round,p_actor,p_entries,p_publish,p_audit_action);
end;
$$;

create function public.finish_contest_sync(p_set uuid, p_token uuid, p_success boolean, p_error text, p_delay integer)
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.competitions c join public.contest_sets s using (competition_id)
    where s.set_id = p_set for update of c;
  delete from public.contest_sync_leases where set_id = p_set and token = p_token;
  if found then
    update public.contest_sets set sync_next_at = now() + make_interval(secs => greatest(5, p_delay)),
      sync_succeeded_at = case when p_success then now() else sync_succeeded_at end,
      sync_error = left(p_error, 500) where set_id = p_set;
  end if;
end;
$$;

create function public.end_published_leaderboard(p_competition uuid)
returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.competitions where competition_id = p_competition for update;
  delete from public.contest_sync_leases where competition_id = p_competition;
  update public.leaderboard_snapshots set status = 'SUPERSEDED'
    where competition_id = p_competition and status = 'PUBLISHED';
  update public.competitions set status = 'APPROVED'
    where competition_id = p_competition and status = 'PUBLISHED';
end;
$$;

revoke all on function public.claim_contest_sync(uuid,uuid,boolean), public.check_contest_sync(uuid,uuid,boolean),
  public.finalize_contest_upload(uuid,uuid,uuid,public.upload_status), public.end_published_leaderboard(uuid),
  public.save_synced_snapshot(uuid,uuid,uuid,integer,uuid,jsonb,boolean,text),
  public.finish_contest_sync(uuid,uuid,boolean,text,integer) from public, anon, authenticated;
grant execute on function public.claim_contest_sync(uuid,uuid,boolean), public.check_contest_sync(uuid,uuid,boolean),
  public.finalize_contest_upload(uuid,uuid,uuid,public.upload_status), public.end_published_leaderboard(uuid),
  public.save_synced_snapshot(uuid,uuid,uuid,integer,uuid,jsonb,boolean,text),
  public.finish_contest_sync(uuid,uuid,boolean,text,integer) to service_role;
