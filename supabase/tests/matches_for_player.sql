-- @trak-suite mode=--matches-for-player in-all=true
-- TRAK-702 (Player frame 9/14): matches_for_player() lists the caller's own published match evaluations, played or not:
-- the score, played, started or came on (a bench player who started in a starter's place started, TRAK-519), their
-- goals and assists, and their own copy of the evaluation. Never a guardian's, never without consent, never with games
-- off, never a match before the player joined the roster unless the coach evaluated them in it, never an unpublished
-- one. Test people are named after footballers. Synthetic fixtures; rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing matches-for-player fixtures outside disposable harness';
 END IF;
END $$;
CREATE FUNCTION pg_temp.m702id(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('97020000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE m702_results(label text, ok boolean);
GRANT SELECT, INSERT ON m702_results TO authenticated, anon, service_role;
CREATE FUNCTION pg_temp.m702actor(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.m702id(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.m702check(ok boolean, label text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.m702_results VALUES(label, ok IS TRUE)
$$;
-- True when the statement fails with exactly this SQLSTATE.
CREATE FUNCTION pg_temp.m702refused(statement text, code text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN st := SQLSTATE; END;
 RETURN st IS NOT DISTINCT FROM code;
END $$;
-- The caller's rows for one match.
CREATE FUNCTION pg_temp.m702row(match integer) RETURNS SETOF record LANGUAGE sql AS $$
 SELECT m.played, m.started, m.goals, m.assists, m.our_score, m.their_score, m.job, m.did_job, m.against_expectation,
   m.note, m.coach_name, m.opponent
 FROM public.matches_for_player() m WHERE m.event_id = pg_temp.m702id(match)
$$;

-- ── Fixtures ───────────────────────────────────────────────────────────────
-- Luiz Felipe Scolari (10) coaches the U16. Match 500 (two days ago, 2–0, published): Marcos (40) and Cafu (41) start;
-- Roberto Carlos (42) and Ronaldinho (43) are on the bench; Rivaldo (44) isn't selected. Cafu doesn't show and Roberto
-- Carlos starts in his place; Ronaldinho comes on. Marcos scores, Ronaldinho assists; Ronaldinho scores, Marcos
-- assists. Match 501 (yesterday) is saved, not published. Kaka (45) joined the roster today. Edmilson (46) has been on
-- the roster a month but has no consent. Each consented player has a guardian (n + 10).
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.m702id(n),'synthetic-'||n||'@matches702.invalid',now() FROM unnest(ARRAY[1,10,20,21,22,23,24,25,26,30,31,32,33,34,35]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.m702id(1),'club','Ricardo Teixeira'),(pg_temp.m702id(10),'coach','Luiz Felipe Scolari'),
 (pg_temp.m702id(20),'player','Marcos'),(pg_temp.m702id(21),'player','Cafu'),(pg_temp.m702id(22),'player','Roberto Carlos'),
 (pg_temp.m702id(23),'player','Ronaldinho'),(pg_temp.m702id(24),'player','Rivaldo'),(pg_temp.m702id(25),'player','Kaka'),
 (pg_temp.m702id(26),'player','Edmilson'),
 (pg_temp.m702id(30),'parent','Gilberto Silva'),(pg_temp.m702id(31),'parent','Lucio'),(pg_temp.m702id(32),'parent','Denilson'),
 (pg_temp.m702id(33),'parent','Juninho'),(pg_temp.m702id(34),'parent','Kleberson'),(pg_temp.m702id(35),'parent','Vampeta');
INSERT INTO public.organizations(id,admin_user_id,name,join_code) VALUES(pg_temp.m702id(100),pg_temp.m702id(1),'Matches Academy','M702N1');
INSERT INTO public.academy_features(organization_id,feature) VALUES(pg_temp.m702id(100),'games') ON CONFLICT DO NOTHING;
INSERT INTO public.coach_details(user_id,organization_id) VALUES(pg_temp.m702id(10),pg_temp.m702id(100));
INSERT INTO public.player_details(user_id,date_of_birth) SELECT pg_temp.m702id(n), current_date - interval '14 years' FROM generate_series(20,26) n;
INSERT INTO public.player_parent_links(player_user_id,parent_user_id) SELECT pg_temp.m702id(c), pg_temp.m702id(c + 10) FROM generate_series(20,25) c;
INSERT INTO public.squad_players(id,coach_user_id,player_name,linked_player_id,age_group,position,created_at)
 SELECT pg_temp.m702id(n + 20), pg_temp.m702id(10), p.full_name, pg_temp.m702id(n), 'U16', 'Midfielder',
   CASE WHEN n = 25 THEN now() ELSE now() - interval '30 days' END
 FROM generate_series(20,26) n JOIN public.profiles p ON p.user_id = pg_temp.m702id(n);
INSERT INTO public.coach_calendar_events(id,coach_user_id,title,event_type,opponent,home_away,starts_at,start_time,published,squad,competition) VALUES
 (pg_temp.m702id(500),pg_temp.m702id(10),'vs Germany','match','Germany','home',now() - interval '2 days','19:00',true,'U16','league'),
 (pg_temp.m702id(501),pg_temp.m702id(10),'at Turkey','match','Turkey','away',now() - interval '1 day','19:00',true,'U16','league');
-- The plans as they locked at kick-off (written as the operator: the app can't touch them after kick-off).
INSERT INTO public.game_plans(event_id,strength,scouting,goals,formation)
 SELECT pg_temp.m702id(m),'similar','','[]','4-4-2' FROM unnest(ARRAY[500,501]) m;
INSERT INTO public.game_plan_players(event_id,squad_player_id,role,slot,job,note,context,expectation)
 SELECT pg_temp.m702id(m), pg_temp.m702id(sp), role, slot, job, '', '{}', 'usual'
 FROM unnest(ARRAY[500,501]) m,
  (VALUES (40,'starter',1,'Win the ball back high'),(41,'starter',6,'Hold the right'),(42,'bench',NULL,'Hold the left'),
          (43,'bench',NULL,'')) AS plan(sp,role,slot,job);
SET LOCAL ROLE authenticated;
SELECT pg_temp.m702actor(g), public.record_parental_consent(pg_temp.m702id(c),'parent','{"coaching_records":true}'::jsonb,
  'synthetic-v1','Synthetic disposable consent.') FROM generate_series(30,35) g, LATERAL (SELECT g - 10 AS c) child;

SELECT pg_temp.m702actor(10);
SELECT public.save_game_evaluation(pg_temp.m702id(500), 2, 0,
  jsonb_build_array(jsonb_build_object('scorer',pg_temp.m702id(40),'assist',pg_temp.m702id(43)),
                    jsonb_build_object('scorer',pg_temp.m702id(43),'assist',pg_temp.m702id(40))), '', '{}',
  jsonb_build_array(
    jsonb_build_object('id',pg_temp.m702id(40),'played',true,'did_job','yes','against_expectation','above','note','Great pressing.'),
    jsonb_build_object('id',pg_temp.m702id(41),'played',false),
    jsonb_build_object('id',pg_temp.m702id(42),'played',true,'did_job','partly','against_expectation','met','started_for',pg_temp.m702id(41)),
    jsonb_build_object('id',pg_temp.m702id(43),'played',true,'did_job','not_yet','against_expectation','below')));
SELECT public.publish_game_evaluation(pg_temp.m702id(500));
SELECT public.save_game_evaluation(pg_temp.m702id(501), 1, 1, jsonb_build_array(jsonb_build_object('scorer',pg_temp.m702id(40),'assist',NULL)),
  'A corner', '{}', jsonb_build_array(jsonb_build_object('id',pg_temp.m702id(40),'played',true,'did_job','yes','against_expectation','met')));

-- ── 1. The player's own evaluation ─────────────────────────────────────────
SELECT pg_temp.m702actor(20);
SELECT pg_temp.m702check((SELECT row(played, started, goals, assists, our_score, their_score, job, did_job, against_expectation, note, coach_name, opponent)
    = row(true, true, 1, 1, 2, 0, 'Win the ball back high', 'yes', 'above', 'Great pressing.', 'Luiz Felipe Scolari', 'Germany')
  FROM pg_temp.m702row(500) AS m(played boolean, started boolean, goals integer, assists integer, our_score integer, their_score integer,
    job text, did_job text, against_expectation text, note text, coach_name text, opponent text)),
  '1 Marcos reads his match: 2-0, started, a goal and an assist, his job, both verdicts, his note, the coach');
SELECT pg_temp.m702check((SELECT count(*) FROM public.matches_for_player()) = 1,
  '1 the saved, unpublished match isn''t listed');

-- ── 2. Started, came on, didn't play ───────────────────────────────────────
SELECT pg_temp.m702actor(21);
SELECT pg_temp.m702check((SELECT row(played, started, our_score, job, did_job, note) IS NOT DISTINCT FROM row(false, false, 2, NULL::text, NULL::text, NULL::text)
  FROM pg_temp.m702row(500) AS m(played boolean, started boolean, goals integer, assists integer, our_score integer, their_score integer,
    job text, did_job text, against_expectation text, note text, coach_name text, opponent text)),
  '2 Cafu didn''t play: the score, and nothing of an evaluation');
SELECT pg_temp.m702actor(22);
SELECT pg_temp.m702check((SELECT played AND started AND did_job = 'partly'
  FROM pg_temp.m702row(500) AS m(played boolean, started boolean, goals integer, assists integer, our_score integer, their_score integer,
    job text, did_job text, against_expectation text, note text, coach_name text, opponent text)),
  '2 Roberto Carlos, from the bench in Cafu''s place, started');
SELECT pg_temp.m702actor(23);
SELECT pg_temp.m702check((SELECT played AND NOT started AND goals = 1 AND assists = 1
  FROM pg_temp.m702row(500) AS m(played boolean, started boolean, goals integer, assists integer, our_score integer, their_score integer,
    job text, did_job text, against_expectation text, note text, coach_name text, opponent text)),
  '2 Ronaldinho came on, with his goal and his assist');
SELECT pg_temp.m702actor(24);
SELECT pg_temp.m702check((SELECT NOT played AND NOT started
  FROM pg_temp.m702row(500) AS m(played boolean, started boolean, goals integer, assists integer, our_score integer, their_score integer,
    job text, did_job text, against_expectation text, note text, coach_name text, opponent text)),
  '2 Rivaldo, on the roster but not selected, didn''t play');

-- ── 3. Who reads nothing ──────────────────────────────────────────────────
SELECT pg_temp.m702actor(25);
SELECT pg_temp.m702check(NOT EXISTS (SELECT 1 FROM public.matches_for_player()), '3 Kaka joined after the match: nothing');
SELECT pg_temp.m702actor(26);
SELECT pg_temp.m702check(NOT EXISTS (SELECT 1 FROM public.matches_for_player()), '3 Edmilson has no consent: nothing');
SELECT pg_temp.m702actor(30);
SELECT pg_temp.m702check(NOT EXISTS (SELECT 1 FROM public.matches_for_player()), '3 Marcos''s guardian reads nothing: the player only');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT pg_temp.m702check(pg_temp.m702refused('SELECT * FROM public.matches_for_player()', '42501'), '3 a signed-out caller is refused');
RESET ROLE;
DELETE FROM public.academy_features WHERE organization_id = pg_temp.m702id(100) AND feature = 'games';
SET LOCAL ROLE authenticated;
SELECT pg_temp.m702actor(20);
SELECT pg_temp.m702check(NOT EXISTS (SELECT 1 FROM public.matches_for_player()), '3 games switched off: Marcos reads nothing');
RESET ROLE;

DO $$ DECLARE failures text; total integer;
BEGIN
 SELECT count(*) INTO total FROM pg_temp.m702_results;
 IF total <> 11 THEN RAISE EXCEPTION 'Matches for player: % checks ran; expected 11', total; END IF;
 SELECT string_agg(label, E'\n') INTO failures FROM pg_temp.m702_results WHERE NOT ok;
 IF failures IS NOT NULL THEN RAISE EXCEPTION 'Matches for player checks failed:%', E'\n' || failures; END IF;
 RAISE NOTICE 'Matches for player: % of % passed', total, total;
END $$;
ROLLBACK;
