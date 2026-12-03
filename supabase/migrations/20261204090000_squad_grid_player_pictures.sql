-- TRAK-716 (Imad, 3 Dec): Squad › Players as picture tiles. Two academy switches, both on only for Trak Test Academy
-- until Imad has checked them there:
--   squad_grid       the tiles. Only the app reads it (feature_on); nothing in the database depends on it.
--   player_pictures  a coach's pictures of their own players, in the private player-pictures bucket.
--
-- G7 (20260923110906) keeps child photos closed, and still does in every academy without player_pictures. Where it is
-- on, a coach reads, adds, replaces or removes the picture of a squad player of theirs (squad_player_is_mine), named by
-- that squad player's id. A colleague, the player, a guardian and anyone signed out get nothing; restrictive rules hold
-- that against any future broad storage policy. Families never read a picture. Before a real child's picture goes in,
-- the legal pack's change control applies (TRAK-716). Deleting the switch row closes reads at once; the objects stay
-- until an operator deletes them.
--
--   switch on:  INSERT INTO public.academy_features(organization_id, feature) VALUES ('<academy id>', 'player_pictures');
--   switch off: DELETE FROM public.academy_features WHERE organization_id = '<academy id>' AND feature = 'player_pictures';

ALTER TABLE public.academy_features
  DROP CONSTRAINT academy_features_feature_check,
  ADD CONSTRAINT academy_features_feature_check
    CHECK (feature IN ('events', 'games', 'training', 'season_plan', 'family_look', 'tasks', 'announcements', 'demo',
                       'adult_squads', 'club_drills', 'player_frame', 'squad_grid', 'player_pictures'));

-- By name, so a database without Trak Test Academy (a local one, a test run) simply gets no row.
INSERT INTO public.academy_features(organization_id, feature)
SELECT o.id, f.feature FROM public.organizations o CROSS JOIN (VALUES ('squad_grid'), ('player_pictures')) AS f(feature)
WHERE o.name = 'Trak Test Academy'
ON CONFLICT DO NOTHING;

-- The app shrinks a picture to 800 px (and drops its EXIF, a phone's location included) before it uploads.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('player-pictures', 'player-pictures', false, 2097152, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Whether the caller may touch the object with this name. CASE, not AND: Postgres doesn't promise to test the name's
-- shape before the cast, and a bad name must answer false, not raise.
CREATE FUNCTION public.player_picture_is_mine(p_name text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.feature_on('player_pictures') AND public.squad_player_is_mine(p_name::uuid)
    ELSE false END;
$$;
REVOKE ALL ON FUNCTION public.player_picture_is_mine(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.player_picture_is_mine(text) TO authenticated;

CREATE POLICY "Coaches read their own players' pictures" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'player-pictures' AND public.player_picture_is_mine(name));
CREATE POLICY "Coaches add their own players' pictures" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'player-pictures' AND public.player_picture_is_mine(name));
CREATE POLICY "Coaches replace their own players' pictures" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'player-pictures' AND public.player_picture_is_mine(name))
  WITH CHECK (bucket_id = 'player-pictures' AND public.player_picture_is_mine(name));
CREATE POLICY "Coaches remove their own players' pictures" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'player-pictures' AND public.player_picture_is_mine(name));

-- Restrictive, so a future broad storage rule can't widen any of this. Signed out is kept apart: anon can't run the
-- function, and a policy that calls it would fail for anon ("permission denied") instead of denying.
CREATE POLICY "Signed-out callers get no player picture" ON storage.objects
  AS RESTRICTIVE FOR ALL TO anon
  USING (bucket_id <> 'player-pictures') WITH CHECK (bucket_id <> 'player-pictures');
CREATE POLICY "Only a coach's own player's picture" ON storage.objects
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (bucket_id <> 'player-pictures' OR public.player_picture_is_mine(name))
  WITH CHECK (bucket_id <> 'player-pictures' OR public.player_picture_is_mine(name));
