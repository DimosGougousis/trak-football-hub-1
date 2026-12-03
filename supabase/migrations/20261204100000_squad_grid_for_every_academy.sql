-- TRAK-719 (TRAK-716 step 3). Imad, 3 Dec: the picture tiles on Squad › Players are part of Trak for every academy,
-- after his own check on Trak Test Academy (phone and laptop, "it works well"). Until now 'squad_grid' was on for Trak
-- Test Academy only (20261204090000).
--
-- The trigger that gives a new academy its switches (20261128210000) now gives it squad_grid too, and every existing
-- academy is switched on once here. Pictures don't change: 'player_pictures' stays on for Trak Test Academy only, so
-- every other academy's tiles show the drawn face and the database still refuses a player picture (G7). Deleting the
-- row still turns the tiles off for that academy with no deploy.

CREATE OR REPLACE FUNCTION public.new_academy_starts_with_events_on()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.academy_features(organization_id, feature)
  SELECT NEW.id, f FROM unnest(ARRAY['events', 'games', 'training', 'family_look', 'season_plan', 'tasks', 'announcements', 'squad_grid']) f
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;

INSERT INTO public.academy_features(organization_id, feature)
SELECT o.id, 'squad_grid' FROM public.organizations o
ON CONFLICT DO NOTHING;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.organizations o
    WHERE NOT EXISTS (SELECT 1 FROM public.academy_features a WHERE a.organization_id = o.id AND a.feature = 'squad_grid')) THEN
    RAISE EXCEPTION 'An academy is still without squad_grid after the switch-on';
  END IF;
END $$;
