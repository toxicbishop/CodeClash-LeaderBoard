-- Keep the published results online. Only the sync window expires at midnight IST.
create or replace view public.open_hackerrank_competitions with (security_invoker = true) as
select c.competition_id
from public.competitions c
where c.contest_date >= (statement_timestamp() at time zone 'Asia/Kolkata')::date
  and (c.status = 'PUBLISHED' or not exists (
    select 1 from public.leaderboard_snapshots p
    where p.competition_id = c.competition_id and p.published_at is not null
  ));
revoke all on public.open_hackerrank_competitions from public, anon, authenticated;
grant select on public.open_hackerrank_competitions to service_role;

-- The dispatcher, claim and pre-publication checks all read this view.
create or replace view public.live_hackerrank_sets with (security_invoker = true) as
select s.set_id, s.competition_id, s.sync_next_at
from public.contest_sets s join public.open_hackerrank_competitions c using (competition_id)
where s.is_active and s.auto_sync_status = 'APPROVED'
  and coalesce(s.assigned_lab_admin_id, s.auto_sync_approved_by) is not null
  and nullif(btrim(s.lab_incharge_name), '') is not null
  and not exists (
    select 1 from public.leaderboard_snapshots p where p.competition_id = c.competition_id
      and p.status = 'PUBLISHED' and p.round_number > s.round_number
  );

create or replace function public.claim_contest_sync(p_set uuid, p_token uuid, p_background boolean)
returns boolean language plpgsql set search_path = '' as $$
declare comp uuid;
begin
  select c.competition_id into comp from public.competitions c join public.contest_sets s using (competition_id)
    where s.set_id = p_set for update of c;
  if not found or (p_background and not exists (
    select 1 from public.due_hackerrank_sets where set_id = p_set
  )) then return false; end if;
  -- Browser imports may request initial approval, but must stop retrying a closed competition.
  if not p_background and not exists (
    select 1 from public.open_hackerrank_competitions where competition_id = comp
  ) then return null; end if;
  insert into public.contest_sync_leases as l values (comp, p_set, p_token, now() + interval '3 minutes')
    on conflict (competition_id) do update set set_id = excluded.set_id, token = excluded.token,
      expires_at = excluded.expires_at where l.expires_at <= now();
  if not found then return false; end if;
  -- A repeatedly timing-out set still goes to the back of the queue.
  update public.contest_sets set sync_next_at = now() where set_id = p_set;
  return true;
end;
$$;
