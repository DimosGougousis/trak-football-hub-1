-- TRAK-637 (Club drills 1/7, parent TRAK-636; Kostas, 28 Nov): a club's own drills.
--
-- An academy can have drills of its own, written by its staff, beside Trak's Library. They belong to that academy:
-- only its coaches read them, and only while the operator switch 'club_drills' is on for it. No player, guardian,
-- coach of another academy or signed-out caller reads a club drill or its pictures. The app holds no club's content:
-- the rows and pictures are loaded as data by an operator (service role), so no app role writes them for now.
--
--   switch on:  INSERT INTO public.academy_features(organization_id, feature) VALUES ('<academy id>', 'club_drills');
--   switch off: DELETE FROM public.academy_features WHERE organization_id = '<academy id>' AND feature = 'club_drills';
--
-- A club drill keeps the staff's own way of saying things: their name for it (their_name), its time as they write it
-- (time_label, e.g. '4×2′') beside whole minutes for the plan, players, pitches and area as text. kind says where it
-- fits in Plan session, as a Library drill's kind does (src/lib/training/library/kinds.ts); club_group is the staff's
-- own grouping, which the Club drills page shows. how and watch hold one line per step or point.
--
-- Pictures live in the private 'club-drills' bucket under '<academy id>/<drill id>/<file>'. pictures lists those
-- object names in order; the first is the drill's card picture.
--
-- A plan practice can now come from a club drill (source 'club'). As with every practice, it is a copy: the plan keeps
-- the name and text it was saved with, so a later change to the drill never changes an old plan. club_drill points
-- back at the drill (unset if the drill is removed) and time_label keeps the staff's wording of its time.
-- save_training_plan() is as before (20261109200000_plan_drill_level.sql), plus those two values.

ALTER TABLE public.academy_features
  DROP CONSTRAINT academy_features_feature_check,
  ADD CONSTRAINT academy_features_feature_check
    CHECK (feature IN ('events', 'games', 'training', 'season_plan', 'family_look', 'tasks', 'announcements', 'demo',
                       'adult_squads', 'club_drills'));

-- One line per step or point: 1 to 12 lines, none blank, each at most 500 characters.
CREATE FUNCTION trak_private.club_drill_lines_ok(p_lines text[])
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $fn$
  SELECT cardinality(p_lines) BETWEEN 1 AND 12
    AND NOT EXISTS (SELECT 1 FROM unnest(p_lines) AS l WHERE l IS NULL OR char_length(btrim(l)) = 0 OR char_length(l) > 500);
$fn$;
REVOKE ALL ON FUNCTION trak_private.club_drill_lines_ok(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION trak_private.club_drill_lines_ok(text[]) TO authenticated, service_role;

-- Picture names: at most 4, each '<academy id>/<drill id>/<file>' for this drill, each once.
CREATE FUNCTION trak_private.club_drill_pictures_ok(p_pictures text[], p_org uuid, p_drill uuid)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $fn$
  SELECT cardinality(p_pictures) <= 4
    AND cardinality(p_pictures) = (SELECT count(DISTINCT v) FROM unnest(p_pictures) AS v)
    AND NOT EXISTS (SELECT 1 FROM unnest(p_pictures) AS v
      WHERE v IS NULL OR v !~ ('^' || p_org::text || '/' || p_drill::text || '/[A-Za-z0-9._-]{1,80}$'));
$fn$;
REVOKE ALL ON FUNCTION trak_private.club_drill_pictures_ok(text[], uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION trak_private.club_drill_pictures_ok(text[], uuid, uuid) TO authenticated, service_role;

CREATE TABLE public.club_drills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80 AND char_length(name) <= 80),
  their_name text NOT NULL DEFAULT '' CHECK (char_length(their_name) <= 120),
  kind text NOT NULL CHECK (kind IN ('warmup', 'technical', 'skill', 'game', 'setpieces')),
  club_group text NOT NULL CHECK (club_group IN ('attacking', 'defending', 'both', 'setpieces')),
  time_label text NOT NULL DEFAULT '' CHECK (char_length(time_label) <= 40),
  minutes smallint NOT NULL CHECK (minutes BETWEEN 5 AND 60),
  players text NOT NULL DEFAULT '' CHECK (char_length(players) <= 60),
  pitches text NOT NULL DEFAULT '' CHECK (char_length(pitches) <= 20),
  area text NOT NULL DEFAULT '' CHECK (char_length(area) <= 80),
  why text NOT NULL CHECK (char_length(btrim(why)) BETWEEN 1 AND 500 AND char_length(why) <= 500),
  how text[] NOT NULL CHECK (trak_private.club_drill_lines_ok(how)),
  watch text[] NOT NULL CHECK (trak_private.club_drill_lines_ok(watch)),
  pictures text[] NOT NULL DEFAULT '{}',
  -- The club's order on its Club drills page.
  position smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 999),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT club_drills_pictures_ok CHECK (trak_private.club_drill_pictures_ok(pictures, organization_id, id))
);
CREATE INDEX club_drills_academy ON public.club_drills (organization_id, position, name);
CREATE TRIGGER club_drills_updated_at BEFORE UPDATE ON public.club_drills
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

COMMENT ON TABLE public.club_drills IS
  'TRAK-637: an academy''s own drills. Read by that academy''s coaches while its club_drills switch is on; written only by an operator (service role).';

ALTER TABLE public.club_drills ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.club_drills FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.club_drills TO authenticated;

CREATE POLICY "Coaches read their academy's club drills" ON public.club_drills
  FOR SELECT TO authenticated
  USING (public.is_coach() AND organization_id = (SELECT public.my_coach_organization_id()));
-- Restrictive: no stray grant or permissive rule can open club drills for an academy that is off.
CREATE POLICY "Club drills switch gates reads" ON public.club_drills
  AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (public.is_coach() AND (SELECT public.feature_on('club_drills')));

-- ── Pictures ─────────────────────────────────────────────────────────────────
-- Private. An app role reads a picture only when it reads the drill that lists it; nobody but an operator adds,
-- replaces or deletes one. The size and type limits apply to the operator's uploads too.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('club-drills', 'club-drills', false, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Coaches read their academy's club drill pictures" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'club-drills' AND EXISTS (
    SELECT 1 FROM public.club_drills d WHERE storage.objects.name = ANY (d.pictures)));
-- Restrictive, so a future broad storage rule can't widen any of this.
CREATE POLICY "Signed-out callers get no club drill picture" ON storage.objects
  AS RESTRICTIVE FOR SELECT TO anon USING (bucket_id <> 'club-drills');
CREATE POLICY "Only a listed club drill picture is read" ON storage.objects
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (bucket_id <> 'club-drills' OR EXISTS (
    SELECT 1 FROM public.club_drills d WHERE storage.objects.name = ANY (d.pictures)));
CREATE POLICY "No app role adds a club drill picture" ON storage.objects
  AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (bucket_id <> 'club-drills');
CREATE POLICY "No app role changes a club drill picture" ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (bucket_id <> 'club-drills') WITH CHECK (bucket_id <> 'club-drills');
CREATE POLICY "No app role deletes a club drill picture" ON storage.objects
  AS RESTRICTIVE FOR DELETE TO anon, authenticated USING (bucket_id <> 'club-drills');

-- ── A plan practice from a club drill ────────────────────────────────────────
ALTER TABLE public.training_plan_practices
  ADD COLUMN club_drill uuid REFERENCES public.club_drills(id) ON DELETE SET NULL,
  ADD COLUMN time_label text CHECK (time_label IS NULL OR char_length(time_label) BETWEEN 1 AND 40),
  DROP CONSTRAINT training_plan_practices_source_check,
  ADD CONSTRAINT training_plan_practices_source_check CHECK (source IN ('own', 'drill', 'library', 'trak', 'club')),
  ADD CONSTRAINT training_plan_practices_club_drill CHECK (club_drill IS NULL OR source = 'club'),
  ADD CONSTRAINT training_plan_practices_time_label CHECK (time_label IS NULL OR source = 'club');

-- A practice can name only a club drill the coach can read: their own academy's, with the switch on. Restrictive, so
-- it holds whatever permissive rule lets the coach add practices.
CREATE POLICY "A practice names only a club drill of the coach's academy" ON public.training_plan_practices
  AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (club_drill IS NULL OR EXISTS (
    SELECT 1 FROM public.club_drills d WHERE d.id = training_plan_practices.club_drill));

-- ── Saving a plan ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.save_training_plan(p_event_id uuid, p_practices jsonb, p_note text DEFAULT '')
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = ''
AS $fn$
DECLARE
  e public.coach_calendar_events;
  p jsonb;
  v_position smallint := 0;
  v_source text;
  v_drill uuid;
BEGIN
  SELECT * INTO e FROM public.coach_calendar_events ev
  WHERE ev.id = p_event_id AND ev.coach_user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This training is not on your schedule' USING ERRCODE = 'P0001';
  END IF;
  IF e.event_type <> 'training' THEN
    RAISE EXCEPTION 'Only a training has a training plan' USING ERRCODE = 'P0001';
  END IF;
  IF e.status = 'cancelled' THEN
    RAISE EXCEPTION 'This training was cancelled' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_typeof(p_practices) IS DISTINCT FROM 'array' OR jsonb_array_length(p_practices) = 0 THEN
    RAISE EXCEPTION 'Add a practice before saving the plan' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_array_length(p_practices) > 12 THEN
    RAISE EXCEPTION 'A plan holds at most 12 practices' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.training_plans (event_id, note) VALUES (e.id, COALESCE(btrim(p_note), ''))
  ON CONFLICT (event_id) DO UPDATE SET updated_at = now(), note = EXCLUDED.note;
  DELETE FROM public.training_plan_practices t WHERE t.event_id = e.id;

  FOR p IN SELECT value FROM jsonb_array_elements(p_practices) LOOP
    IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'A practice must be an object' USING ERRCODE = '22023';
    END IF;
    v_position := v_position + 1;
    v_source := COALESCE(p->>'source', 'own');
    v_drill := NULLIF(p->>'drill_id', '')::uuid;
    IF v_source = 'own' AND COALESCE((p->>'save_to_drills')::boolean, false) THEN
      INSERT INTO public.coach_drills (name, minutes, how, tell, area, numbers, direction, targets, conditions,
        part_type, players_kind, group_size)
      VALUES (p->>'name', (p->>'minutes')::smallint, COALESCE(p->>'how', ''), COALESCE(p->>'tell', ''),
              COALESCE(p->>'area', ''), COALESCE(p->>'numbers', ''), COALESCE(p->>'direction', ''),
              COALESCE(p->>'targets', ''), COALESCE(p->>'conditions', ''),
              p->>'part_type', p->>'players_kind', (p->>'group_size')::smallint)
      RETURNING id INTO v_drill;
      v_source := 'drill';
    END IF;
    INSERT INTO public.training_plan_practices (event_id, position, name, minutes, how, tell, area, numbers, direction,
      targets, conditions, source, drill_id, library_session, part, part_type, trak_drill, players_kind, group_size, trak_level,
      club_drill, time_label)
    VALUES (e.id, v_position, p->>'name', (p->>'minutes')::smallint, COALESCE(p->>'how', ''), COALESCE(p->>'tell', ''),
            COALESCE(p->>'area', ''), COALESCE(p->>'numbers', ''), COALESCE(p->>'direction', ''),
            COALESCE(p->>'targets', ''), COALESCE(p->>'conditions', ''), v_source, v_drill, p->>'library_session',
            COALESCE(p->>'part', ''), p->>'part_type', p->>'trak_drill', p->>'players_kind', (p->>'group_size')::smallint,
            (p->>'trak_level')::smallint, NULLIF(p->>'club_drill', '')::uuid, NULLIF(btrim(p->>'time_label'), ''));
  END LOOP;

  DELETE FROM public.training_plan_drafts d WHERE d.event_id = e.id;
END
$fn$;
REVOKE ALL ON FUNCTION public.save_training_plan(uuid, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_training_plan(uuid, jsonb, text) TO authenticated;
