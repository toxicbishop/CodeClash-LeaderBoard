BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT plan(4);
SELECT ok(NOT has_table_privilege('anon', 'public.participant_roster', 'SELECT'),
  'unmatched roster entries are private');
SELECT ok(NOT has_table_privilege('authenticated', 'public.participant_roster', 'INSERT'),
  'imports must use the authorized function');
SELECT throws_ok($$SELECT public.import_participant_roster(gen_random_uuid(), '[]')$$,
  '42501', 'Super Admin access required.', 'a session without a Super Admin profile cannot import');

SELECT lives_ok($test$
DO $fixture$
DECLARE
  actor uuid := gen_random_uuid();
  comp uuid := gen_random_uuid();
  other_comp uuid := gen_random_uuid();
  set_a uuid := gen_random_uuid();
  set_b uuid := gen_random_uuid();
  upload_a uuid := gen_random_uuid();
  upload_b uuid := gen_random_uuid();
  fresh_id uuid;
  roster jsonb := '[{"handle":"ALICE","full_name":"Alice Rao"},{"handle":"bob","full_name":"Bob Wu"}]';
BEGIN
  INSERT INTO auth.users (id) VALUES (actor);
  INSERT INTO public.users (user_id, name, email, role) VALUES (actor, 'Admin', 'roster@fixture.invalid', 'SUPER_ADMIN');
  PERFORM set_config('request.jwt.claim.sub', actor::text, true);
  INSERT INTO public.competitions (competition_id, slug, competition_name, contest_date, created_by)
    VALUES (comp, 'roster-fixture', 'Roster', current_date, actor),
           (other_comp, 'roster-separate', 'Other', current_date, actor);
  INSERT INTO public.contest_sets (set_id, competition_id, set_name, set_code, hackerrank_slug)
    VALUES (set_a, comp, 'Set A', 'A', 'roster-a'), (set_b, other_comp, 'Set B', 'B', 'roster-b');
  INSERT INTO public.uploads (upload_id, competition_id, set_id, uploaded_by, hackerrank_slug)
    VALUES (upload_a, comp, set_a, actor, 'roster-a'), (upload_b, other_comp, set_b, actor, 'roster-b');
  INSERT INTO public.participants (competition_id, upload_id, set_id, external_id, participant_name)
    VALUES (comp, upload_a, set_a, 'Alice', 'Alice'), (other_comp, upload_b, set_b, 'Alice', 'Other Alice');
  ASSERT public.import_participant_roster(comp, roster) = 2;
  ASSERT public.import_participant_roster(comp, roster) = 0;
  ASSERT (SELECT participant_name = 'Alice Rao' AND external_id = 'Alice' FROM public.participants WHERE competition_id = comp);
  ASSERT (SELECT participant_name = 'Other Alice' FROM public.participants WHERE competition_id = other_comp);
  INSERT INTO public.participants (competition_id, upload_id, set_id, external_id, participant_name)
    VALUES (comp, upload_a, set_a, 'BoB', 'BoB') RETURNING participant_id INTO fresh_id;
  ASSERT (SELECT participant_name = 'Bob Wu' FROM public.participants WHERE participant_id = fresh_id);
  ASSERT public.import_participant_roster(comp, '[{"handle":"alice","full_name":"Alice Roy"}]') = 1;
  ASSERT (SELECT participant_name = 'Alice Roy' FROM public.participants WHERE competition_id = comp AND external_id = 'Alice');
  ASSERT (SELECT participant_name = 'Bob Wu' FROM public.participants WHERE participant_id = fresh_id);
  INSERT INTO public.participants (competition_id, upload_id, set_id, external_id, participant_name)
    VALUES (comp, upload_a, set_a, 'guest', 'Guest Name') RETURNING participant_id INTO fresh_id;
  ASSERT (SELECT participant_name = 'Guest Name' FROM public.participants WHERE participant_id = fresh_id);
  ASSERT (SELECT count(*) = 2 FROM public.audit_logs WHERE entity_id = comp AND action = 'PARTICIPANT_ROSTER_IMPORTED');
END
$fixture$
$test$, 'roster imports match existing and future participants, merge corrections, and isolate competitions');
SELECT * FROM finish();
ROLLBACK;
