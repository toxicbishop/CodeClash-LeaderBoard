CREATE TABLE public.participant_roster (
  competition_id uuid NOT NULL REFERENCES public.competitions ON DELETE CASCADE,
  handle text NOT NULL CHECK (handle = lower(btrim(handle)) AND length(handle) BETWEEN 1 AND 255),
  full_name text NOT NULL CHECK (full_name = btrim(full_name) AND length(full_name) BETWEEN 1 AND 255),
  PRIMARY KEY (competition_id, handle)
);
ALTER TABLE public.participant_roster ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.participant_roster FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.apply_roster_name() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  matched_name text;
BEGIN
  -- Imports hold the exclusive row lock while backfilling existing participants.
  PERFORM 1 FROM public.competitions WHERE competition_id = NEW.competition_id FOR SHARE;
  SELECT full_name INTO matched_name FROM public.participant_roster
    WHERE competition_id = NEW.competition_id AND handle = lower(btrim(NEW.external_id));
  IF FOUND THEN NEW.participant_name := matched_name; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_roster_name() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER resolve_roster_name BEFORE INSERT ON public.participants
  FOR EACH ROW EXECUTE FUNCTION public.apply_roster_name();

CREATE FUNCTION public.import_participant_roster(p_competition uuid, p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  changed integer;
BEGIN
  IF public.current_user_role() IS DISTINCT FROM 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Super Admin access required.' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.competitions WHERE competition_id = p_competition FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Competition not found.'; END IF;
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(p_rows) = 0 THEN
    RAISE EXCEPTION 'The roster must contain at least one participant.';
  END IF;

  INSERT INTO public.participant_roster AS roster (competition_id, handle, full_name)
    SELECT p_competition, lower(btrim(r.handle)), btrim(r.full_name)
    FROM jsonb_to_recordset(p_rows) AS r(handle text, full_name text)
    ON CONFLICT (competition_id, handle) DO UPDATE SET full_name = excluded.full_name
    WHERE roster.full_name IS DISTINCT FROM excluded.full_name;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed > 0 THEN
    UPDATE public.participants p SET participant_name = r.full_name
      FROM public.participant_roster r
      WHERE p.competition_id = p_competition AND r.competition_id = p_competition
        AND lower(btrim(p.external_id)) = r.handle AND p.participant_name IS DISTINCT FROM r.full_name;
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, details)
      VALUES (auth.uid(), 'PARTICIPANT_ROSTER_IMPORTED', 'competition', p_competition,
        jsonb_build_object('changed', changed));
  END IF;
  RETURN changed;
END;
$$;
REVOKE ALL ON FUNCTION public.import_participant_roster(uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_participant_roster(uuid,jsonb) TO authenticated;
