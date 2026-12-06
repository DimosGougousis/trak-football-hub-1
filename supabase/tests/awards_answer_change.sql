-- @trak-suite mode=--awards-answer-change in-all=true
-- TRAK-768: a guardian changes their Recognition awards answer after approving. Profile reads their active approval
-- and saves it again through record_parental_consent with only the answer changed. The old approval is closed and
-- kept, never edited, and the coach's awards check follows the new answer. Test people are named after footballers.
-- Synthetic fixtures; the suite rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing consent fixtures outside disposable harness';
 END IF;
END $$;
CREATE FUNCTION pg_temp.ac(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('97680000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE ac_results(label text, ok boolean);
GRANT SELECT, INSERT ON ac_results TO authenticated, anon, service_role;
CREATE FUNCTION pg_temp.ac_as(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.ac(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.ac_check(ok boolean, label text) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.ac_results VALUES(label, ok IS TRUE)
$$;
-- What Profile does: read the guardian's active approval, then record it again with another awards answer.
CREATE FUNCTION pg_temp.ac_answer(yes boolean) RETURNS uuid LANGUAGE sql AS $$
 SELECT public.record_parental_consent(c.player_user_id, c.relationship_declared,
   c.purposes || jsonb_build_object('recognition', yes), c.notice_version, c.consent_text)
 FROM public.parental_consents c
 WHERE c.parent_user_id = pg_temp.ac(30) AND c.player_user_id = pg_temp.ac(20) AND c.withdrawn_at IS NULL
$$;
CREATE FUNCTION pg_temp.ac_blocked() RETURNS boolean LANGUAGE sql AS $$
 SELECT pg_temp.ac(40) = ANY(public.coach_squad_players_awards_blocked(ARRAY[pg_temp.ac(40)]))
$$;

-- ── Fixtures ───────────────────────────────────────────────────────────────
-- Otto Rehhagel coaches Theodoros Zagorakis (15). His guardian, Traianos Dellas, approved on an older notice without
-- answering Recognition awards.
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.ac(n),'synthetic-'||n||'@awards768.invalid',now() FROM unnest(ARRAY[1,10,20,30]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.ac(1),'club','Giorgos Karagounis'),(pg_temp.ac(10),'coach','Otto Rehhagel'),
 (pg_temp.ac(20),'player','Theodoros Zagorakis'),(pg_temp.ac(30),'parent','Traianos Dellas');
INSERT INTO public.organizations(id,admin_user_id,name,join_code) VALUES (pg_temp.ac(100),pg_temp.ac(1),'Answer Academy','A768A1');
INSERT INTO public.coach_details(user_id,organization_id) VALUES (pg_temp.ac(10),pg_temp.ac(100));
INSERT INTO public.player_details(user_id,date_of_birth) VALUES (pg_temp.ac(20),current_date - interval '15 years');
INSERT INTO public.player_parent_links(player_user_id,parent_user_id) VALUES (pg_temp.ac(20),pg_temp.ac(30));
INSERT INTO public.squad_players(id,coach_user_id,player_name,age_group,linked_player_id) VALUES
 (pg_temp.ac(40),pg_temp.ac(10),'Theodoros Zagorakis','U16',pg_temp.ac(20));

SET LOCAL ROLE authenticated;
SELECT pg_temp.ac_as(30);
SELECT public.record_parental_consent(pg_temp.ac(20),'legal_guardian','{"coaching_records":true}'::jsonb,
  'synthetic-old-notice','The wording Traianos approved.');

-- ── 1. Profile can read what it needs to repeat the approval ──────────────
SELECT pg_temp.ac_check((SELECT count(*) FROM public.parental_consents
  WHERE parent_user_id = pg_temp.ac(30) AND withdrawn_at IS NULL AND relationship_declared = 'legal_guardian'
    AND purposes = '{"coaching_records":true}'::jsonb AND notice_version = 'synthetic-old-notice'
    AND consent_text = 'The wording Traianos approved.') = 1,
  '1 the guardian reads their active approval: relationship, choices, notice and wording');
SELECT pg_temp.ac_as(10);
SELECT pg_temp.ac_check(pg_temp.ac_blocked(), '1 with no answer saved, the coach can''t give him an award');

-- ── 2. A yes saves the same approval again ─────────────────────────────────
SELECT pg_temp.ac_as(30);
SELECT pg_temp.ac_answer(true);
SELECT pg_temp.ac_check((SELECT count(*) FROM public.parental_consents
  WHERE parent_user_id = pg_temp.ac(30) AND withdrawn_at IS NULL AND relationship_declared = 'legal_guardian'
    AND purposes = '{"coaching_records":true,"recognition":true}'::jsonb AND notice_version = 'synthetic-old-notice'
    AND consent_text = 'The wording Traianos approved.') = 1,
  '2 the new approval keeps the relationship, notice and wording, with a yes to awards');
SELECT pg_temp.ac_check((SELECT count(*) FROM public.parental_consents
  WHERE parent_user_id = pg_temp.ac(30) AND purposes = '{"coaching_records":true}'::jsonb
    AND withdrawn_at IS NOT NULL AND superseded_by IS NOT NULL) = 1,
  '2 the old approval is closed and superseded, its choices unchanged');
SELECT pg_temp.ac_as(10);
SELECT pg_temp.ac_check(NOT pg_temp.ac_blocked(), '2 the coach can now give him an award');

-- ── 3. A no closes it again ────────────────────────────────────────────────
SELECT pg_temp.ac_as(30);
SELECT pg_temp.ac_answer(false);
SELECT pg_temp.ac_check((SELECT count(*) FROM public.parental_consents
  WHERE parent_user_id = pg_temp.ac(30) AND withdrawn_at IS NULL) = 1, '3 one active approval at a time');
SELECT pg_temp.ac_check((SELECT count(*) FROM public.parental_consents WHERE parent_user_id = pg_temp.ac(30)) = 3,
  '3 every earlier approval is kept');
SELECT pg_temp.ac_as(10);
SELECT pg_temp.ac_check(pg_temp.ac_blocked(), '3 after a no, the coach can''t give him an award');
RESET ROLE;

DO $$ DECLARE failures text; total integer;
BEGIN
 SELECT count(*) INTO total FROM pg_temp.ac_results;
 IF total <> 8 THEN RAISE EXCEPTION 'Awards answer change: % checks ran; expected 8', total; END IF;
 SELECT string_agg(label, E'\n') INTO failures FROM pg_temp.ac_results WHERE NOT ok;
 IF failures IS NOT NULL THEN RAISE EXCEPTION 'Awards answer change checks failed:%', E'\n' || failures; END IF;
 RAISE NOTICE 'Awards answer change: % of % passed', total, total;
END $$;
ROLLBACK;
