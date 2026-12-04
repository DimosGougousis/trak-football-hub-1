-- @trak-suite mode=--user-seen-marks in-all=true
-- TRAK-681 fix 11: what a person has seen is saved on their account. Only its owner reads, saves, changes or clears a
-- mark; a mark's key must carry the owner's own id; anon can't read the table; unknown keys, a bare value and an
-- oversized value are refused; deleting the account removes the marks. Test people are named after footballers.
-- Synthetic fixtures; the suite rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing user-seen-marks fixtures outside disposable harness';
 END IF;
END $$;
CREATE FUNCTION pg_temp.t11id(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('96811000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE t11_results(label text, ok boolean);
GRANT SELECT, INSERT ON t11_results TO authenticated, anon, service_role;
CREATE FUNCTION pg_temp.t11actor(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.t11id(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.t11check(ok boolean, label text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.t11_results VALUES(label, ok IS TRUE)
$$;
CREATE FUNCTION pg_temp.t11refused(statement text, code text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN st := SQLSTATE; END;
 RETURN st IS NOT DISTINCT FROM code;
END $$;
CREATE FUNCTION pg_temp.t11changed(statement text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
 EXECUTE statement; GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;
CREATE FUNCTION pg_temp.t11save(mark text, val jsonb) RETURNS text LANGUAGE sql AS $$
 SELECT format('INSERT INTO public.user_seen_marks(mark_key,value) VALUES(%L,%L)', mark, val)
$$;

-- ── Fixtures ───────────────────────────────────────────────────────────────
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.t11id(n),'synthetic-'||n||'@seen11.invalid',now() FROM unnest(ARRAY[10,20,21,30]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.t11id(10),'coach','Otto Rehhagel'),(pg_temp.t11id(20),'player','Angelos Charisteas'),
 (pg_temp.t11id(21),'player','Theodoros Zagorakis'),(pg_temp.t11id(30),'parent','Traianos Dellas');
INSERT INTO public.player_details(user_id,date_of_birth) VALUES(pg_temp.t11id(20),'2000-01-01'),(pg_temp.t11id(21),'2000-01-01');

SET LOCAL ROLE authenticated;

-- ── 1. A person saves, reads, changes and clears their own marks ───────────
SELECT pg_temp.t11actor(20);
SELECT pg_temp.t11check(NOT pg_temp.t11refused(pg_temp.t11save('trak:player-alerts-seen:'||pg_temp.t11id(20)||':read','{"report-1@2026-11-29":true}'),'42501'),'1 a player saves the bell''s read marks');
SELECT pg_temp.t11check(NOT pg_temp.t11refused(pg_temp.t11save('trak:player-alerts-seen:'||pg_temp.t11id(20)||':dismissed','["ev-1@"]'),'42501'),'1 and its dismissed list');
SELECT pg_temp.t11check(NOT pg_temp.t11refused(pg_temp.t11save('trak:player-alerts-events:'||pg_temp.t11id(20),'{"ev-1":2}'),'42501'),'1 and the bell''s first-seen list');
SELECT pg_temp.t11check(NOT pg_temp.t11refused(pg_temp.t11save('trak:family-news-opened:'||pg_temp.t11id(20),'{"x:report:y":1796400000000}'),'42501'),'1 and what they opened');
SELECT pg_temp.t11check((SELECT count(*) FROM public.user_seen_marks)=4,'1 reads all four back');
SELECT pg_temp.t11check(pg_temp.t11refused(pg_temp.t11save('trak:player-alerts-events:'||pg_temp.t11id(20),'{}'),'23505'),'1 one row per mark');
SELECT pg_temp.t11check(pg_temp.t11changed('UPDATE public.user_seen_marks SET value=''{"ev-1":3}'' WHERE mark_key LIKE ''trak:player-alerts-events:%''')=1,'1 changes one');
SELECT pg_temp.t11check(pg_temp.t11changed('DELETE FROM public.user_seen_marks WHERE mark_key LIKE ''%:dismissed''')=1,'1 clears one');
SELECT pg_temp.t11actor(30);
SELECT pg_temp.t11check(NOT pg_temp.t11refused(pg_temp.t11save('trak:parent-alerts-seen:'||pg_temp.t11id(30)||':'||pg_temp.t11id(20)||':read','{}'),'42501'),'1 a parent saves a child''s bell marks under their own id');
SELECT pg_temp.t11actor(10);
SELECT pg_temp.t11check(NOT pg_temp.t11refused(pg_temp.t11save('trak:coach-alerts-seen:'||pg_temp.t11id(10)||':read','{}'),'42501'),'1 a coach saves theirs');

-- ── 2. Nobody else ─────────────────────────────────────────────────────────
SELECT pg_temp.t11actor(21);
SELECT pg_temp.t11check(NOT EXISTS(SELECT 1 FROM public.user_seen_marks),'2 another player reads none');
SELECT pg_temp.t11check(pg_temp.t11changed('UPDATE public.user_seen_marks SET value=''{}''')=0,'2 nor changes any');
SELECT pg_temp.t11check(pg_temp.t11changed('DELETE FROM public.user_seen_marks')=0,'2 nor clears any');
SELECT pg_temp.t11check(pg_temp.t11refused(format('INSERT INTO public.user_seen_marks(user_id,mark_key,value) VALUES(%L,%L,%L)',
  pg_temp.t11id(20),'trak:family-news-opened:'||pg_temp.t11id(20),'{}'),'42501'),'2 nor saves one for someone else');
SELECT pg_temp.t11check(pg_temp.t11refused(pg_temp.t11save('trak:family-news-opened:'||pg_temp.t11id(20),'{}'),'42501'),'2 nor a key with someone else''s id under their own row');
SELECT pg_temp.t11actor(30);
SELECT pg_temp.t11check((SELECT count(*) FROM public.user_seen_marks)=1,'2 the parent reads only their own');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT pg_temp.t11check(pg_temp.t11refused('SELECT 1 FROM public.user_seen_marks','42501'),'2 anon can''t read the table');
RESET ROLE;

-- ── 3. Bad values ──────────────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.t11actor(21);
SELECT pg_temp.t11check(pg_temp.t11refused(pg_temp.t11save('trak:sidebar-folded:'||pg_temp.t11id(21),'{}'),'23514'),'3 a key Trak doesn''t sync is refused');
SELECT pg_temp.t11check(pg_temp.t11refused(pg_temp.t11save('trak:family-news-opened:'||pg_temp.t11id(21),'5'),'23514'),'3 a bare value is refused');
SELECT pg_temp.t11check(pg_temp.t11refused(pg_temp.t11save('trak:family-news-opened:'||pg_temp.t11id(21),
  (SELECT jsonb_object_agg(md5(n::text)||md5((n+1)::text), n) FROM generate_series(1,4000) n)),'23514'),'3 more than 64 KB is refused');
RESET ROLE;

-- ── 4. Deleting the account removes the marks ──────────────────────────────
DELETE FROM auth.users WHERE id=pg_temp.t11id(20);
SELECT pg_temp.t11check(NOT EXISTS(SELECT 1 FROM public.user_seen_marks WHERE user_id=pg_temp.t11id(20)),'4 an account''s marks go with it');

-- ── Result ─────────────────────────────────────────────────────────────────
DO $$ DECLARE failures text; total integer;
BEGIN
 SELECT count(*) INTO total FROM pg_temp.t11_results;
 IF total <> 21 THEN RAISE EXCEPTION 'User seen marks: % checks ran; expected 21', total; END IF;
 SELECT string_agg(label, E'\n') INTO failures FROM pg_temp.t11_results WHERE NOT ok;
 IF failures IS NOT NULL THEN RAISE EXCEPTION 'User seen marks checks failed:%', E'\n' || failures; END IF;
 RAISE NOTICE 'User seen marks: % of % passed', total, total;
END $$;
ROLLBACK;
