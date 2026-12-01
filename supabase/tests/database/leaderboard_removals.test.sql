BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(4);

SELECT ok(NOT has_function_privilege('anon', 'public.remove_leaderboard_participant(uuid,text,text)', 'EXECUTE'),
  'anonymous callers cannot remove participants');
SELECT ok(NOT has_function_privilege('authenticated', 'public.save_ranked_snapshot(uuid,integer,uuid,jsonb,boolean,text)', 'EXECUTE'),
  'clients cannot publish arbitrary ranked rows');
SELECT throws_ok($$SELECT public.remove_leaderboard_participant(gen_random_uuid(), 'alice', 'reviewed')$$,
  '42501', 'Super Admin access required.', 'a session without an active Super Admin profile cannot remove anyone');

SELECT lives_ok($test$
DO $fixture$
DECLARE
  actor uuid := gen_random_uuid();
  comp uuid := gen_random_uuid();
  other_comp uuid := gen_random_uuid();
  set_a uuid := gen_random_uuid();
  upload_a uuid := gen_random_uuid();
  original uuid;
  corrected uuid;
  draft uuid;
  fresh_id uuid;
  rows jsonb;
  saved jsonb;
BEGIN
  INSERT INTO auth.users (id) VALUES (actor);
  INSERT INTO public.users (user_id, name, email, role) VALUES (actor, 'Admin', 'remove@fixture.invalid', 'SUPER_ADMIN');
  PERFORM set_config('request.jwt.claim.sub', actor::text, true);
  INSERT INTO public.competitions (competition_id, slug, competition_name, contest_date, created_by, top_k)
    VALUES (comp, 'remove-fixture', 'Test competition', current_date, actor, 2),
           (other_comp, 'separate-fixture', 'Other competition', current_date, actor, 2);
  INSERT INTO public.contest_sets (set_id, competition_id, set_name, set_code, hackerrank_slug)
    VALUES (set_a, comp, 'Set A', 'A', 'fixture-set');
  INSERT INTO public.uploads (upload_id, competition_id, set_id, uploaded_by, hackerrank_slug)
    VALUES (upload_a, comp, set_a, actor, 'fixture-set');
  INSERT INTO public.participants (competition_id, upload_id, set_id, external_id, participant_name)
    SELECT comp, upload_a, set_a, handle, handle FROM unnest(ARRAY['Alice','Bob','Cam','Dan']) AS handle;
  SELECT jsonb_agg(jsonb_build_object('participant_id', participant_id, 'set_id', set_a,
    'overall_rank', CASE external_id WHEN 'Alice' THEN 1 WHEN 'Dan' THEN 4 ELSE 2 END,
    'total_score', CASE external_id WHEN 'Alice' THEN 30 WHEN 'Dan' THEN 10 ELSE 20 END))
    INTO rows FROM public.participants WHERE competition_id = comp;
  original := (public.save_ranked_snapshot(comp, 1, actor, rows, true, 'TEST')->>'snapshot_id')::uuid;
  PERFORM public.save_ranked_snapshot(comp, 2, actor, rows, true, 'TEST');
  draft := (public.save_ranked_snapshot(comp, 3, actor, rows, false, 'TEST')->>'snapshot_id')::uuid;

  BEGIN
    PERFORM public.remove_leaderboard_participant(other_comp, 'Alice', 'wrong competition');
    RAISE EXCEPTION 'Unexpected cross-competition removal';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM = 'No participant with that handle was found in this competition.';
  END;
  PERFORM public.remove_leaderboard_participant(comp, ' aLIce ', 'Confirmed by reviewers');
  PERFORM public.remove_leaderboard_participant(comp, 'alice', 'Duplicate request');

  ASSERT (SELECT count(*) = 1 FROM public.audit_logs WHERE entity_id = comp AND action = 'PARTICIPANT_REMOVED');
  ASSERT (SELECT reason = 'Confirmed by reviewers' AND removed_by = actor FROM public.leaderboard_removals
    WHERE competition_id = comp AND handle = 'alice');
  ASSERT (SELECT count(*) = 5 FROM public.leaderboard_snapshots WHERE competition_id = comp);
  ASSERT (SELECT count(*) = 2 FROM public.leaderboard_snapshots WHERE competition_id = comp AND status = 'PUBLISHED');
  ASSERT (SELECT status = 'SUPERSEDED' FROM public.leaderboard_snapshots WHERE snapshot_id = draft);
  BEGIN
    PERFORM public.publish_ranked_snapshot(draft, actor);
    RAISE EXCEPTION 'Unexpected publication of invalid draft';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM = 'This snapshot was superseded. Generate a new snapshot.';
  END;
  ASSERT (SELECT count(*) = 4 FROM public.leaderboard_entries WHERE snapshot_id = original);
  SELECT snapshot_id INTO STRICT corrected FROM public.leaderboard_snapshots
    WHERE competition_id = comp AND round_number = 1 AND status = 'PUBLISHED';
  ASSERT (SELECT array_agg(overall_rank ORDER BY overall_rank) = ARRAY[1,1,3]
    FROM public.leaderboard_entries WHERE snapshot_id = corrected);
  ASSERT (SELECT count(*) = 2 FROM public.leaderboard_entries
    WHERE snapshot_id = corrected AND qualification_status = 'QUALIFIED');
  ASSERT NOT EXISTS (SELECT 1 FROM public.public_leaderboard WHERE competition_id = comp AND external_id = 'Alice');

  -- A new participant ID with the same handle cannot return in a later sync,
  -- even if it is the only row. The resulting empty snapshot is still published.
  INSERT INTO public.participants (competition_id, upload_id, set_id, external_id, participant_name)
    VALUES (comp, upload_a, set_a, 'ALICE', 'Another display name') RETURNING participant_id INTO fresh_id;
  saved := public.save_ranked_snapshot(comp, 1, actor, jsonb_build_array(jsonb_build_object(
    'participant_id', fresh_id, 'set_id', set_a, 'overall_rank', 1, 'total_score', 50)), true, 'TEST');
  ASSERT saved->>'total_entries' = '0';
  ASSERT (SELECT status = 'PUBLISHED' FROM public.leaderboard_snapshots WHERE snapshot_id = (saved->>'snapshot_id')::uuid);
END
$fixture$
$test$, 'removal corrects live rounds and qualifications, preserves history and survives retries and re-sync');
SELECT * FROM finish();
ROLLBACK;
