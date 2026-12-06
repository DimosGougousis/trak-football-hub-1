-- @trak-suite mode=--player-of-match in-all=true
-- TRAK-746 (Awards 3/5, index TRAK-743): Player of the match, one per match. Changing the pick moves the same award to
-- the new player, who must be in that match's squad and have consent; every other award stays with its player.
-- Test people are named after footballers. Synthetic fixtures; the suite rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing Player of the match fixtures outside disposable harness';
 END IF;
END $$;
CREATE FUNCTION pg_temp.pm(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('97460000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE pm_results(label text, ok boolean);
GRANT SELECT, INSERT ON pm_results TO authenticated, anon, service_role;
CREATE FUNCTION pg_temp.pm_check(ok boolean, label text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.pm_results VALUES(label, ok IS TRUE)
$$;
CREATE FUNCTION pg_temp.pm_refused(statement text, code text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN st := SQLSTATE; END;
 RETURN st IS NOT DISTINCT FROM code;
END $$;
CREATE FUNCTION pg_temp.pm_move(award integer, sp integer) RETURNS text LANGUAGE sql AS $$
 SELECT format('UPDATE public.recognition_awards SET squad_player_id=%L WHERE id=%L', pg_temp.pm(sp), pg_temp.pm(award))
$$;

-- ── Fixtures ───────────────────────────────────────────────────────────────
-- Otto Rehhagel coaches the U16s at an academy with awards on: Theodoros Zagorakis and Angelos Charisteas (adults),
-- and Giorgos Karagounis, 15, whose guardian hasn't consented. Sotirios Kyrgiakos is in his U14s.
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.pm(n),'synthetic-'||n||'@potm746.invalid',now() FROM unnest(ARRAY[1,10,20,21,22]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.pm(1),'club','Vasilis Tsiartas'),(pg_temp.pm(10),'coach','Otto Rehhagel'),
 (pg_temp.pm(20),'player','Theodoros Zagorakis'),(pg_temp.pm(21),'player','Angelos Charisteas'),(pg_temp.pm(22),'player','Giorgos Karagounis');
INSERT INTO public.organizations(id,admin_user_id,name,join_code) VALUES (pg_temp.pm(100),pg_temp.pm(1),'Player of the Match Academy','P746N1');
INSERT INTO public.academy_features(organization_id,feature) VALUES (pg_temp.pm(100),'awards') ON CONFLICT DO NOTHING;
INSERT INTO public.coach_details(user_id,organization_id) VALUES (pg_temp.pm(10),pg_temp.pm(100));
INSERT INTO public.player_details(user_id,date_of_birth) VALUES
 (pg_temp.pm(20),current_date - interval '20 years'),(pg_temp.pm(21),current_date - interval '20 years'),
 (pg_temp.pm(22),current_date - interval '15 years');
INSERT INTO public.squad_players(id,coach_user_id,player_name,age_group,linked_player_id) VALUES
 (pg_temp.pm(40),pg_temp.pm(10),'Theodoros Zagorakis','U16',pg_temp.pm(20)),
 (pg_temp.pm(41),pg_temp.pm(10),'Angelos Charisteas','U16',pg_temp.pm(21)),
 (pg_temp.pm(42),pg_temp.pm(10),'Giorgos Karagounis','U16',pg_temp.pm(22)),
 (pg_temp.pm(44),pg_temp.pm(10),'Sotirios Kyrgiakos','U14',NULL);
-- Two played U16 matches.
INSERT INTO public.coach_calendar_events(id,coach_user_id,organization_id,title,event_type,starts_at,event_date,start_time,published,squad)
SELECT pg_temp.pm(n),pg_temp.pm(10),pg_temp.pm(100),title,'match',(current_date - days) + time '17:30',current_date - days,time '17:30',true,'U16'
FROM (VALUES (50,'vs Synthetic Rovers',2),(51,'vs Synthetic Albion',9)) v(n,title,days);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.pm(10))::text,true);

-- ── 1. Given ───────────────────────────────────────────────────────────────
INSERT INTO public.recognition_awards(id,coach_user_id,squad_player_id,award_type,event_id)
 VALUES(pg_temp.pm(61),pg_temp.pm(10),pg_temp.pm(40),'player_of_match',pg_temp.pm(50));
SELECT pg_temp.pm_check(EXISTS(SELECT 1 FROM public.recognition_awards WHERE id=pg_temp.pm(61)),
  '1 a coach gives Player of the match for a match');

-- ── 2. One per match ───────────────────────────────────────────────────────
SELECT pg_temp.pm_check(pg_temp.pm_refused(format('INSERT INTO public.recognition_awards(coach_user_id,squad_player_id,award_type,event_id) VALUES(%L,%L,%L,%L)',
  pg_temp.pm(10),pg_temp.pm(41),'player_of_match',pg_temp.pm(50)),'23505'),'2 a second Player of the match for that match is refused');

-- ── 3. Changing the pick moves the same award ──────────────────────────────
UPDATE public.recognition_awards SET squad_player_id=pg_temp.pm(41) WHERE id=pg_temp.pm(61);
SELECT pg_temp.pm_check((SELECT array_agg(squad_player_id) FROM public.recognition_awards WHERE event_id=pg_temp.pm(50))=ARRAY[pg_temp.pm(41)],
  '3 changing the pick moves the same award to the other player');

-- ── 4. The new pick is checked ─────────────────────────────────────────────
SELECT pg_temp.pm_check(pg_temp.pm_refused(pg_temp.pm_move(61,44),'23514'),'4 the new pick must be in that match''s squad');
SELECT pg_temp.pm_check(pg_temp.pm_refused(pg_temp.pm_move(61,42),'42501'),'4 and not waiting for consent');

-- ── 5. Another match has its own ───────────────────────────────────────────
INSERT INTO public.recognition_awards(id,coach_user_id,squad_player_id,award_type,event_id)
 VALUES(pg_temp.pm(62),pg_temp.pm(10),pg_temp.pm(40),'player_of_match',pg_temp.pm(51));
SELECT pg_temp.pm_check(EXISTS(SELECT 1 FROM public.recognition_awards WHERE id=pg_temp.pm(62)),'5 another match has its own Player of the match');

-- ── 6. Every other award stays with its player ─────────────────────────────
INSERT INTO public.recognition_awards(id,coach_user_id,squad_player_id,award_type,awarded_for)
 VALUES(pg_temp.pm(63),pg_temp.pm(10),pg_temp.pm(40),'player_of_week','Synthetic reason');
SELECT pg_temp.pm_check(pg_temp.pm_refused(pg_temp.pm_move(63,41),'42501'),'6 any other award still can''t move to another player');
SELECT pg_temp.pm_check(pg_temp.pm_refused(format('UPDATE public.recognition_awards SET award_type=%L, event_id=%L WHERE id=%L',
  'player_of_match',pg_temp.pm(50),pg_temp.pm(63)),'23505'),'6 nor become a second Player of the match for a match');
RESET ROLE;

DO $$ DECLARE failures text; total integer;
BEGIN
 SELECT count(*) INTO total FROM pg_temp.pm_results;
 IF total <> 8 THEN RAISE EXCEPTION 'Player of the match: % checks ran; expected 8', total; END IF;
 SELECT string_agg(label, E'\n') INTO failures FROM pg_temp.pm_results WHERE NOT ok;
 IF failures IS NOT NULL THEN RAISE EXCEPTION 'Player of the match checks failed:%', E'\n' || failures; END IF;
 RAISE NOTICE 'Player of the match: % of % passed', total, total;
END $$;
ROLLBACK;
