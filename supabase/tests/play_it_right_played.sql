-- @trak-suite mode=--play-it-right-played in-all=true
-- TRAK-778: a player's Play It Right progress is on their account and private. A player saves and reads their own
-- moments played; a moment is saved once; another player, a coach and a parent read none and can't save one for them; a
-- coach or parent can't save their own; nobody changes or clears a row; anon can't read the table; a moment id that
-- isn't one is refused; deleting the account removes the rows. Test people are named after footballers. Synthetic
-- fixtures; the suite rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing play-it-right-played fixtures outside disposable harness';
 END IF;
END $$;
CREATE FUNCTION pg_temp.pirid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('97780000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE pir_results(label text, ok boolean);
GRANT SELECT, INSERT ON pir_results TO authenticated, anon, service_role;
CREATE FUNCTION pg_temp.piractor(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.pirid(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.pircheck(ok boolean, label text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.pir_results VALUES(label, ok IS TRUE)
$$;
CREATE FUNCTION pg_temp.pirrefused(statement text, code text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN st := SQLSTATE; END;
 RETURN st IS NOT DISTINCT FROM code;
END $$;
CREATE FUNCTION pg_temp.pirchanged(statement text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
 EXECUTE statement; GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;
CREATE FUNCTION pg_temp.pirsave(moment text) RETURNS text LANGUAGE sql AS $$
 SELECT format('INSERT INTO public.play_it_right_played(moment_id) VALUES(%L)', moment)
$$;

-- ── Fixtures ───────────────────────────────────────────────────────────────
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.pirid(n),'synthetic-'||n||'@pir778.invalid',now() FROM unnest(ARRAY[10,20,21,30]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.pirid(10),'coach','Fernando Santos'),(pg_temp.pirid(20),'player','Giorgos Karagounis'),
 (pg_temp.pirid(21),'player','Kostas Katsouranis'),(pg_temp.pirid(30),'parent','Antonios Nikopolidis');
INSERT INTO public.player_details(user_id,date_of_birth) VALUES(pg_temp.pirid(20),'2010-01-01'),(pg_temp.pirid(21),'2010-01-01');

SET LOCAL ROLE authenticated;

-- ── 1. A player saves and reads their own moments ──────────────────────────
SELECT pg_temp.piractor(20);
SELECT pg_temp.pircheck(NOT pg_temp.pirrefused(pg_temp.pirsave('c1'),'42501'),'1 a player saves a moment played');
SELECT pg_temp.pircheck(NOT pg_temp.pirrefused(pg_temp.pirsave('o30'),'42501'),'1 and another');
SELECT pg_temp.pircheck((SELECT array_agg(moment_id ORDER BY moment_id) FROM public.play_it_right_played)=ARRAY['c1','o30'],'1 reads both back');
SELECT pg_temp.pircheck(pg_temp.pirrefused(pg_temp.pirsave('c1'),'23505'),'1 a moment is saved once');
SELECT pg_temp.pircheck(pg_temp.pirchanged('INSERT INTO public.play_it_right_played(moment_id) VALUES(''c1'') ON CONFLICT DO NOTHING')=0,'1 saving it again quietly does nothing');
SELECT pg_temp.pircheck(pg_temp.pirrefused('UPDATE public.play_it_right_played SET played_at=now()','42501'),'1 nobody changes a row');
SELECT pg_temp.pircheck(pg_temp.pirrefused('DELETE FROM public.play_it_right_played','42501'),'1 nor clears one');

-- ── 2. Nobody else ─────────────────────────────────────────────────────────
SELECT pg_temp.piractor(21);
SELECT pg_temp.pircheck(NOT EXISTS(SELECT 1 FROM public.play_it_right_played),'2 another player reads none');
SELECT pg_temp.pircheck(pg_temp.pirrefused(format('INSERT INTO public.play_it_right_played(user_id,moment_id) VALUES(%L,%L)',
  pg_temp.pirid(20),'a1'),'42501'),'2 nor saves one for them');
SELECT pg_temp.piractor(10);
SELECT pg_temp.pircheck(NOT EXISTS(SELECT 1 FROM public.play_it_right_played),'2 a coach reads none');
SELECT pg_temp.pircheck(pg_temp.pirrefused(pg_temp.pirsave('c2'),'42501'),'2 nor saves their own');
SELECT pg_temp.piractor(30);
SELECT pg_temp.pircheck(NOT EXISTS(SELECT 1 FROM public.play_it_right_played),'2 a parent reads none');
SELECT pg_temp.pircheck(pg_temp.pirrefused(pg_temp.pirsave('c2'),'42501'),'2 nor saves their own');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT pg_temp.pircheck(pg_temp.pirrefused('SELECT 1 FROM public.play_it_right_played','42501'),'2 anon can''t read the table');
RESET ROLE;

-- ── 3. A moment id that isn't one ──────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.piractor(21);
SELECT pg_temp.pircheck(pg_temp.pirrefused(pg_temp.pirsave('Kai picked the essay'),'23514'),'3 words are refused');
SELECT pg_temp.pircheck(pg_temp.pirrefused(pg_temp.pirsave('c1000'),'23514'),'3 an id too long is refused');
RESET ROLE;

-- ── 4. Deleting the account removes the rows ───────────────────────────────
DELETE FROM auth.users WHERE id=pg_temp.pirid(20);
SELECT pg_temp.pircheck(NOT EXISTS(SELECT 1 FROM public.play_it_right_played WHERE user_id=pg_temp.pirid(20)),'4 an account''s moments go with it');

-- ── Result ─────────────────────────────────────────────────────────────────
DO $$ DECLARE failures text; total integer;
BEGIN
 SELECT count(*) INTO total FROM pg_temp.pir_results;
 IF total <> 17 THEN RAISE EXCEPTION 'Play It Right played: % checks ran; expected 17', total; END IF;
 SELECT string_agg(label, E'\n') INTO failures FROM pg_temp.pir_results WHERE NOT ok;
 IF failures IS NOT NULL THEN RAISE EXCEPTION 'Play It Right played checks failed:%', E'\n' || failures; END IF;
 RAISE NOTICE 'Play It Right played: % of % passed', total, total;
END $$;
ROLLBACK;
