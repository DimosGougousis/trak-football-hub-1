-- @trak-suite mode=--awards-need-a-yes in-all=true
-- TRAK-767 (index TRAK-743, Tarek chose A on 6 Dec): an award needs the family's yes to Recognition awards. One check,
-- allowed or refused, for each Done-when line. Test people are named after footballers. Synthetic fixtures; the suite
-- rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing awards fixtures outside disposable harness';
 END IF;
END $$;
CREATE FUNCTION pg_temp.ay(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('97670000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE ay_results(label text, ok boolean);
GRANT SELECT, INSERT ON ay_results TO authenticated, anon, service_role;
CREATE FUNCTION pg_temp.ay_as(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.ay(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.ay_check(ok boolean, label text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.ay_results VALUES(label, ok IS TRUE)
$$;
CREATE FUNCTION pg_temp.ay_refused(statement text, code text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN st := SQLSTATE; END;
 RETURN st IS NOT DISTINCT FROM code;
END $$;
CREATE FUNCTION pg_temp.ay_give(sp integer) RETURNS text LANGUAGE sql AS $$
 SELECT format('INSERT INTO public.recognition_awards(coach_user_id,squad_player_id,award_type,awarded_for) VALUES(%L,%L,%L,%L)',
  pg_temp.ay(10),pg_temp.ay(sp),'player_of_week','Synthetic reason')
$$;
CREATE FUNCTION pg_temp.ay_consent(parent integer, child integer, purposes text) RETURNS void LANGUAGE sql AS $$
 SELECT pg_temp.ay_as(parent);
 SELECT public.record_parental_consent(pg_temp.ay(child),'parent',purposes::jsonb,'synthetic-v1','Synthetic disposable consent.');
$$;

-- ── Fixtures ───────────────────────────────────────────────────────────────
-- Yes Academy (100) has awards on; Otto Rehhagel coaches its U16s. Three 15-year-olds, each with a guardian's consent:
-- Theodoros Zagorakis (father Traianos Dellas says yes to awards), Angelos Charisteas (guardian Antonios Nikopolidis
-- says no) and Giourkas Seitaridis (guardian Vasilios Tsiartas consented without the choice). Kostas Katsouranis is 20.
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.ay(n),'synthetic-'||n||'@awards767.invalid',now() FROM unnest(ARRAY[1,10,20,21,22,23,30,31,32]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.ay(1),'club','Giorgos Karagounis'),(pg_temp.ay(10),'coach','Otto Rehhagel'),
 (pg_temp.ay(20),'player','Theodoros Zagorakis'),(pg_temp.ay(21),'player','Angelos Charisteas'),
 (pg_temp.ay(22),'player','Giourkas Seitaridis'),(pg_temp.ay(23),'player','Kostas Katsouranis'),
 (pg_temp.ay(30),'parent','Traianos Dellas'),(pg_temp.ay(31),'parent','Antonios Nikopolidis'),
 (pg_temp.ay(32),'parent','Vasilios Tsiartas');
INSERT INTO public.organizations(id,admin_user_id,name,join_code) VALUES (pg_temp.ay(100),pg_temp.ay(1),'Yes Academy','A767Y1');
INSERT INTO public.academy_features(organization_id,feature) VALUES (pg_temp.ay(100),'awards') ON CONFLICT DO NOTHING;
INSERT INTO public.coach_details(user_id,organization_id) VALUES (pg_temp.ay(10),pg_temp.ay(100));
INSERT INTO public.player_details(user_id,date_of_birth) VALUES
 (pg_temp.ay(20),current_date - interval '15 years'),(pg_temp.ay(21),current_date - interval '15 years'),
 (pg_temp.ay(22),current_date - interval '15 years'),(pg_temp.ay(23),current_date - interval '20 years');
INSERT INTO public.player_parent_links(player_user_id,parent_user_id) VALUES
 (pg_temp.ay(20),pg_temp.ay(30)),(pg_temp.ay(21),pg_temp.ay(31)),(pg_temp.ay(22),pg_temp.ay(32));
INSERT INTO public.squad_players(id,coach_user_id,player_name,age_group,linked_player_id) VALUES
 (pg_temp.ay(40),pg_temp.ay(10),'Theodoros Zagorakis','U16',pg_temp.ay(20)),
 (pg_temp.ay(41),pg_temp.ay(10),'Angelos Charisteas','U16',pg_temp.ay(21)),
 (pg_temp.ay(42),pg_temp.ay(10),'Giourkas Seitaridis','U16',pg_temp.ay(22)),
 (pg_temp.ay(43),pg_temp.ay(10),'Kostas Katsouranis','U16',pg_temp.ay(23));

-- Consent through each guardian's own RPC, the way the consent screen records it.
SET LOCAL ROLE authenticated;
SELECT pg_temp.ay_consent(30,20,'{"coaching_records":true,"recognition":true}');
SELECT pg_temp.ay_consent(31,21,'{"coaching_records":true,"recognition":false}');
SELECT pg_temp.ay_consent(32,22,'{"coaching_records":true}');

-- ── 1. A coach gives an award only with a yes ──────────────────────────────
SELECT pg_temp.ay_as(10);
INSERT INTO public.recognition_awards(id,coach_user_id,squad_player_id,award_type,awarded_for)
 VALUES(pg_temp.ay(60),pg_temp.ay(10),pg_temp.ay(40),'player_of_week','Synthetic reason');
SELECT pg_temp.ay_check(EXISTS(SELECT 1 FROM public.recognition_awards WHERE id=pg_temp.ay(60)),
  '1 a coach gives an award to a child whose family said yes');
SELECT pg_temp.ay_check(pg_temp.ay_refused(pg_temp.ay_give(41),'42501'),'1 not to a child whose family said no');
SELECT pg_temp.ay_check(pg_temp.ay_refused(pg_temp.ay_give(42),'42501'),'1 nor to one whose consent has no answer');
SELECT pg_temp.ay_check(pg_temp.ay_refused(pg_temp.ay_give(43),NULL),'1 an adult player needs no family yes');

-- ── 2. The award screens offer only those players ──────────────────────────
SELECT pg_temp.ay_check(
  (SELECT array_agg(id ORDER BY id) FROM unnest(public.coach_squad_players_awards_blocked(
     ARRAY[pg_temp.ay(40),pg_temp.ay(41),pg_temp.ay(42),pg_temp.ay(43),pg_temp.ay(99)])) id)
  = ARRAY[pg_temp.ay(41),pg_temp.ay(42),pg_temp.ay(99)],
  '2 the coach''s check blocks the no, the no answer and a player not on their roster');
SELECT pg_temp.ay_as(30);
SELECT pg_temp.ay_check(pg_temp.ay_refused(format('SELECT public.coach_squad_players_awards_blocked(ARRAY[%L]::uuid[])',pg_temp.ay(40)),'42501'),
  '2 a parent can''t ask it');

-- ── 3. The family sees awards only after a yes ─────────────────────────────
SELECT pg_temp.ay_check((SELECT count(*) FROM public.recognition_awards)=1,'3 with a yes, the parent sees the award');
SELECT pg_temp.ay_as(20);
SELECT pg_temp.ay_check((SELECT count(*) FROM public.recognition_awards)=1,'3 and so does the player');
-- The father changes his answer to no.
SELECT pg_temp.ay_consent(30,20,'{"coaching_records":true,"recognition":false}');
SELECT pg_temp.ay_check((SELECT count(*) FROM public.recognition_awards)=0,'3 after a no, the parent sees none');
SELECT pg_temp.ay_as(20);
SELECT pg_temp.ay_check((SELECT count(*) FROM public.recognition_awards)=0,'3 nor does the player');

-- ── 4. After a no, the coach can't change the award ────────────────────────
SELECT pg_temp.ay_as(10);
UPDATE public.recognition_awards SET awarded_for='After a no' WHERE id=pg_temp.ay(60);
SELECT pg_temp.ay_check((SELECT count(*) FROM public.recognition_awards WHERE id=pg_temp.ay(60))=1,'4 the coach still sees the award');
SELECT pg_temp.ay_check(pg_temp.ay_refused(pg_temp.ay_give(40),'42501'),'4 nor give a new one');
RESET ROLE;
SELECT pg_temp.ay_check((SELECT awarded_for FROM public.recognition_awards WHERE id=pg_temp.ay(60))='Synthetic reason',
  '4 the coach''s edit after a no changed nothing');

-- ── 5. A yes again shows it again; nothing was deleted ─────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.ay_consent(30,20,'{"coaching_records":true,"recognition":true}');
SELECT pg_temp.ay_check((SELECT count(*) FROM public.recognition_awards)=1,'5 a yes again shows the parent the award');
RESET ROLE;

DO $$ DECLARE failures text; total integer;
BEGIN
 SELECT count(*) INTO total FROM pg_temp.ay_results;
 IF total <> 14 THEN RAISE EXCEPTION 'Awards need a yes: % checks ran; expected 14', total; END IF;
 SELECT string_agg(label, E'\n') INTO failures FROM pg_temp.ay_results WHERE NOT ok;
 IF failures IS NOT NULL THEN RAISE EXCEPTION 'Awards need a yes checks failed:%', E'\n' || failures; END IF;
 RAISE NOTICE 'Awards need a yes: % of % passed', total, total;
END $$;
ROLLBACK;
