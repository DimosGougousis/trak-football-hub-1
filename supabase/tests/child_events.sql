-- @trak-suite mode=--child-events-review in-all=true
-- TRAK-131 (J8.8): child_events(p_child) is one child's published events, for
-- that child or a linked guardian, under THAT child's consent. RLS alone
-- answers "can this parent read the event" across all their children, so a
-- withdrawn child in the same squad as a consented sibling would still show the
-- squad's events. The function also never returns the coach's notes (bands-only
-- for parents). Synthetic fixtures; the whole suite rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing child-events fixtures outside disposable harness';
 END IF;
END $$;
CREATE FUNCTION pg_temp.ceid(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('98300000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE ce_results(label text, ok boolean, detail text);
GRANT INSERT ON ce_results TO authenticated, anon;
CREATE FUNCTION pg_temp.ceactor(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.ceid(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.cecheck(ok boolean,label text,detail text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.ce_results VALUES(label,ok IS TRUE,detail)
$$;
-- The child's events the caller gets, by the last three digits of the id.
SET LOCAL check_function_bodies = off;
CREATE FUNCTION pg_temp.ceseen(child integer) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
 SELECT coalesce(string_agg(right(id::text,3), ',' ORDER BY id),'none') INTO r
 FROM public.child_events(pg_temp.ceid(child));
 RETURN r;
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE || ': ' || SQLERRM;
END $$;
GRANT EXECUTE ON FUNCTION pg_temp.ceseen(integer) TO authenticated;

-- Academy X (100): coach A (10), coach B (11). Academy Y (101): coach Y (12).
-- Parent P (30): child S1 (20, A's squad, consented), child S2 (21, A's squad,
-- NOT consented), child C (22, B's squad, consented). Parent Q (31): no link.
-- Adult D (23, A's squad, row coach_departed).
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.ceid(n),'synthetic-'||n||'@childevents.invalid',now()
 FROM unnest(ARRAY[1,2,10,11,12,20,21,22,23,30,31]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.ceid(1),'club','Admin X'),(pg_temp.ceid(2),'club','Admin Y'),
 (pg_temp.ceid(10),'coach','Coach A'),(pg_temp.ceid(11),'coach','Coach B'),(pg_temp.ceid(12),'coach','Coach Y'),
 (pg_temp.ceid(20),'player','Sibling One'),(pg_temp.ceid(21),'player','Sibling Two'),
 (pg_temp.ceid(22),'player','Child C'),(pg_temp.ceid(23),'player','Adult D'),
 (pg_temp.ceid(30),'parent','Parent P'),(pg_temp.ceid(31),'parent','Parent Q');
INSERT INTO public.organizations(id,admin_user_id,name,join_code) VALUES
 (pg_temp.ceid(100),pg_temp.ceid(1),'Child Events X','CE8X01'),(pg_temp.ceid(101),pg_temp.ceid(2),'Child Events Y','CE8Y01');
INSERT INTO public.coach_details(user_id,organization_id) VALUES
 (pg_temp.ceid(10),pg_temp.ceid(100)),(pg_temp.ceid(11),pg_temp.ceid(100)),(pg_temp.ceid(12),pg_temp.ceid(101));
INSERT INTO public.player_details(user_id,date_of_birth) VALUES
 (pg_temp.ceid(20),current_date - interval '10 years'),(pg_temp.ceid(21),current_date - interval '12 years'),
 (pg_temp.ceid(22),current_date - interval '10 years'),(pg_temp.ceid(23),current_date - interval '20 years');
INSERT INTO public.player_parent_links(player_user_id,parent_user_id) VALUES
 (pg_temp.ceid(20),pg_temp.ceid(30)),(pg_temp.ceid(21),pg_temp.ceid(30)),(pg_temp.ceid(22),pg_temp.ceid(30));
INSERT INTO public.squad_players(id,coach_user_id,player_name,linked_player_id) VALUES
 (pg_temp.ceid(40),pg_temp.ceid(10),'Sibling One',pg_temp.ceid(20)),
 (pg_temp.ceid(41),pg_temp.ceid(10),'Sibling Two',pg_temp.ceid(21)),
 (pg_temp.ceid(42),pg_temp.ceid(11),'Child C',pg_temp.ceid(22)),
 (pg_temp.ceid(43),pg_temp.ceid(10),'Adult D',pg_temp.ceid(23)),
 -- TRAK-164 parity fixture: an unlinked roster name on coach B's squad.
 (pg_temp.ceid(44),pg_temp.ceid(11),'Ali Al Mansouri',NULL);
UPDATE public.squad_players SET status='coach_departed' WHERE id=pg_temp.ceid(43);
-- 600 A published, 601 A draft, 602 B published, 603 Y published.
INSERT INTO public.coach_calendar_events(id,coach_user_id,title,starts_at,start_time,published,notes) VALUES
 (pg_temp.ceid(600),pg_temp.ceid(10),'A training','2054-11-02 16:00+00','20:00',true,'SECRET coach note'),
 (pg_temp.ceid(601),pg_temp.ceid(10),'A draft','2054-11-03 16:00+00','20:00',false,NULL),
 (pg_temp.ceid(602),pg_temp.ceid(11),'B training','2054-11-02 16:00+00','20:00',true,NULL),
 (pg_temp.ceid(603),pg_temp.ceid(12),'Y training','2054-11-02 16:00+00','20:00',true,NULL);

SET LOCAL ROLE authenticated;
SELECT pg_temp.ceactor(30);
SELECT public.record_parental_consent(pg_temp.ceid(20),'parent','{"coaching_records":true}'::jsonb,'synthetic-v1','Synthetic disposable consent.');
SELECT public.record_parental_consent(pg_temp.ceid(22),'parent','{"coaching_records":true}'::jsonb,'synthetic-v1','Synthetic disposable consent.');

-- ── 1. A parent sees each child's events, under that child's consent ──────
SELECT pg_temp.cecheck(pg_temp.ceseen(20)='600','1 the parent sees the consented child''s published squad event, not the draft',pg_temp.ceseen(20));
SELECT pg_temp.cecheck(pg_temp.ceseen(21)='none','1 the parent sees nothing for the unconsented sibling in the same squad',pg_temp.ceseen(21));
SELECT pg_temp.cecheck(pg_temp.ceseen(22)='602','1 the parent sees the third child''s own squad only',pg_temp.ceseen(22));
-- ── 2. The child, and nobody else ──────────────────────────────────────────
SELECT pg_temp.ceactor(20);
SELECT pg_temp.cecheck(pg_temp.ceseen(20)='600','2 the child sees their own events',pg_temp.ceseen(20));
SELECT pg_temp.cecheck(pg_temp.ceseen(22)='none','2 a child cannot read another child''s events',pg_temp.ceseen(22));
SELECT pg_temp.ceactor(31);
SELECT pg_temp.cecheck(pg_temp.ceseen(20)='none','2 a parent with no link reads nothing',pg_temp.ceseen(20));
SELECT pg_temp.ceactor(10);
SELECT pg_temp.cecheck(pg_temp.ceseen(20)='none','2 the coach is not family here (they read their own events directly)',pg_temp.ceseen(20));
SELECT pg_temp.ceactor(23);
SELECT pg_temp.cecheck(pg_temp.ceseen(23)='none','2 a squad row the coach has left shows nothing',pg_temp.ceseen(23));
-- Coach B moves to academy Y; child C's squad row stays in X, so an event B
-- makes in Y is not read through it.
RESET ROLE;
UPDATE public.coach_details SET organization_id=pg_temp.ceid(101) WHERE user_id=pg_temp.ceid(11);
INSERT INTO public.coach_calendar_events(id,coach_user_id,title,starts_at,start_time,published)
 VALUES(pg_temp.ceid(604),pg_temp.ceid(11),'B training in Y','2054-11-09 16:00+00','20:00',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.ceactor(30);
SELECT pg_temp.cecheck(pg_temp.ceseen(22)='602','2 a coach''s event in another academy is not read through the old squad row',pg_temp.ceseen(22));
-- ── 3. Withdrawal hides on the next call; the coach's notes never leave ────
SELECT pg_temp.ceactor(30);
SELECT pg_temp.cecheck(public.withdraw_parental_consent(pg_temp.ceid(20)) >= 1,'3 the parent withdraws for sibling one');
SELECT pg_temp.cecheck(pg_temp.ceseen(20)='none','3 after withdrawal, that child''s events are gone',pg_temp.ceseen(20));
SELECT pg_temp.cecheck(pg_temp.ceseen(22)='602','3 the other child''s events stay',pg_temp.ceseen(22));
-- TRAK-134 (J8.11): the parent bell counts an event as new when it changed after
-- the bell was last opened, so the function says when each event last changed.
SELECT pg_temp.cecheck((SELECT updated_at IS NOT NULL FROM public.child_events(pg_temp.ceid(22)) WHERE id = pg_temp.ceid(602)),
  '4 it returns when each event last changed (updated_at), for the parent bell');
RESET ROLE;
-- TRAK-750: the end the coach set (start plus the length) reaches families, so an event says "20:00–21:30".
UPDATE public.coach_calendar_events SET ends_at='2054-11-02 17:30+00' WHERE id=pg_temp.ceid(602);
SET LOCAL ROLE authenticated;
SELECT pg_temp.ceactor(30);
SELECT pg_temp.cecheck((SELECT ends_at = '2054-11-02 17:30+00'::timestamptz FROM public.child_events(pg_temp.ceid(22)) WHERE id = pg_temp.ceid(602)),
  '4 it returns the event''s end (ends_at)');
RESET ROLE;
-- TRAK-164 (J8.11): a cancel reason reaches families only when it names no
-- child on that coach's squad and holds no link, the rule email, feed and
-- WhatsApp already apply. Coach B's squad row is "Child C".
CREATE FUNCTION pg_temp.ce_reason_for(reason text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
 RESET ROLE;
 UPDATE public.coach_calendar_events SET status='cancelled', cancel_reason=reason WHERE id=pg_temp.ceid(602);
 SET LOCAL ROLE authenticated;
 PERFORM pg_temp.ceactor(30);
 SELECT e.cancel_reason INTO r FROM public.child_events(pg_temp.ceid(22)) e WHERE e.id=pg_temp.ceid(602);
 RESET ROLE;
 RETURN coalesce(r,'(none)');
END $$;
SELECT pg_temp.cecheck(pg_temp.ce_reason_for('Pitch closed')='Pitch closed','5 a reason naming no child reaches the family as typed',pg_temp.ce_reason_for('Pitch closed'));
SELECT pg_temp.cecheck(pg_temp.ce_reason_for('Child C is away, so we cancel')='(none)','5 a reason naming a squad child is left out',pg_temp.ce_reason_for('Child C is away, so we cancel'));
SELECT pg_temp.cecheck(pg_temp.ce_reason_for('New pitch: maps.app.goo.gl/abc')='(none)','5 a reason holding a bare link is left out',pg_temp.ce_reason_for('New pitch: maps.app.goo.gl/abc'));
SELECT pg_temp.cecheck(pg_temp.ce_reason_for('See https://example.com/x')='(none)','5 a reason holding a full link is left out',pg_temp.ce_reason_for('See https://example.com/x'));
-- Pinned the other way (Tarek's #285 parity cases): the rule must not over-hide.
SELECT pg_temp.cecheck(pg_temp.ce_reason_for('Ali is away')='(none)','5 a squad first name on its own is left out',pg_temp.ce_reason_for('Ali is away'));
SELECT pg_temp.cecheck(pg_temp.ce_reason_for('Alison is coaching')='Alison is coaching','5 a longer word containing a name is kept (whole words only)',pg_temp.ce_reason_for('Alison is coaching'));
SELECT pg_temp.cecheck(pg_temp.ce_reason_for('Al Ain trip cancelled')='Al Ain trip cancelled','5 a name particle (Al) is not a name',pg_temp.ce_reason_for('Al Ain trip cancelled'));
SELECT pg_temp.cecheck(pg_temp.ce_reason_for('Sibling squad training clash')='Sibling squad training clash','5 a name from another coach''s squad is kept',pg_temp.ce_reason_for('Sibling squad training clash'));
-- TRAK-161 (J8.8): a short note families can read ("Bring extra water"), under
-- Kit. Its own column, family_note: the coach's notes column stays coach-only.
-- The same rule as the cancel reason: a note naming a squad child or holding a
-- link reaches no family.
CREATE FUNCTION pg_temp.ce_note_for(note text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
 RESET ROLE;
 UPDATE public.coach_calendar_events SET family_note=note WHERE id=pg_temp.ceid(602);
 SET LOCAL ROLE authenticated;
 PERFORM pg_temp.ceactor(30);
 SELECT e.family_note INTO r FROM public.child_events(pg_temp.ceid(22)) e WHERE e.id=pg_temp.ceid(602);
 RESET ROLE;
 RETURN coalesce(r,'(none)');
EXCEPTION WHEN OTHERS THEN RESET ROLE; RETURN SQLSTATE || ': ' || SQLERRM;
END $$;
SELECT pg_temp.cecheck(pg_temp.ce_note_for('Bring extra water, it''s a hot day')='Bring extra water, it''s a hot day','6 a family note reaches the family as typed',pg_temp.ce_note_for('Bring extra water, it''s a hot day'));
SELECT pg_temp.cecheck(pg_temp.ce_note_for('Child C brings the bibs')='(none)','6 a family note naming a squad child is left out',pg_temp.ce_note_for('Child C brings the bibs'));
SELECT pg_temp.cecheck(pg_temp.ce_note_for('Directions: maps.app.goo.gl/abc')='(none)','6 a family note holding a link is left out',pg_temp.ce_note_for('Directions: maps.app.goo.gl/abc'));
SELECT pg_temp.cecheck(pg_temp.ce_note_for('   ')='(none)','6 a blank family note is no note',pg_temp.ce_note_for('   '));
-- Short: one line on a phone. The form stops at 200; so does the database.
SELECT pg_temp.cecheck(pg_temp.ce_note_for(repeat('x',200))=repeat('x',200),'6 a 200-character note saves');
SELECT pg_temp.cecheck(pg_temp.ce_note_for(repeat('x',201)) LIKE '23514:%','6 a longer one is refused',left(pg_temp.ce_note_for(repeat('x',201)),60));
-- The coach writes it like any other field of their own event (with events on for their academy).
INSERT INTO public.academy_features(organization_id,feature) VALUES (pg_temp.ceid(100),'events') ON CONFLICT DO NOTHING;
SET LOCAL ROLE authenticated;
SELECT pg_temp.ceactor(10);
UPDATE public.coach_calendar_events SET family_note='Shin guards on' WHERE id=pg_temp.ceid(600);
RESET ROLE;
SELECT pg_temp.cecheck((SELECT family_note FROM public.coach_calendar_events WHERE id=pg_temp.ceid(600))='Shin guards on','6 the coach saves a family note on their own event');
-- The coach-only notes column still reaches no family, even on an event with a family note.
UPDATE public.coach_calendar_events SET notes='SECRET coach note', family_note='Bring water' WHERE id=pg_temp.ceid(602);
SET LOCAL ROLE authenticated;
SELECT pg_temp.ceactor(30);
SELECT pg_temp.cecheck((SELECT count(*) FROM public.child_events(pg_temp.ceid(22)) e WHERE e.id=pg_temp.ceid(602) AND e.family_note='Bring water' AND e::text NOT LIKE '%SECRET%')=1,
  '6 the family reads the family note and never the coach''s own notes');
RESET ROLE;
SELECT pg_temp.cecheck(NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.proname='child_events' AND p.pronamespace='public'::regnamespace
  AND (pg_get_function_result(p.oid) ILIKE '%notes%' OR pg_get_function_result(p.oid) ILIKE '%SETOF%')),
  '3 the function returns named columns, never the coach''s notes');
SELECT pg_temp.cecheck(NOT has_function_privilege('anon','public.child_events(uuid)','EXECUTE'),'3 anonymous cannot call it');

DO $$ DECLARE failures text; n integer; BEGIN
 SELECT string_agg(label||coalesce(': '||detail,''),E'\n') INTO failures FROM pg_temp.ce_results WHERE ok IS DISTINCT FROM true;
 SELECT count(*) INTO n FROM pg_temp.ce_results;
 IF n <> 32 THEN RAISE EXCEPTION 'Child events: % checks ran; expected exactly 32', n; END IF;
 IF failures IS NOT NULL THEN RAISE EXCEPTION USING MESSAGE='Child events failed',DETAIL=failures; END IF;
 RAISE NOTICE 'Child events: % checks passed',n;
END $$;
ROLLBACK;
