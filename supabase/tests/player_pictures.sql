-- @trak-suite mode=--player-pictures in-all=true
-- TRAK-716: a coach's pictures of their own players (bucket player-pictures), only where the academy has the
-- player_pictures switch. Everywhere else G7 holds. A colleague, the player, a guardian and anyone signed out get
-- nothing; a bad object name answers "no", never an error. Deleting the switch row closes reads at once.
-- Test people are named after footballers. Synthetic fixtures; the suite rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing player-pictures fixtures outside disposable harness';
 END IF;
END $$;
-- The hosted project grants these; policies decide. Mirror it here.
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated, service_role;

CREATE FUNCTION pg_temp.pp716id(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('97160000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE pp716_results(label text, ok boolean);
GRANT SELECT, INSERT ON pp716_results TO authenticated, anon, service_role;
CREATE FUNCTION pg_temp.pp716actor(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.pp716id(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.pp716check(ok boolean, label text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.pp716_results VALUES(label, ok IS TRUE)
$$;
CREATE FUNCTION pg_temp.pp716refused(statement text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN st := SQLSTATE; END;
 RETURN st IS NOT DISTINCT FROM '42501';
END $$;
CREATE FUNCTION pg_temp.pp716seen(n integer) RETURNS integer LANGUAGE sql AS $$
 SELECT count(*)::integer FROM storage.objects WHERE bucket_id='player-pictures' AND name=pg_temp.pp716id(n)::text
$$;
CREATE FUNCTION pg_temp.pp716add(n integer, owner_n integer) RETURNS text LANGUAGE sql AS $$
 SELECT format('INSERT INTO storage.objects(bucket_id,name,owner) VALUES(%L,%L,%L)','player-pictures',pg_temp.pp716id(n)::text,pg_temp.pp716id(owner_n))
$$;

-- ── Fixtures ───────────────────────────────────────────────────────────────
-- On Academy (100) has player_pictures, Off Academy (101) doesn't. At On: Pep Guardiola and his colleague Jürgen Klopp.
-- At Off: Carlo Ancelotti. Squad rows: Kevin De Bruyne (Pep's, 40), Erling Haaland (Pep's, coach left, 41),
-- Mohamed Salah (Jürgen's, 42), Jude Bellingham (Carlo's, 43). Kevin has his own login (20); Michel De Bruyne is his
-- guardian (30).
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.pp716id(n),'synthetic-'||n||'@pictures716.invalid',now() FROM unnest(ARRAY[1,2,10,11,12,20,30]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.pp716id(1),'club','Txiki Begiristain'),(pg_temp.pp716id(2),'club','Florentino Perez'),
 (pg_temp.pp716id(10),'coach','Pep Guardiola'),(pg_temp.pp716id(11),'coach','Jurgen Klopp'),(pg_temp.pp716id(12),'coach','Carlo Ancelotti'),
 (pg_temp.pp716id(20),'player','Kevin De Bruyne'),(pg_temp.pp716id(30),'parent','Michel De Bruyne');
INSERT INTO public.organizations(id,admin_user_id,name,join_code) VALUES
 (pg_temp.pp716id(100),pg_temp.pp716id(1),'Pictures On Academy','P716N1'),
 (pg_temp.pp716id(101),pg_temp.pp716id(2),'Pictures Off Academy','P716F1');
INSERT INTO public.coach_details(user_id,organization_id) VALUES
 (pg_temp.pp716id(10),pg_temp.pp716id(100)),(pg_temp.pp716id(11),pg_temp.pp716id(100)),(pg_temp.pp716id(12),pg_temp.pp716id(101));
INSERT INTO public.squad_players(id,coach_user_id,player_name,age_group,linked_player_id,organization_id) VALUES
 (pg_temp.pp716id(40),pg_temp.pp716id(10),'Kevin De Bruyne','U16',pg_temp.pp716id(20),pg_temp.pp716id(100)),
 (pg_temp.pp716id(41),pg_temp.pp716id(10),'Erling Haaland','U16',NULL,pg_temp.pp716id(100)),
 (pg_temp.pp716id(42),pg_temp.pp716id(11),'Mohamed Salah','U16',NULL,pg_temp.pp716id(100)),
 (pg_temp.pp716id(43),pg_temp.pp716id(12),'Jude Bellingham','U16',NULL,pg_temp.pp716id(101));
UPDATE public.squad_players SET status='coach_departed' WHERE id=pg_temp.pp716id(41);
INSERT INTO public.player_parent_links(player_user_id,parent_user_id) VALUES (pg_temp.pp716id(20),pg_temp.pp716id(30));
INSERT INTO public.academy_features(organization_id,feature) VALUES(pg_temp.pp716id(100),'player_pictures');

SET LOCAL ROLE authenticated;

-- ── 1. A coach, their own player, the switch on ────────────────────────────
SELECT pg_temp.pp716actor(10);
SELECT pg_temp.pp716check(NOT pg_temp.pp716refused(pg_temp.pp716add(40,10)),'1 Pep adds Kevin''s picture');
SELECT pg_temp.pp716check(pg_temp.pp716seen(40)=1,'1 and reads it');
WITH changed AS (UPDATE storage.objects SET owner=owner WHERE bucket_id='player-pictures' AND name=pg_temp.pp716id(40)::text RETURNING 1)
SELECT pg_temp.pp716check((SELECT count(*) FROM changed)=1,'1 and replaces it');

-- ── 2. Nobody else ─────────────────────────────────────────────────────────
SELECT pg_temp.pp716check(pg_temp.pp716refused(pg_temp.pp716add(42,10)),'2 Pep can''t add a picture of his colleague''s player');
SELECT pg_temp.pp716check(pg_temp.pp716refused(pg_temp.pp716add(41,10)),'2 nor of a player he no longer coaches');
SELECT pg_temp.pp716check(pg_temp.pp716refused(pg_temp.pp716add(43,10)),'2 nor of another academy''s player');
SELECT pg_temp.pp716check(pg_temp.pp716refused(format('INSERT INTO storage.objects(bucket_id,name,owner) VALUES(%L,%L,%L)',
  'player-pictures','../'||pg_temp.pp716id(40)::text,pg_temp.pp716id(10))),'2 a name that isn''t a squad player id is refused, not an error');
SELECT pg_temp.pp716actor(11);
SELECT pg_temp.pp716check(pg_temp.pp716seen(40)=0,'2 Jurgen, Pep''s colleague, doesn''t see Kevin''s picture');
SELECT pg_temp.pp716check(pg_temp.pp716refused(pg_temp.pp716add(40,11)),'2 nor adds one');
SELECT pg_temp.pp716actor(12);
SELECT pg_temp.pp716check(pg_temp.pp716refused(pg_temp.pp716add(43,12)),'2 Carlo can''t add his own player''s picture: his academy''s switch is off');
SELECT pg_temp.pp716actor(20);
SELECT pg_temp.pp716check(pg_temp.pp716seen(40)=0,'2 Kevin doesn''t see his own picture');
SELECT pg_temp.pp716actor(30);
SELECT pg_temp.pp716check(pg_temp.pp716seen(40)=0,'2 nor does his guardian');
SELECT pg_temp.pp716check(pg_temp.pp716refused(pg_temp.pp716add(40,30)),'2 who can''t add one either');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
SELECT pg_temp.pp716check(pg_temp.pp716seen(40)=0,'2 signed out sees nothing');
SELECT pg_temp.pp716check(pg_temp.pp716refused(pg_temp.pp716add(42,10)),'2 and adds nothing');
RESET ROLE;

-- ── 3. The kill switch, then removing ──────────────────────────────────────
DELETE FROM public.academy_features WHERE organization_id=pg_temp.pp716id(100) AND feature='player_pictures';
SET LOCAL ROLE authenticated;
SELECT pg_temp.pp716actor(10);
SELECT pg_temp.pp716check(pg_temp.pp716seen(40)=0,'3 deleting the switch row closes Pep''s reads at once');
RESET ROLE;
INSERT INTO public.academy_features(organization_id,feature) VALUES(pg_temp.pp716id(100),'player_pictures');
SET LOCAL ROLE authenticated;
SELECT pg_temp.pp716actor(10);
WITH gone AS (DELETE FROM storage.objects WHERE bucket_id='player-pictures' AND name=pg_temp.pp716id(40)::text RETURNING 1)
SELECT pg_temp.pp716check((SELECT count(*) FROM gone)=1,'3 switched back on, Pep removes Kevin''s picture');
RESET ROLE;

DO $$ DECLARE failures text; total integer;
BEGIN
 SELECT count(*) INTO total FROM pg_temp.pp716_results;
 IF total <> 17 THEN RAISE EXCEPTION 'Player pictures: % checks ran; expected 17', total; END IF;
 SELECT string_agg(label, E'\n') INTO failures FROM pg_temp.pp716_results WHERE NOT ok;
 IF failures IS NOT NULL THEN RAISE EXCEPTION 'Player pictures checks failed:%', E'\n' || failures; END IF;
 RAISE NOTICE 'Player pictures: % of % passed', total, total;
END $$;
ROLLBACK;
