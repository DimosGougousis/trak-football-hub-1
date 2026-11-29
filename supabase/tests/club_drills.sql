-- @trak-suite mode=--club-drills in-all=true
-- TRAK-637 (Club drills 1/7): a club's own drills and their pictures belong to one academy. Its coaches read them while
-- the academy's club_drills switch is on; a coach of another academy, a club admin, a player, a guardian and a
-- signed-out caller read nothing. No app role adds, changes or removes a club drill or a picture. A plan practice can
-- come from a club drill of the coach's own academy only, and keeps its copy if the drill goes. Bad values are refused.
-- Test people are named after footballers. Synthetic fixtures; the suite rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing club-drills fixtures outside disposable harness';
 END IF;
END $$;
-- The hosted project grants these; policies decide. Mirror it here.
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated, service_role;

CREATE FUNCTION pg_temp.t637id(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('96370000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE t637_results(label text, ok boolean);
GRANT SELECT, INSERT ON t637_results TO authenticated, anon, service_role;
CREATE FUNCTION pg_temp.t637actor(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.t637id(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.t637check(ok boolean, label text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.t637_results VALUES(label, ok IS TRUE)
$$;
-- True when the statement fails with exactly this SQLSTATE.
CREATE FUNCTION pg_temp.t637refused(statement text, code text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN st := SQLSTATE; END;
 RETURN st IS NOT DISTINCT FROM code;
END $$;
-- How many rows a statement changed (0 when a rule hid them).
CREATE FUNCTION pg_temp.t637changed(statement text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
 EXECUTE statement; GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;
-- How many club drills and club drill pictures the caller can see.
CREATE FUNCTION pg_temp.t637drills() RETURNS bigint LANGUAGE sql AS $$ SELECT count(*) FROM public.club_drills $$;
CREATE FUNCTION pg_temp.t637pics() RETURNS bigint LANGUAGE sql AS $$
 SELECT count(*) FROM storage.objects WHERE bucket_id = 'club-drills'
$$;
-- A plan practice, as the app sends it.
CREATE FUNCTION pg_temp.t637p(name text, extra jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('part','Skill','part_type','rondo','name',name,'minutes',8,'how','Press fast') || extra
$$;
CREATE FUNCTION pg_temp.t637save(event_n integer, extra jsonb) RETURNS text LANGUAGE sql AS $$
 SELECT format('SELECT public.save_training_plan(%L,%L::jsonb)', pg_temp.t637id(event_n),
   jsonb_build_array(pg_temp.t637p('Press the receiver', extra)))
$$;
-- A club drill row with good values, for the bad-value checks (run as the owner, as an operator's load is).
CREATE FUNCTION pg_temp.t637insert(org integer, drill integer, extra text) RETURNS text LANGUAGE sql AS $$
 SELECT format('INSERT INTO public.club_drills(id,organization_id,name,kind,club_group,minutes,why,how,watch,pictures) '
   'SELECT %L,%L,''Rondo 7v2'',''skill'',''attacking'',10,''Keep it'',ARRAY[''One touch''],ARRAY[''Body open''],''{}'' %s',
   pg_temp.t637id(drill), pg_temp.t637id(org), extra)
$$;

-- ── Fixtures ───────────────────────────────────────────────────────────────
-- Two academies, both with Training and Club drills on: Lisbon (100) and Porto (101). Eusébio and Rui Costa coach at
-- Lisbon, José Mourinho at Porto; Luís Figo is Lisbon's club admin (not a coach), Cristiano Ronaldo a player and
-- Deco a guardian.
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.t637id(n),'synthetic-'||n||'@clubdrills637.invalid',now() FROM unnest(ARRAY[1,2,10,11,12,20,30]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.t637id(1),'club','Luís Figo'),(pg_temp.t637id(2),'club','Vítor Baía'),
 (pg_temp.t637id(10),'coach','Eusébio'),(pg_temp.t637id(11),'coach','Rui Costa'),
 (pg_temp.t637id(12),'coach','José Mourinho'),(pg_temp.t637id(20),'player','Cristiano Ronaldo'),
 (pg_temp.t637id(30),'parent','Deco');
INSERT INTO public.organizations(id,admin_user_id,name,join_code) VALUES
 (pg_temp.t637id(100),pg_temp.t637id(1),'Club Drills Lisbon','T637L1'),
 (pg_temp.t637id(101),pg_temp.t637id(2),'Club Drills Porto','T637P1');
DELETE FROM public.academy_features WHERE feature IN ('games','training');
INSERT INTO public.coach_details(user_id,organization_id) VALUES
 (pg_temp.t637id(10),pg_temp.t637id(100)),(pg_temp.t637id(11),pg_temp.t637id(100)),(pg_temp.t637id(12),pg_temp.t637id(101));
INSERT INTO public.player_details(user_id,date_of_birth) VALUES(pg_temp.t637id(20),'2000-01-01');
INSERT INTO public.academy_features(organization_id,feature) VALUES
 (pg_temp.t637id(100),'training'),(pg_temp.t637id(100),'club_drills'),
 (pg_temp.t637id(101),'training'),(pg_temp.t637id(101),'club_drills');
-- Lisbon has two drills (one with two pictures), Porto one. One more object sits in the bucket, listed by no drill.
INSERT INTO storage.buckets(id,name,public) VALUES('club-drills','club-drills',false) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.club_drills(id,organization_id,name,their_name,kind,club_group,time_label,minutes,players,pitches,area,
  why,how,watch,pictures,position) VALUES
 (pg_temp.t637id(200),pg_temp.t637id(100),'Press the receiver','Pressing duel','skill','defending','4×2′',8,
  '29','3','','Press fast, then stay on your feet.',ARRAY['The coach starts each go.','Each pair attacks twice and defends twice.'],
  ARRAY['Stay on your feet.'],
  ARRAY[pg_temp.t637id(100)||'/'||pg_temp.t637id(200)||'/1.jpg', pg_temp.t637id(100)||'/'||pg_temp.t637id(200)||'/2.jpg'],1),
 (pg_temp.t637id(201),pg_temp.t637id(100),'Corners','Corner routines','setpieces','setpieces','2×15′',30,'20 + 1 GK','1',
  'Final third','Practise corner routines.',ARRAY['Four corners each side.'],
  ARRAY['Someone covers the edge of the box.'],'{}',2),
 (pg_temp.t637id(202),pg_temp.t637id(101),'Rondo 7v2','Rondo','skill','attacking','10′',10,'31','4','10×10 m',
  'Keep the ball with one touch.',ARRAY['One touch.'],ARRAY['Body open.'],
  ARRAY[pg_temp.t637id(101)||'/'||pg_temp.t637id(202)||'/1.jpg'],1);
INSERT INTO storage.objects(bucket_id,name) VALUES
 ('club-drills',pg_temp.t637id(100)||'/'||pg_temp.t637id(200)||'/1.jpg'),
 ('club-drills',pg_temp.t637id(100)||'/'||pg_temp.t637id(200)||'/2.jpg'),
 ('club-drills',pg_temp.t637id(101)||'/'||pg_temp.t637id(202)||'/1.jpg'),
 ('club-drills',pg_temp.t637id(100)||'/stray.jpg');
INSERT INTO public.coach_calendar_events(id,coach_user_id,title,event_type,opponent,starts_at,start_time,published,status) VALUES
 (pg_temp.t637id(500),pg_temp.t637id(10),'Pressing','training',NULL,'2054-11-06 10:30+00','10:30',true,'scheduled'),
 (pg_temp.t637id(501),pg_temp.t637id(12),'Porto training','training',NULL,'2054-11-06 10:30+00','10:30',true,'scheduled');

-- ── 1. The academy's coaches read its club drills and their pictures ──────
SET LOCAL ROLE authenticated;
SELECT pg_temp.t637actor(10);
SELECT pg_temp.t637check(pg_temp.t637drills()=2 AND NOT EXISTS(SELECT 1 FROM public.club_drills WHERE organization_id<>pg_temp.t637id(100)),
  '1 a coach reads their academy''s two club drills, and only those');
SELECT pg_temp.t637check((SELECT their_name||'|'||time_label||'|'||array_length(how,1) FROM public.club_drills WHERE id=pg_temp.t637id(200))
  ='Pressing duel|4×2′|2','1 with the staff''s own wording');
SELECT pg_temp.t637check(pg_temp.t637pics()=2,'1 and the two pictures those drills list');
SELECT pg_temp.t637actor(11);
SELECT pg_temp.t637check(pg_temp.t637drills()=2 AND pg_temp.t637pics()=2,'1 a colleague at the same academy reads them too');

-- ── 2. Nobody else reads them ───────────────────────────────────────────────
SELECT pg_temp.t637actor(12);
SELECT pg_temp.t637check(pg_temp.t637drills()=1 AND NOT EXISTS(SELECT 1 FROM public.club_drills WHERE organization_id=pg_temp.t637id(100)),
  '2 a coach of another academy reads only their own academy''s drill');
SELECT pg_temp.t637check(pg_temp.t637pics()=1 AND NOT EXISTS(SELECT 1 FROM storage.objects
  WHERE bucket_id='club-drills' AND name LIKE pg_temp.t637id(100)||'/%'),'2 and none of the other academy''s pictures');
SELECT pg_temp.t637actor(1);
SELECT pg_temp.t637check(pg_temp.t637drills()=0 AND pg_temp.t637pics()=0,'2 the club admin (not a coach) reads none');
SELECT pg_temp.t637actor(20);
SELECT pg_temp.t637check(pg_temp.t637drills()=0 AND pg_temp.t637pics()=0,'2 a player reads none');
SELECT pg_temp.t637actor(30);
SELECT pg_temp.t637check(pg_temp.t637drills()=0 AND pg_temp.t637pics()=0,'2 a guardian reads none');
SELECT pg_temp.t637actor(10);
SELECT pg_temp.t637check(NOT EXISTS(SELECT 1 FROM storage.objects WHERE name=pg_temp.t637id(100)||'/stray.jpg'),
  '2 a coach can''t read a picture no drill lists, even in their academy''s folder');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims','',true);
SELECT pg_temp.t637check(pg_temp.t637refused('SELECT count(*) FROM public.club_drills','42501'),'2 signed out: no club drills');
SELECT pg_temp.t637check(pg_temp.t637pics()=0,'2 signed out: no pictures');
RESET ROLE;

-- ── 3. No app role writes a club drill or a picture ─────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.t637actor(10);
SELECT pg_temp.t637check(pg_temp.t637refused(pg_temp.t637insert(100,210,''),'42501'),'3 a coach can''t add a club drill');
SELECT pg_temp.t637check(pg_temp.t637refused('UPDATE public.club_drills SET name=''Mine now''','42501'),'3 or change one');
SELECT pg_temp.t637check(pg_temp.t637refused('DELETE FROM public.club_drills','42501'),'3 or remove one');
SELECT pg_temp.t637check(pg_temp.t637refused(format('INSERT INTO storage.objects(bucket_id,name) VALUES(''club-drills'',%L)',
  pg_temp.t637id(100)||'/'||pg_temp.t637id(201)||'/1.jpg'),'42501'),'3 or add a picture');
SELECT pg_temp.t637check(pg_temp.t637changed('UPDATE storage.objects SET name=name||''x'' WHERE bucket_id=''club-drills''')=0,
  '3 or rename one');
SELECT pg_temp.t637check(pg_temp.t637changed('DELETE FROM storage.objects WHERE bucket_id=''club-drills''')=0,'3 or delete one');
RESET ROLE;
SELECT pg_temp.t637check((SELECT count(*) FROM storage.objects WHERE bucket_id='club-drills')=4
  AND (SELECT name FROM public.club_drills WHERE id=pg_temp.t637id(200))='Press the receiver','3 and everything is as it was');

-- ── 4. A plan practice from a club drill ────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.t637actor(10);
SELECT public.save_training_plan(pg_temp.t637id(500), jsonb_build_array(
  pg_temp.t637p('Activation', '{"part":"Get ready","part_type":"warmup","minutes":10,"how":""}'),
  pg_temp.t637p('Press the receiver', jsonb_build_object('source','club','club_drill',pg_temp.t637id(200),'time_label','4×2′'))));
SELECT pg_temp.t637check((SELECT string_agg(source||':'||COALESCE(club_drill::text,'-')||':'||COALESCE(time_label,'-'),',' ORDER BY position)
  FROM public.training_plan_practices WHERE event_id=pg_temp.t637id(500))
  ='own:-:-,club:'||pg_temp.t637id(200)||':4×2′','4 a coach saves a plan with a club drill, its id and the staff''s time');
SELECT pg_temp.t637check(pg_temp.t637refused(pg_temp.t637save(500,jsonb_build_object('source','club','club_drill',pg_temp.t637id(202))),'42501'),
  '4 a practice can''t name another academy''s club drill');
SELECT pg_temp.t637check(pg_temp.t637refused(pg_temp.t637save(500,jsonb_build_object('club_drill',pg_temp.t637id(200))),'23514'),
  '4 a club drill only on a club practice');
SELECT pg_temp.t637check(pg_temp.t637refused(pg_temp.t637save(500,'{"source":"trak","trak_drill":"lib-x","time_label":"4×2′"}'),'23514'),
  '4 the staff''s time only on a club practice');
SELECT pg_temp.t637check(pg_temp.t637refused(pg_temp.t637save(500,jsonb_build_object('source','club','club_drill',pg_temp.t637id(200),
  'time_label',repeat('x',41))),'23514'),'4 a time over 40 characters');
SELECT pg_temp.t637actor(12);
SELECT pg_temp.t637check(pg_temp.t637refused(pg_temp.t637save(501,jsonb_build_object('source','club','club_drill',pg_temp.t637id(200))),'42501'),
  '4 Porto''s coach can''t put Lisbon''s club drill in a plan');
RESET ROLE;

-- ── 5. The switch ───────────────────────────────────────────────────────────
DELETE FROM public.academy_features WHERE organization_id=pg_temp.t637id(100) AND feature='club_drills';
SET LOCAL ROLE authenticated;
SELECT pg_temp.t637actor(10);
SELECT pg_temp.t637check(pg_temp.t637drills()=0 AND pg_temp.t637pics()=0,'5 switched off: the academy''s coaches read no club drill or picture');
SELECT pg_temp.t637check(pg_temp.t637refused(pg_temp.t637save(500,jsonb_build_object('source','club','club_drill',pg_temp.t637id(200))),'42501'),
  '5 and can''t put one in a plan');
SELECT pg_temp.t637check((SELECT count(*) FROM public.training_plan_practices WHERE event_id=pg_temp.t637id(500) AND source='club')=1,
  '5 a plan saved before keeps its club practice');
SELECT pg_temp.t637actor(12);
SELECT pg_temp.t637check(pg_temp.t637drills()=1,'5 another academy with the switch on is unaffected');
RESET ROLE;
INSERT INTO public.academy_features(organization_id,feature) VALUES(pg_temp.t637id(100),'club_drills');

-- ── 6. A removed drill leaves the plan's copy ───────────────────────────────
DELETE FROM public.club_drills WHERE id=pg_temp.t637id(200);
SELECT pg_temp.t637check((SELECT name||'|'||source||'|'||COALESCE(club_drill::text,'-')||'|'||time_label FROM public.training_plan_practices
  WHERE event_id=pg_temp.t637id(500) AND position=2)='Press the receiver|club|-|4×2′',
  '6 an operator removes a drill: the plan keeps its copy, with no link back');

-- ── 7. Bad values are refused (even for an operator) ────────────────────────
SELECT pg_temp.t637check(pg_temp.t637changed(pg_temp.t637insert(100,220,''))=1,'7 control: a good row goes in');
SELECT pg_temp.t637check(pg_temp.t637refused(replace(pg_temp.t637insert(100,221,''),'''skill''','''defending'''),'23514'),
  '7 an unknown kind');
SELECT pg_temp.t637check(pg_temp.t637refused(replace(pg_temp.t637insert(100,222,''),'''attacking''','''midfield'''),'23514'),
  '7 an unknown club group');
SELECT pg_temp.t637check(pg_temp.t637refused(replace(pg_temp.t637insert(100,223,''),'ARRAY[''One touch'']','ARRAY['' '']'),'23514'),
  '7 a blank step');
SELECT pg_temp.t637check(pg_temp.t637refused(replace(pg_temp.t637insert(100,224,''),'ARRAY[''Body open'']','''{}''::text[]'),'23514'),
  '7 no Watch for points');
SELECT pg_temp.t637check(pg_temp.t637refused(replace(pg_temp.t637insert(100,225,''),',10,',',3,'),'23514'),
  '7 fewer than 5 minutes');
SELECT pg_temp.t637check(pg_temp.t637refused(replace(pg_temp.t637insert(100,226,''),'''{}''',
  quote_literal(ARRAY[pg_temp.t637id(101)||'/'||pg_temp.t637id(226)||'/1.jpg'])),'23514'),
  '7 a picture in another academy''s folder');
SELECT pg_temp.t637check(pg_temp.t637refused(replace(pg_temp.t637insert(100,227,''),'''{}''',
  quote_literal(ARRAY[pg_temp.t637id(100)||'/'||pg_temp.t637id(200)||'/1.jpg'])),'23514'),
  '7 a picture in another drill''s folder');
SELECT pg_temp.t637check(pg_temp.t637refused(replace(pg_temp.t637insert(100,228,''),'''{}''',
  quote_literal(ARRAY[pg_temp.t637id(100)||'/'||pg_temp.t637id(228)||'/../x.jpg'])),'23514'),
  '7 a picture name that climbs out of its folder');
SELECT pg_temp.t637check(pg_temp.t637refused(
  'INSERT INTO public.academy_features(organization_id,feature) VALUES('''||pg_temp.t637id(101)||''',''club_drill'')','23514'),
  '7 a misspelt switch');

DO $$ DECLARE failures text; total integer;
BEGIN
 SELECT count(*) INTO total FROM pg_temp.t637_results;
 IF total <> 40 THEN RAISE EXCEPTION 'Club drills: % checks ran; expected 40', total; END IF;
 SELECT string_agg(label, E'\n') INTO failures FROM pg_temp.t637_results WHERE NOT ok;
 IF failures IS NOT NULL THEN RAISE EXCEPTION 'Club drills checks failed:%', E'\n' || failures; END IF;
 RAISE NOTICE 'Club drills: % of % passed', total, total;
END $$;
ROLLBACK;
