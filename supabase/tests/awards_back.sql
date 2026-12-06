-- @trak-suite mode=--awards-back in-all=true
-- TRAK-744 (Awards 1/5, index TRAK-743): coaches give awards again, behind the per-academy 'awards' switch, and Player
-- of the match names its match. One check, allowed or refused, for each Done-when line. Reads don't change.
-- Test people are named after footballers. Synthetic fixtures; the suite rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing awards fixtures outside disposable harness';
 END IF;
END $$;
CREATE FUNCTION pg_temp.aw(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('97440000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE aw_results(label text, ok boolean);
GRANT SELECT, INSERT ON aw_results TO authenticated, anon, service_role;
CREATE FUNCTION pg_temp.aw_as(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.aw(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.aw_check(ok boolean, label text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.aw_results VALUES(label, ok IS TRUE)
$$;
CREATE FUNCTION pg_temp.aw_refused(statement text, code text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN st := SQLSTATE; END;
 RETURN st IS NOT DISTINCT FROM code;
END $$;
-- An award as SQL text, so a refusal can be tried with aw_refused.
CREATE FUNCTION pg_temp.aw_give(coach integer, sp integer, kind text, event integer DEFAULT NULL) RETURNS text LANGUAGE sql AS $$
 SELECT format('INSERT INTO public.recognition_awards(coach_user_id,squad_player_id,award_type,awarded_for,event_id) VALUES(%L,%L,%L,%L,%L)',
  pg_temp.aw(coach),pg_temp.aw(sp),kind,'Synthetic reason',CASE WHEN event IS NOT NULL THEN pg_temp.aw(event) END)
$$;

-- ── Fixtures ───────────────────────────────────────────────────────────────
-- On Academy (100) gets awards, Off Academy (101) doesn't. At On, Otto Rehhagel coaches the U16s and Fernando Santos
-- another squad; Ange Postecoglou coaches at Off. Otto's players are minors: Theodoros Zagorakis (father Traianos
-- Dellas consents) and Angelos Charisteas (guardian Antonios Nikopolidis consents, later withdraws). Giourkas
-- Seitaridis (Santos) and Kostas Katsouranis (Postecoglou) are adults.
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.aw(n),'synthetic-'||n||'@awards744.invalid',now() FROM unnest(ARRAY[1,2,10,11,12,20,21,22,23,30,31]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.aw(1),'club','Giorgos Karagounis'),(pg_temp.aw(2),'club','Angelos Basinas'),
 (pg_temp.aw(10),'coach','Otto Rehhagel'),(pg_temp.aw(11),'coach','Fernando Santos'),(pg_temp.aw(12),'coach','Ange Postecoglou'),
 (pg_temp.aw(20),'player','Theodoros Zagorakis'),(pg_temp.aw(21),'player','Angelos Charisteas'),
 (pg_temp.aw(22),'player','Giourkas Seitaridis'),(pg_temp.aw(23),'player','Kostas Katsouranis'),
 (pg_temp.aw(30),'parent','Traianos Dellas'),(pg_temp.aw(31),'parent','Antonios Nikopolidis');
INSERT INTO public.organizations(id,admin_user_id,name,join_code) VALUES
 (pg_temp.aw(100),pg_temp.aw(1),'Awards On Academy','A744N1'),
 (pg_temp.aw(101),pg_temp.aw(2),'Awards Off Academy','A744F1');
SELECT pg_temp.aw_check((SELECT count(*) FROM public.academy_features WHERE feature='awards'
  AND organization_id IN (pg_temp.aw(100),pg_temp.aw(101)))=2,'0 a new academy starts with awards (TRAK-743 AW6)');
-- Both switched off here, so section 1 switches one on and the other stays off.
DELETE FROM public.academy_features WHERE feature='awards' AND organization_id IN (pg_temp.aw(100),pg_temp.aw(101));
INSERT INTO public.coach_details(user_id,organization_id) VALUES
 (pg_temp.aw(10),pg_temp.aw(100)),(pg_temp.aw(11),pg_temp.aw(100)),(pg_temp.aw(12),pg_temp.aw(101));
INSERT INTO public.player_details(user_id,date_of_birth) VALUES
 (pg_temp.aw(20),current_date - interval '15 years'),(pg_temp.aw(21),current_date - interval '15 years'),
 (pg_temp.aw(22),current_date - interval '20 years'),(pg_temp.aw(23),current_date - interval '20 years');
INSERT INTO public.player_parent_links(player_user_id,parent_user_id) VALUES
 (pg_temp.aw(20),pg_temp.aw(30)),(pg_temp.aw(21),pg_temp.aw(31));
INSERT INTO public.squad_players(id,coach_user_id,player_name,age_group,linked_player_id) VALUES
 (pg_temp.aw(40),pg_temp.aw(10),'Theodoros Zagorakis','U16',pg_temp.aw(20)),
 (pg_temp.aw(41),pg_temp.aw(10),'Angelos Charisteas','U16',pg_temp.aw(21)),
 (pg_temp.aw(42),pg_temp.aw(11),'Giourkas Seitaridis','U16',pg_temp.aw(22)),
 (pg_temp.aw(43),pg_temp.aw(12),'Kostas Katsouranis','U16',pg_temp.aw(23)),
 (pg_temp.aw(44),pg_temp.aw(10),'Sotirios Kyrgiakos','U14',NULL); -- so Otto has a U14 squad for event 52
-- Otto's U16 match (50), U16 training (51), U14 match (52) and cancelled U16 match (53); Santos's U16 match (54).
INSERT INTO public.coach_calendar_events(id,coach_user_id,organization_id,title,event_type,starts_at,event_date,start_time,published,squad)
SELECT pg_temp.aw(n),pg_temp.aw(coach),pg_temp.aw(100),title,kind,(current_date - days) + time '17:30',current_date - days,time '17:30',true,squad
FROM (VALUES (50,10,'vs Synthetic Rovers','match',2,'U16'),(51,10,'Training','training',3,'U16'),
             (52,10,'vs Synthetic Juniors','match',4,'U14'),(53,10,'vs Synthetic Wanderers','match',9,'U16'),
             (54,11,'vs Synthetic Albion','match',2,'U16')) v(n,coach,title,kind,days,squad);
UPDATE public.coach_calendar_events SET status='cancelled', cancel_reason='Pitch closed' WHERE id=pg_temp.aw(53);

-- Consent through each guardian's own RPC, the way the app records it, with a yes to awards (TRAK-767).
SET LOCAL ROLE authenticated;
SELECT pg_temp.aw_as(30);
SELECT public.record_parental_consent(pg_temp.aw(20),'parent','{"coaching_records":true,"recognition":true}'::jsonb,'synthetic-v1','Synthetic disposable consent.');
SELECT pg_temp.aw_as(31);
SELECT public.record_parental_consent(pg_temp.aw(21),'parent','{"coaching_records":true,"recognition":true}'::jsonb,'synthetic-v1','Synthetic disposable consent.');
RESET ROLE;

-- ── 1. The switch ──────────────────────────────────────────────────────────
INSERT INTO public.academy_features(organization_id,feature) VALUES(pg_temp.aw(100),'awards');
SELECT pg_temp.aw_check(EXISTS(SELECT 1 FROM public.academy_features WHERE organization_id=pg_temp.aw(100) AND feature='awards'),
  '1 the operator switches awards on with one row');
SELECT pg_temp.aw_check(pg_temp.aw_refused(format('INSERT INTO public.academy_features(organization_id,feature) VALUES(%L,%L)',
  pg_temp.aw(101),'award'),'23514'),'1 a misspelt name is still refused');
SET LOCAL ROLE authenticated;
SELECT pg_temp.aw_as(12);
SELECT pg_temp.aw_check(pg_temp.aw_refused(format('INSERT INTO public.academy_features(organization_id,feature) VALUES(%L,%L)',
  pg_temp.aw(101),'awards'),'42501'),'1 a coach can''t switch awards on');

-- ── 2. A coach gives an award ──────────────────────────────────────────────
SELECT pg_temp.aw_as(10);
INSERT INTO public.recognition_awards(id,coach_user_id,squad_player_id,award_type,awarded_for)
 VALUES(pg_temp.aw(60),pg_temp.aw(10),pg_temp.aw(40),'player_of_week','Synthetic reason');
SELECT pg_temp.aw_check(EXISTS(SELECT 1 FROM public.recognition_awards WHERE id=pg_temp.aw(60) AND organization_id=pg_temp.aw(100)),
  '2 a coach gives an award to a player in their own squad, in their academy');

-- ── 3. A coach changes their own award ─────────────────────────────────────
UPDATE public.recognition_awards SET awarded_for='Fixed typo' WHERE id=pg_temp.aw(60);
SELECT pg_temp.aw_check((SELECT awarded_for FROM public.recognition_awards WHERE id=pg_temp.aw(60))='Fixed typo',
  '3 a coach fixes a typo in their own award');

-- ── 4. Nobody deletes an award ─────────────────────────────────────────────
SELECT pg_temp.aw_check(pg_temp.aw_refused(format('DELETE FROM public.recognition_awards WHERE id=%L',pg_temp.aw(60)),'42501'),
  '4 a coach can''t delete their own award');

-- ── 5. Player of the match names its match ─────────────────────────────────
INSERT INTO public.recognition_awards(id,coach_user_id,squad_player_id,award_type,awarded_for,event_id)
 VALUES(pg_temp.aw(61),pg_temp.aw(10),pg_temp.aw(40),'player_of_match','Synthetic reason',pg_temp.aw(50));
SELECT pg_temp.aw_check((SELECT event_id FROM public.recognition_awards WHERE id=pg_temp.aw(61))=pg_temp.aw(50),
  '5 Player of the match names a match of the player''s squad');
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(10,40,'player_of_match'),'23514'),'5 Player of the match with no match is refused');
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(10,40,'player_of_match',51),'23514'),'5 so is a training');
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(10,40,'player_of_match',52),'23514'),'5 and another squad''s match');
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(10,40,'player_of_match',53),'23514'),'5 and a cancelled match');
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(10,40,'player_of_match',54),'23514'),'5 and another coach''s match');
SELECT pg_temp.aw_check(pg_temp.aw_refused(format('UPDATE public.recognition_awards SET event_id=%L WHERE id=%L',pg_temp.aw(51),pg_temp.aw(61)),'23514'),
  '5 an award''s match can''t be changed to a training');

-- ── 6. Everyone else is still refused ──────────────────────────────────────
SELECT pg_temp.aw_as(11);
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(11,40,'player_of_week'),'42501'),'6 another squad''s coach can''t give one');
UPDATE public.recognition_awards SET note='Not mine' WHERE id=pg_temp.aw(60);
SELECT pg_temp.aw_as(20);
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(10,40,'player_of_week'),'42501'),'6 a player can''t');
SELECT pg_temp.aw_as(30);
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(10,40,'player_of_week'),'42501'),'6 nor a parent');
SELECT pg_temp.aw_as(12);
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(12,43,'player_of_week'),'42501'),'6 nor a coach whose academy has awards off');
SELECT pg_temp.aw_as(10);
INSERT INTO public.recognition_awards(id,coach_user_id,squad_player_id,award_type,awarded_for)
 VALUES(pg_temp.aw(62),pg_temp.aw(10),pg_temp.aw(41),'most_improved','Synthetic reason');
SELECT pg_temp.aw_check(pg_temp.aw_refused(format('UPDATE public.recognition_awards SET squad_player_id=%L WHERE id=%L',pg_temp.aw(41),pg_temp.aw(60)),'42501'),
  '6 an award can''t be moved to another child');
SELECT pg_temp.aw_as(31);
SELECT public.withdraw_parental_consent(pg_temp.aw(21));
SELECT pg_temp.aw_as(10);
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(10,41,'top_scorer'),'42501'),'6 no new award once the guardian withdraws');
UPDATE public.recognition_awards SET awarded_for='After withdrawal' WHERE id=pg_temp.aw(62);
RESET ROLE;
SELECT pg_temp.aw_check((SELECT awarded_for FROM public.recognition_awards WHERE id=pg_temp.aw(62))='Synthetic reason',
  '6 nor an edit to one');
SELECT pg_temp.aw_check((SELECT note FROM public.recognition_awards WHERE id=pg_temp.aw(60)) IS NULL,
  '6 another squad''s coach can''t edit one');
DELETE FROM public.academy_features WHERE organization_id=pg_temp.aw(100) AND feature='awards';
SET LOCAL ROLE authenticated;
SELECT pg_temp.aw_as(10);
SELECT pg_temp.aw_check(pg_temp.aw_refused(pg_temp.aw_give(10,40,'player_of_month'),'42501'),'6 with the switch off, no new award');
UPDATE public.recognition_awards SET awarded_for='Switch off' WHERE id=pg_temp.aw(60);
RESET ROLE;
SELECT pg_temp.aw_check((SELECT awarded_for FROM public.recognition_awards WHERE id=pg_temp.aw(60))='Fixed typo',
  '6 nor an edit');

-- ── 7. Reading is unchanged ────────────────────────────────────────────────
SET LOCAL ROLE authenticated;
SELECT pg_temp.aw_as(20);
SELECT pg_temp.aw_check((SELECT count(*) FROM public.recognition_awards)=2,'7 the player reads their own awards');
SELECT pg_temp.aw_as(30);
SELECT pg_temp.aw_check((SELECT count(*) FROM public.recognition_awards)=2,'7 so does their parent, with consent');
SELECT pg_temp.aw_as(31);
SELECT pg_temp.aw_check((SELECT count(*) FROM public.recognition_awards)=0,'7 a guardian who withdrew reads none');
SELECT pg_temp.aw_as(10);
SELECT pg_temp.aw_check((SELECT count(*) FROM public.recognition_awards)=3,'7 the coach reads the awards they gave');
SELECT pg_temp.aw_as(11);
SELECT pg_temp.aw_check((SELECT count(*) FROM public.recognition_awards)=0,'7 another coach reads none of them');
SELECT pg_temp.aw_as(1);
SELECT pg_temp.aw_check((SELECT count(*) FROM public.recognition_awards)=3,'7 the club admin reads the academy''s awards');
RESET ROLE;
SELECT pg_temp.aw_check((SELECT count(*) FROM public.recognition_awards WHERE id IN (pg_temp.aw(60),pg_temp.aw(61),pg_temp.aw(62)))=3,
  '4 every award is still there');

-- ── 8. Deleting a match never fails on its award ───────────────────────────
-- An account's deletion deletes its events; Player of the match stays, without its match (ON DELETE SET NULL).
SELECT pg_temp.aw_check(pg_temp.aw_refused(format('DELETE FROM public.coach_calendar_events WHERE id=%L',pg_temp.aw(50)),NULL),
  '8 a match with a Player of the match can still be deleted');
SELECT pg_temp.aw_check((SELECT event_id IS NULL FROM public.recognition_awards WHERE id=pg_temp.aw(61)),
  '8 its award stays, without its match');

DO $$ DECLARE failures text; total integer;
BEGIN
 SELECT count(*) INTO total FROM pg_temp.aw_results;
 IF total <> 33 THEN RAISE EXCEPTION 'Awards: % checks ran; expected 33', total; END IF;
 SELECT string_agg(label, E'\n') INTO failures FROM pg_temp.aw_results WHERE NOT ok;
 IF failures IS NOT NULL THEN RAISE EXCEPTION 'Awards checks failed:%', E'\n' || failures; END IF;
 RAISE NOTICE 'Awards: % of % passed', total, total;
END $$;
ROLLBACK;
