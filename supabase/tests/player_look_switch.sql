-- @trak-suite mode=--player-look-switch in-all=true
-- TRAK-724 (Player look 1/15, index TRAK-723): the player frame's dark Pine look turns on per academy (academy_features
-- 'player_look'). A new academy starts WITHOUT it (it stays out of the new-academy trigger until the look's last
-- slice). A player of an academy with the row gets it; a player elsewhere and a player whose coach left don't. App roles
-- can't switch it.
-- Test people are named after footballers. Synthetic fixtures; the suite rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing player-look-switch fixtures outside disposable harness';
 END IF;
END $$;
CREATE FUNCTION pg_temp.pl724id(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('97240000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE pl724_results(label text, ok boolean);
GRANT SELECT, INSERT ON pl724_results TO authenticated, anon, service_role;
CREATE FUNCTION pg_temp.pl724actor(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.pl724id(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.pl724check(ok boolean, label text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.pl724_results VALUES(label, ok IS TRUE)
$$;
CREATE FUNCTION pg_temp.pl724refused(statement text, code text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN st := SQLSTATE; END;
 RETURN st IS NOT DISTINCT FROM code;
END $$;

-- ── Fixtures ───────────────────────────────────────────────────────────────
-- On Academy (100) gets the look, Off Academy (101) doesn't. Otto Rehhagel coaches at On, Fernando Santos at Off.
-- Players: Theodoros Zagorakis (On), Angelos Charisteas (Off), Kostas Katsouranis (On, coach left).
-- Traianos Dellas is Theodoros's parent.
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.pl724id(n),'synthetic-'||n||'@look724.invalid',now() FROM unnest(ARRAY[1,2,10,12,20,21,22,30]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.pl724id(1),'club','Giorgos Karagounis'),(pg_temp.pl724id(2),'club','Angelos Basinas'),
 (pg_temp.pl724id(10),'coach','Otto Rehhagel'),(pg_temp.pl724id(12),'coach','Fernando Santos'),
 (pg_temp.pl724id(20),'player','Theodoros Zagorakis'),(pg_temp.pl724id(21),'player','Angelos Charisteas'),
 (pg_temp.pl724id(22),'player','Kostas Katsouranis'),(pg_temp.pl724id(30),'parent','Traianos Dellas');
INSERT INTO public.organizations(id,admin_user_id,name,join_code) VALUES
 (pg_temp.pl724id(100),pg_temp.pl724id(1),'Player Look On Academy','P724N1'),
 (pg_temp.pl724id(101),pg_temp.pl724id(2),'Player Look Off Academy','P724F1');
SELECT pg_temp.pl724check(NOT EXISTS(SELECT 1 FROM public.academy_features WHERE feature='player_look'
  AND organization_id IN (pg_temp.pl724id(100),pg_temp.pl724id(101))),'0 a new academy starts without the player look');
INSERT INTO public.coach_details(user_id,organization_id) VALUES
 (pg_temp.pl724id(10),pg_temp.pl724id(100)),(pg_temp.pl724id(12),pg_temp.pl724id(101));
INSERT INTO public.squad_players(id,coach_user_id,player_name,age_group,linked_player_id) VALUES
 (pg_temp.pl724id(40),pg_temp.pl724id(10),'Theodoros Zagorakis','U16',pg_temp.pl724id(20)),
 (pg_temp.pl724id(41),pg_temp.pl724id(12),'Angelos Charisteas','U16',pg_temp.pl724id(21)),
 (pg_temp.pl724id(42),pg_temp.pl724id(10),'Kostas Katsouranis','U16',pg_temp.pl724id(22));
UPDATE public.squad_players SET status='coach_departed' WHERE id=pg_temp.pl724id(42);
INSERT INTO public.player_parent_links(player_user_id,parent_user_id) VALUES (pg_temp.pl724id(20),pg_temp.pl724id(30));

-- ── 1. The operator's switch ───────────────────────────────────────────────
INSERT INTO public.academy_features(organization_id,feature) VALUES(pg_temp.pl724id(100),'player_look');
SELECT pg_temp.pl724check(EXISTS(SELECT 1 FROM public.academy_features WHERE organization_id=pg_temp.pl724id(100) AND feature='player_look'),
  '1 the operator switches the player look on with one row');
SELECT pg_temp.pl724check(pg_temp.pl724refused(format('INSERT INTO public.academy_features(organization_id,feature) VALUES(%L,%L)',
  pg_temp.pl724id(100),'player_looks'),'23514'),'1 a misspelt name is still refused');

-- ── 2. Who gets it ─────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.pl724actor(20);
SELECT pg_temp.pl724check(public.family_feature_on('player_look'),'2 a player of an academy with the switch gets it');
SELECT pg_temp.pl724actor(21);
SELECT pg_temp.pl724check(NOT public.family_feature_on('player_look'),'2 a player of another academy doesn''t');
SELECT pg_temp.pl724actor(22);
SELECT pg_temp.pl724check(NOT public.family_feature_on('player_look'),'2 nor a player whose coach left');

-- ── 3. App roles can't switch it ───────────────────────────────────────────
SELECT pg_temp.pl724actor(30);
SELECT pg_temp.pl724check(pg_temp.pl724refused(format('INSERT INTO public.academy_features(organization_id,feature) VALUES(%L,%L)',
  pg_temp.pl724id(101),'player_look'),'42501'),'3 a parent can''t switch it on');
SELECT pg_temp.pl724actor(20);
SELECT pg_temp.pl724check(pg_temp.pl724refused(format('INSERT INTO public.academy_features(organization_id,feature) VALUES(%L,%L)',
  pg_temp.pl724id(101),'player_look'),'42501'),'3 nor a player');
SELECT pg_temp.pl724actor(10);
SELECT pg_temp.pl724check(pg_temp.pl724refused(format('DELETE FROM public.academy_features WHERE organization_id=%L AND feature=%L',
  pg_temp.pl724id(100),'player_look'),'42501'),'3 a coach can''t switch it off');
RESET ROLE;

-- ── 4. The kill switch ─────────────────────────────────────────────────────
DELETE FROM public.academy_features WHERE organization_id=pg_temp.pl724id(100) AND feature='player_look';
SET LOCAL ROLE authenticated;
SELECT pg_temp.pl724actor(20);
SELECT pg_temp.pl724check(NOT public.family_feature_on('player_look'),'4 deleting the row switches it off at once');
RESET ROLE;

DO $$ DECLARE failures text; total integer;
BEGIN
 SELECT count(*) INTO total FROM pg_temp.pl724_results;
 IF total <> 10 THEN RAISE EXCEPTION 'Player look switch: % checks ran; expected 10', total; END IF;
 SELECT string_agg(label, E'\n') INTO failures FROM pg_temp.pl724_results WHERE NOT ok;
 IF failures IS NOT NULL THEN RAISE EXCEPTION 'Player look switch checks failed:%', E'\n' || failures; END IF;
 RAISE NOTICE 'Player look switch: % of % passed', total, total;
END $$;
ROLLBACK;
