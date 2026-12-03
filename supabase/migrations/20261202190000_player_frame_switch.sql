-- TRAK-695 (Player frame 1/14, index TRAK-690; Imad, 2 Dec): the player app's new structure, seven sections in one
-- frame at three sizes, turns on per academy like family_look did (20261112120000_family_look_switch.sql).
-- 'player_frame' is one more academy_features row. A player reads it through family_feature_on(), which already finds
-- the player's academy, so no new function is needed. Parents are not affected either way: the app reads it for a
-- player only.
--
-- It starts off for every academy and on only for Trak Test Academy, where Imad looks at the empty frame (Stop A).
-- It stays out of the new-academy trigger (new_academy_starts_with_events_on) until slice 14 (TRAK-708) turns it on
-- for every academy.
--
--   switch on:  INSERT INTO public.academy_features(organization_id, feature) VALUES ('<academy id>', 'player_frame');
--   switch off: DELETE FROM public.academy_features WHERE organization_id = '<academy id>' AND feature = 'player_frame';

ALTER TABLE public.academy_features
  DROP CONSTRAINT academy_features_feature_check,
  ADD CONSTRAINT academy_features_feature_check
    CHECK (feature IN ('events', 'games', 'training', 'season_plan', 'family_look', 'tasks', 'announcements', 'demo',
                       'adult_squads', 'club_drills', 'player_frame'));

-- By name, so a database without Trak Test Academy (a local one, a test run) simply gets no row.
INSERT INTO public.academy_features(organization_id, feature)
SELECT o.id, 'player_frame' FROM public.organizations o WHERE o.name = 'Trak Test Academy'
ON CONFLICT DO NOTHING;
