-- TRAK-743 AW6 (Awards). After the live check on Trak Test Academy (6 Dec, evidence on TRAK-743), awards go on for
-- every academy, which until now was Trak Test Academy only (20261205100000).
--
-- Tarek, 6 Dec: not where nobody can get an award yet. An academy whose active players are all refused one (no
-- family has said yes to Recognition awards, TRAK-767) stays off: its coach would find Give an award and Player of the
-- match with nobody in them. It goes on with its own switch-on once its families have answered. An academy with no
-- players yet goes on.
--
-- The trigger that gives a new academy its switches (last redefined in 20261204100000) now gives it awards too.
-- 20261206090000 (TRAK-708 step 2) redefines the same trigger: it must keep 'awards' in its list.
--
--   way back for one academy:  DELETE FROM public.academy_features WHERE organization_id = '<academy id>' AND feature = 'awards';

CREATE OR REPLACE FUNCTION public.new_academy_starts_with_events_on()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.academy_features(organization_id, feature)
  SELECT NEW.id, f FROM unnest(ARRAY['events', 'games', 'training', 'family_look', 'season_plan', 'tasks', 'announcements', 'squad_grid',
                                     'awards']) f
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;

DO $$
DECLARE
  waiting uuid[];
BEGIN
  SELECT coalesce(array_agg(o.id), '{}') INTO waiting FROM public.organizations o
  WHERE EXISTS (SELECT 1 FROM public.squad_players sp WHERE sp.organization_id = o.id AND sp.status = 'active')
    AND NOT EXISTS (SELECT 1 FROM public.squad_players sp WHERE sp.organization_id = o.id AND sp.status = 'active'
                      AND trak_private.squad_player_awards_allowed(sp.id));

  INSERT INTO public.academy_features(organization_id, feature)
  SELECT o.id, 'awards' FROM public.organizations o WHERE o.id <> ALL (waiting)
  ON CONFLICT DO NOTHING;

  IF EXISTS (SELECT 1 FROM public.organizations o WHERE o.id <> ALL (waiting)
      AND NOT EXISTS (SELECT 1 FROM public.academy_features a WHERE a.organization_id = o.id AND a.feature = 'awards')) THEN
    RAISE EXCEPTION 'An academy that can give awards is still without the awards switch';
  END IF;
  RAISE NOTICE 'awards: on for % academies, % waiting for their families',
    (SELECT count(*) FROM public.academy_features WHERE feature = 'awards'), cardinality(waiting);
END $$;
