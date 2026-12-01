CREATE TABLE public.leaderboard_removals (
  competition_id uuid NOT NULL REFERENCES public.competitions ON DELETE CASCADE,
  handle text NOT NULL CHECK (handle = lower(btrim(handle)) AND length(handle) BETWEEN 1 AND 255),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 500),
  removed_by uuid REFERENCES public.users ON DELETE SET NULL,
  removed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (competition_id, handle)
);
ALTER TABLE public.leaderboard_removals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.leaderboard_removals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.leaderboard_removals TO authenticated, service_role;
CREATE POLICY super_admin_read_removals ON public.leaderboard_removals FOR SELECT
  TO authenticated USING (public.current_user_role() = 'SUPER_ADMIN');

-- All publication and removal paths take the same competition row lock. Readers
-- see either the previous complete snapshot or the newly committed one.
CREATE FUNCTION public.publish_ranked_snapshot(p_snapshot uuid, p_actor uuid, p_log boolean DEFAULT true)
RETURNS uuid LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  target public.leaderboard_snapshots;
BEGIN
  PERFORM 1 FROM public.competitions WHERE competition_id = (
    SELECT competition_id FROM public.leaderboard_snapshots WHERE snapshot_id = p_snapshot
  ) FOR UPDATE;
  SELECT * INTO STRICT target FROM public.leaderboard_snapshots WHERE snapshot_id = p_snapshot;
  IF target.status = 'SUPERSEDED' THEN
    RAISE EXCEPTION 'This snapshot was superseded. Generate a new snapshot.';
  END IF;
  UPDATE public.leaderboard_snapshots SET status = 'SUPERSEDED'
    WHERE competition_id = target.competition_id AND round_number = target.round_number
      AND snapshot_id <> p_snapshot AND status <> 'SUPERSEDED';
  UPDATE public.leaderboard_snapshots
    SET status = 'PUBLISHED', published_by = p_actor, published_at = now()
    WHERE snapshot_id = p_snapshot;
  UPDATE public.competitions SET status = 'PUBLISHED' WHERE competition_id = target.competition_id;
  IF p_log THEN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
      VALUES (p_actor, 'LEADERBOARD_PUBLISHED', 'leaderboard_snapshot', p_snapshot,
        jsonb_build_object('competition_id', target.competition_id, 'version', target.version));
  END IF;
  RETURN target.competition_id;
END;
$$;
REVOKE ALL ON FUNCTION public.publish_ranked_snapshot FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.publish_ranked_snapshot TO service_role;

CREATE FUNCTION public.save_ranked_snapshot(
  p_competition uuid, p_round integer, p_actor uuid, p_entries jsonb,
  p_publish boolean, p_audit_action text
) RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  new_id uuid;
  new_version integer;
  cutoff integer;
  entry_count integer;
BEGIN
  SELECT top_k INTO STRICT cutoff FROM public.competitions
    WHERE competition_id = p_competition FOR UPDATE;
  SELECT coalesce(max(version), 0) + 1 INTO new_version FROM public.leaderboard_snapshots
    WHERE competition_id = p_competition;
  INSERT INTO public.leaderboard_snapshots
    (competition_id, round_number, version, generated_by, approved_by, approved_at)
    VALUES (p_competition, p_round, new_version, p_actor,
      CASE WHEN p_publish THEN p_actor END, CASE WHEN p_publish THEN now() END)
    RETURNING snapshot_id INTO new_id;

  -- The input rank already encodes all configured tiebreakers. Re-rank its
  -- surviving tie groups so the cutoff also moves when a contestant is removed.
  WITH eligible AS (
    SELECT e.*, rank() OVER (ORDER BY e.overall_rank) AS new_rank,
      count(*) OVER (PARTITION BY e.overall_rank) AS tied
    FROM jsonb_to_recordset(p_entries) AS e(participant_id uuid, set_id uuid,
      overall_rank integer, total_score numeric, problems_solved integer, penalty numeric)
    JOIN public.participants p ON p.participant_id = e.participant_id
    WHERE p.competition_id = p_competition AND NOT EXISTS (
      SELECT 1 FROM public.leaderboard_removals r
      WHERE r.competition_id = p_competition AND r.handle = lower(btrim(p.external_id))
    )
  )
  INSERT INTO public.leaderboard_entries
    (snapshot_id, participant_id, set_id, overall_rank, total_score, problems_solved, penalty, qualification_status)
    SELECT new_id, participant_id, set_id, new_rank, total_score, problems_solved, penalty,
      CASE WHEN new_rank > cutoff THEN 'NOT_QUALIFIED'
           WHEN new_rank + tied - 1 > cutoff THEN 'BOUNDARY_REVIEW'
           ELSE 'QUALIFIED' END
    FROM eligible;
  GET DIAGNOSTICS entry_count = ROW_COUNT;
  IF p_publish THEN
    PERFORM public.publish_ranked_snapshot(new_id, p_actor, false);
  END IF;
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (p_actor, p_audit_action, 'leaderboard_snapshot', new_id, jsonb_build_object(
      'competition_id', p_competition, 'round_number', p_round, 'version', new_version, 'total_entries', entry_count));
  RETURN jsonb_build_object('snapshot_id', new_id, 'version', new_version, 'total_entries', entry_count);
END;
$$;
REVOKE ALL ON FUNCTION public.save_ranked_snapshot FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_ranked_snapshot TO service_role;

CREATE FUNCTION public.remove_leaderboard_participant(p_competition uuid, p_handle text, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  normalized text := lower(btrim(p_handle));
  target record;
  old_entries jsonb;
BEGIN
  IF public.current_user_role() IS DISTINCT FROM 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Super Admin access required.' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.competitions WHERE competition_id = p_competition FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.participants
    WHERE competition_id = p_competition AND lower(btrim(external_id)) = normalized) THEN
    RAISE EXCEPTION 'No participant with that handle was found in this competition.';
  END IF;
  INSERT INTO public.leaderboard_removals (competition_id, handle, reason, removed_by)
    VALUES (p_competition, normalized, btrim(p_reason), auth.uid()) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;

  -- Invalidate old publishable drafts, including rounds without live standings.
  UPDATE public.leaderboard_snapshots s SET status = 'SUPERSEDED'
    WHERE s.competition_id = p_competition AND s.status IN ('DRAFT', 'APPROVED')
      AND EXISTS (SELECT 1 FROM public.leaderboard_entries e JOIN public.participants p USING (participant_id)
        WHERE e.snapshot_id = s.snapshot_id AND lower(btrim(p.external_id)) = normalized);

  FOR target IN
    WITH affected_rounds AS (
      SELECT DISTINCT s.round_number FROM public.leaderboard_snapshots s
      JOIN public.leaderboard_entries e USING (snapshot_id)
      JOIN public.participants p USING (participant_id)
      WHERE s.competition_id = p_competition AND s.status = 'PUBLISHED'
        AND lower(btrim(p.external_id)) = normalized
    )
    SELECT DISTINCT ON (s.round_number) s.snapshot_id, s.round_number
    FROM public.leaderboard_snapshots s JOIN affected_rounds USING (round_number)
    WHERE s.competition_id = p_competition AND s.status = 'PUBLISHED'
    ORDER BY s.round_number, s.version DESC
  LOOP
    SELECT coalesce(jsonb_agg(to_jsonb(e)), '[]'::jsonb) INTO old_entries
      FROM public.leaderboard_entries e WHERE e.snapshot_id = target.snapshot_id;
    PERFORM public.save_ranked_snapshot(p_competition, target.round_number, auth.uid(),
      old_entries, true, 'LEADERBOARD_CORRECTED');
  END LOOP;
  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
    VALUES (auth.uid(), 'PARTICIPANT_REMOVED', 'competition', p_competition, jsonb_build_object('handle', normalized));
END;
$$;
REVOKE ALL ON FUNCTION public.remove_leaderboard_participant FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_leaderboard_participant TO authenticated;
