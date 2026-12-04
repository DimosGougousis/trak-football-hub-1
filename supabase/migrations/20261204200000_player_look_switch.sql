-- TRAK-724 (Player look 1/15, index TRAK-723; Imad, 4 Dec): the player frame in dark Pine, turned on per academy like
-- player_frame (20261202190000_player_frame_switch.sql). 'player_look' is one more academy_features row. A player reads
-- it through family_feature_on(), which lists no feature names, so no new function is needed. The app reads it only
-- inside the player frame, so it counts only where player_frame is on. Coaches and parents never see it.
--
-- It starts off for every academy and on only for Trak Test Academy. It stays out of the new-academy trigger
-- (new_academy_starts_with_events_on) until the look's last slice turns it on for every academy.
--
--   switch on:  INSERT INTO public.academy_features(organization_id, feature) VALUES ('<academy id>', 'player_look');
--   switch off: DELETE FROM public.academy_features WHERE organization_id = '<academy id>' AND feature = 'player_look';

ALTER TABLE public.academy_features
  DROP CONSTRAINT academy_features_feature_check,
  ADD CONSTRAINT academy_features_feature_check
    CHECK (feature IN ('events', 'games', 'training', 'season_plan', 'family_look', 'tasks', 'announcements', 'demo',
                       'adult_squads', 'club_drills', 'player_frame', 'squad_grid', 'player_pictures', 'player_look'));

-- By name, so a database without Trak Test Academy (a local one, a test run) simply gets no row.
INSERT INTO public.academy_features(organization_id, feature)
SELECT o.id, 'player_look' FROM public.organizations o WHERE o.name = 'Trak Test Academy'
ON CONFLICT DO NOTHING;
