-- TRAK-744 (Awards 1/5, index TRAK-743; Imad, 4 Dec): coaches give awards again, and Player of the match points at
-- its match. Since 24 Sep (20260924000002, TRAK-47) app roles could only read recognition_awards. Writes come back
-- behind a new per-academy switch, 'awards', on for Trak Test Academy only.
--
--   switch on:  INSERT INTO public.academy_features(organization_id, feature) VALUES ('<academy id>', 'awards');
--   switch off: DELETE FROM public.academy_features WHERE organization_id = '<academy id>' AND feature = 'awards';
--
-- Who can write: a coach, for a player in one of their own squads, in their own academy, with the switch on, and only
-- with consent (G1). The consent rule is the one the insert policy had before parking, and since 26 Sep
-- (20260926140000, which skipped awards because they were parked) it also guards edits: a coach can't edit an award
-- after the guardian withdraws. Nobody deletes an award. Reads don't change.

-- ── The switch ───────────────────────────────────────────────────────────────
ALTER TABLE public.academy_features
  DROP CONSTRAINT academy_features_feature_check,
  ADD CONSTRAINT academy_features_feature_check
    CHECK (feature IN ('events', 'games', 'training', 'season_plan', 'family_look', 'tasks', 'announcements', 'demo',
                       'adult_squads', 'club_drills', 'player_frame', 'squad_grid', 'player_pictures', 'player_look',
                       'awards'));

-- By name, so a database without Trak Test Academy (a local one, a test run) simply gets no row.
INSERT INTO public.academy_features(organization_id, feature)
SELECT o.id, 'awards' FROM public.organizations o WHERE o.name = 'Trak Test Academy'
ON CONFLICT DO NOTHING;

-- ── Player of the match names its match ─────────────────────────────────────
-- Optional. SET NULL so deleting an account's events never fails on an award; events themselves are cancelled, not
-- deleted.
ALTER TABLE public.recognition_awards
  ADD COLUMN event_id uuid REFERENCES public.coach_calendar_events(id) ON DELETE SET NULL;
CREATE INDEX recognition_awards_event_id_idx ON public.recognition_awards(event_id);

-- A match of the player's squad, by the same rule as matches_for_player (20261204180000). Checked when an award is
-- written with a match, or its type, player or match changes, so departure and deletion maintenance never trips it.
-- A match deleted under its award (ON DELETE SET NULL, as when an account is deleted) leaves the award without one.
CREATE OR REPLACE FUNCTION trak_private.award_names_its_match()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $fn$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.award_type IS NOT DISTINCT FROM OLD.award_type
     AND NEW.squad_player_id IS NOT DISTINCT FROM OLD.squad_player_id
     AND (NEW.event_id IS NOT DISTINCT FROM OLD.event_id OR NEW.event_id IS NULL) THEN
    RETURN NEW;
  END IF;
  IF NEW.award_type = 'player_of_match' AND NEW.event_id IS NULL THEN
    RAISE EXCEPTION 'Player of the match names its match' USING ERRCODE = '23514';
  END IF;
  IF NEW.event_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.squad_players sp
    JOIN public.coach_calendar_events e ON e.coach_user_id = sp.coach_user_id AND e.organization_id = sp.organization_id
      AND (e.squad IS NULL OR sp.age_group = e.squad)
    WHERE sp.id = NEW.squad_player_id AND e.id = NEW.event_id
      AND e.event_type = 'match' AND e.status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'An award''s match must be a match of that player''s squad' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION trak_private.award_names_its_match() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER trg_award_names_its_match BEFORE INSERT OR UPDATE ON public.recognition_awards
  FOR EACH ROW EXECUTE FUNCTION trak_private.award_names_its_match();

-- An app client can't move an award to another child (the 26 Sep rule for development records).
DROP TRIGGER IF EXISTS trg_keep_development_subject ON public.recognition_awards;
CREATE TRIGGER trg_keep_development_subject AFTER UPDATE ON public.recognition_awards
  FOR EACH ROW EXECUTE FUNCTION trak_private.reject_development_subject_reassignment('squad_player_id');

-- ── Writes come back ─────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Parked recognition denies insert" ON public.recognition_awards;
DROP POLICY IF EXISTS "Parked recognition denies update" ON public.recognition_awards;
DROP POLICY IF EXISTS "Parked recognition denies delete" ON public.recognition_awards;

GRANT INSERT, UPDATE ON TABLE public.recognition_awards TO authenticated;

DROP POLICY IF EXISTS "Coaches can insert awards" ON public.recognition_awards;
CREATE POLICY "Coaches can insert awards" ON public.recognition_awards
  FOR INSERT TO authenticated
  WITH CHECK (
    coach_user_id = (SELECT auth.uid())
    AND public.is_coach()
    AND public.squad_player_is_mine(squad_player_id)
    AND organization_id IS NOT DISTINCT FROM public.my_coach_organization_id()
    AND NOT trak_private.squad_player_consent_required(squad_player_id)
  );

DROP POLICY IF EXISTS "Coaches can update own awards" ON public.recognition_awards;
CREATE POLICY "Coaches can update own awards" ON public.recognition_awards
  FOR UPDATE TO authenticated
  USING (
    coach_user_id = (SELECT auth.uid())
    AND public.is_coach()
    AND public.squad_player_is_mine(squad_player_id)
    AND NOT trak_private.squad_player_consent_required(squad_player_id)
  )
  WITH CHECK (
    coach_user_id = (SELECT auth.uid())
    AND public.is_coach()
    AND public.squad_player_is_mine(squad_player_id)
    AND organization_id IS NOT DISTINCT FROM public.my_coach_organization_id()
    AND NOT trak_private.squad_player_consent_required(squad_player_id)
  );

-- The switch is restrictive, as the calendar's is (20261008160000), so no later permissive policy or grant can write
-- around it.
CREATE POLICY "Awards switch gates insert" ON public.recognition_awards
  AS RESTRICTIVE FOR INSERT TO anon, authenticated
  WITH CHECK (public.is_coach() AND (SELECT public.feature_on('awards')));
CREATE POLICY "Awards switch gates update" ON public.recognition_awards
  AS RESTRICTIVE FOR UPDATE TO anon, authenticated
  USING (public.is_coach() AND (SELECT public.feature_on('awards')))
  WITH CHECK (public.is_coach() AND (SELECT public.feature_on('awards')));
-- Nobody deletes an award, as before. No DELETE grant either; this holds if one is ever added.
CREATE POLICY "Awards are never deleted" ON public.recognition_awards
  AS RESTRICTIVE FOR DELETE TO anon, authenticated USING (false);
