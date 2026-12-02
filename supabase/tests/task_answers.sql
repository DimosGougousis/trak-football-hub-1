-- @trak-suite mode=--task-answers in-all=true
-- TRAK-670: the coach sees who answered. task_answers(p_about) gives the coach who asked the names of the players who
-- answered a task, an announcement's Got it or a training plan's Got it, newest first, with no count and nobody who
-- hasn't answered; coach_tasks() lists the coach's tasks sent from "+". Another coach (same academy or another), a
-- player, a parent and a visitor read nothing. An undone answer, an outdated Got it, consent withdrawn, a player off
-- the roster and the switch off each leave the list. TRAK-688: a training plan's Got it stays when the plan changes.
-- Synthetic fixtures; the suite rolls back.
BEGIN;
SET LOCAL TIME ZONE 'UTC';
DO $$ BEGIN
 IF current_setting('trak.test_database', true) IS DISTINCT FROM 'disposable' THEN
  RAISE EXCEPTION 'Refusing task answer fixtures outside disposable harness';
 END IF;
END $$;
CREATE FUNCTION pg_temp.t670id(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
 SELECT ('96700000-0000-0000-0000-' || lpad(n::text,12,'0'))::uuid
$$;
CREATE TEMP TABLE t670_results(label text, ok boolean, detail text);
GRANT SELECT, INSERT ON t670_results TO authenticated, anon;
CREATE TEMP TABLE t670_kept(name text PRIMARY KEY, id uuid);
GRANT SELECT, INSERT ON t670_kept TO authenticated, anon;
CREATE FUNCTION pg_temp.t670actor(n integer) RETURNS void LANGUAGE sql AS $$
 SELECT set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',pg_temp.t670id(n))::text,true)::text
$$;
CREATE FUNCTION pg_temp.t670check(ok boolean, label text, detail text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$
 INSERT INTO pg_temp.t670_results VALUES(label, ok IS TRUE, detail)
$$;
-- True only when the statement fails with exactly this SQLSTATE: a failure for any other reason proves nothing.
CREATE FUNCTION pg_temp.t670refused(statement text, code text) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN st := SQLSTATE; END;
 RETURN st IS NOT DISTINCT FROM code;
END $$;
CREATE FUNCTION pg_temp.t670k(name text) RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT id FROM pg_temp.t670_kept WHERE t670_kept.name = $1
$$;
-- Who answered, as the caller reads it: "Name=answer" in the order returned, or "none".
CREATE FUNCTION pg_temp.t670who(about uuid) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT coalesce(string_agg(replace(a.player_name, 'Synthetic Player ', '') || '=' || a.answer_kind, ', ' ORDER BY a.ord), 'none')
 FROM public.task_answers(about) WITH ORDINALITY a(squad_player_id, player_name, answer_kind, answered_at, time_zone, ord)
$$;
-- The caller's Sent tasks, as titles in the order returned, or "none".
CREATE FUNCTION pg_temp.t670sent() RETURNS text LANGUAGE sql STABLE AS $$
 SELECT coalesce(string_agg(c.title, ', ' ORDER BY c.ord), 'none')
 FROM public.coach_tasks() WITH ORDINALITY c(task_id, squad, squad_player_id, player_name, answer_kind, title, due_at, sent_at, time_zone, ord)
$$;

-- ── Fixtures ────────────────────────────────────────────────────────────────
-- Academy A (100): Coach One (10) has U16: Ola (40, adult, 20), Kai (42, 14, parent 30), Leo (46, 14, parent 31) and
-- Ben (48, adult, 28); Ola is also on his U18 (41). Coach Two (11) is in A with no squad. Academy B (101): Coach Three
-- (12) has U16 with Max (44, adult, 24). Both academies have tasks and announcements on.
INSERT INTO auth.users(id,email,email_confirmed_at)
 SELECT pg_temp.t670id(n),'synthetic-'||n||'@answers670.invalid',now() FROM unnest(ARRAY[1,2,10,11,12,20,22,24,26,28,30,31]) n;
INSERT INTO public.profiles(user_id,role,full_name) VALUES
 (pg_temp.t670id(1),'club','Synthetic Admin A'),(pg_temp.t670id(2),'club','Synthetic Admin B'),
 (pg_temp.t670id(10),'coach','Synthetic Coach One'),(pg_temp.t670id(11),'coach','Synthetic Coach Two'),
 (pg_temp.t670id(12),'coach','Synthetic Coach Three'),
 (pg_temp.t670id(20),'player','Synthetic Player Ola'),(pg_temp.t670id(22),'player','Synthetic Player Kai'),
 (pg_temp.t670id(24),'player','Synthetic Player Max'),(pg_temp.t670id(26),'player','Synthetic Player Leo'),
 (pg_temp.t670id(28),'player','Synthetic Player Ben'),
 (pg_temp.t670id(30),'parent','Synthetic Parent Kai'),(pg_temp.t670id(31),'parent','Synthetic Parent Leo');
INSERT INTO public.organizations(id,admin_user_id,name,join_code) VALUES
 (pg_temp.t670id(100),pg_temp.t670id(1),'Answers Academy A','T670A1'),(pg_temp.t670id(101),pg_temp.t670id(2),'Answers Academy B','T670B1');
INSERT INTO public.coach_details(user_id,organization_id) VALUES
 (pg_temp.t670id(10),pg_temp.t670id(100)),(pg_temp.t670id(11),pg_temp.t670id(100)),(pg_temp.t670id(12),pg_temp.t670id(101));
INSERT INTO public.player_details(user_id,date_of_birth) VALUES
 (pg_temp.t670id(20), current_date - interval '20 years'),(pg_temp.t670id(22), current_date - interval '14 years'),
 (pg_temp.t670id(24), current_date - interval '20 years'),(pg_temp.t670id(26), current_date - interval '14 years'),
 (pg_temp.t670id(28), current_date - interval '20 years');
INSERT INTO public.player_parent_links(player_user_id,parent_user_id) VALUES
 (pg_temp.t670id(22),pg_temp.t670id(30)),(pg_temp.t670id(26),pg_temp.t670id(31));
INSERT INTO public.squad_players(id,coach_user_id,player_name,age_group,linked_player_id) VALUES
 (pg_temp.t670id(40),pg_temp.t670id(10),'Synthetic Player Ola','U16',pg_temp.t670id(20)),
 (pg_temp.t670id(41),pg_temp.t670id(10),'Synthetic Player Ola','U18',pg_temp.t670id(20)),
 (pg_temp.t670id(42),pg_temp.t670id(10),'Synthetic Player Kai','U16',pg_temp.t670id(22)),
 (pg_temp.t670id(46),pg_temp.t670id(10),'Synthetic Player Leo','U16',pg_temp.t670id(26)),
 (pg_temp.t670id(48),pg_temp.t670id(10),'Synthetic Player Ben','U16',pg_temp.t670id(28)),
 (pg_temp.t670id(44),pg_temp.t670id(12),'Synthetic Player Max','U16',pg_temp.t670id(24));
DELETE FROM public.academy_features WHERE feature IN ('tasks', 'announcements');
INSERT INTO public.academy_features(organization_id,feature)
 SELECT o, f FROM unnest(ARRAY[pg_temp.t670id(100),pg_temp.t670id(101)]) o CROSS JOIN unnest(ARRAY['tasks','announcements']) f;
SELECT pg_temp.t670check((SELECT count(*) FROM public.squad_players WHERE coach_user_id = pg_temp.t670id(10)
    AND organization_id = pg_temp.t670id(100) AND status = 'active') = 5,
  '0 CONTROL Coach One''s roster rows carry academy A and are active');
SET LOCAL ROLE authenticated;
SELECT pg_temp.t670actor(30);
SELECT public.record_parental_consent(pg_temp.t670id(22), 'parent', '{"coaching_records":true}'::jsonb, 'synthetic-v1', 'Synthetic disposable consent.');
SELECT pg_temp.t670actor(31);
SELECT public.record_parental_consent(pg_temp.t670id(26), 'parent', '{"coaching_records":true}'::jsonb, 'synthetic-v1', 'Synthetic disposable consent.');

-- ── 1. Coach One asks; the players answer ───────────────────────────────────
SELECT pg_temp.t670actor(10);
INSERT INTO pg_temp.t670_kept SELECT 'boots', public.create_task('U16', NULL, 'got_it', 'Bring your boots for the team photo', current_date + 2);
INSERT INTO pg_temp.t670_kept SELECT 'stretch', public.create_task('U16', NULL, 'done', 'Ten minutes of stretching', current_date + 3);
INSERT INTO pg_temp.t670_kept SELECT 'clip', public.create_task('U16', pg_temp.t670id(40), 'ready_for_review', 'Watch the clip of Saturday''s press', current_date + 4);
INSERT INTO pg_temp.t670_kept SELECT 'leo-own', public.create_task('U16', pg_temp.t670id(46), 'done', 'Twenty keep-ups', current_date + 4);
INSERT INTO pg_temp.t670_kept SELECT 'note', public.publish_announcement('U16', 'Thursday''s training moves to the main pitch.', NULL, current_date + 2);
SELECT pg_temp.t670actor(12);
INSERT INTO pg_temp.t670_kept SELECT 'b-task', public.create_task('U16', NULL, 'got_it', 'Academy B kit check', current_date + 2);
RESET ROLE;
-- A training (900) for Coach One's whole roster: its saved plan asks each squad for one Got it, as
-- trak_private.ask_players_to_read_plan writes it (the event itself isn't needed for the read).
INSERT INTO public.trak_tasks(organization_id, coach_user_id, squad, source_type, source_id, answer_kind, title, due_at)
 SELECT pg_temp.t670id(100), pg_temp.t670id(10), s, 'training_plan', pg_temp.t670id(900), 'got_it', 'Training plan: Training', now() + interval '2 days'
 FROM unnest(ARRAY['U16','U18']) s;
INSERT INTO pg_temp.t670_kept SELECT 'note-task', id FROM public.trak_tasks WHERE source_type = 'announcement' AND source_id = pg_temp.t670k('note');
INSERT INTO pg_temp.t670_kept SELECT 'plan-u16', id FROM public.trak_tasks WHERE source_type = 'training_plan' AND squad = 'U16';
INSERT INTO pg_temp.t670_kept SELECT 'plan-u18', id FROM public.trak_tasks WHERE source_type = 'training_plan' AND squad = 'U18';
SET LOCAL ROLE authenticated;
SELECT pg_temp.t670actor(20);
SELECT public.respond_to_task(pg_temp.t670k(n)) FROM unnest(ARRAY['boots','stretch','clip','note-task','plan-u16','plan-u18']) n;
SELECT pg_temp.t670actor(22);
SELECT public.respond_to_task(pg_temp.t670k(n)) FROM unnest(ARRAY['boots','plan-u16']) n;
SELECT pg_temp.t670actor(26);
SELECT public.respond_to_task(pg_temp.t670k(n)) FROM unnest(ARRAY['boots','leo-own']) n;
SELECT pg_temp.t670actor(28);
SELECT public.respond_to_task(pg_temp.t670k('boots'));
SELECT pg_temp.t670actor(24);
SELECT public.respond_to_task(pg_temp.t670k('b-task'));
RESET ROLE;
-- Known times, so newest first can be checked: on boots, Kai answered last and Ben first.
UPDATE public.task_responses r SET responded_at = now() - x.ago FROM (VALUES
  ('boots', 42, interval '1 hour'), ('boots', 46, interval '2 hours'), ('boots', 40, interval '3 hours'), ('boots', 48, interval '4 hours'),
  ('plan-u16', 40, interval '30 minutes'), ('plan-u16', 42, interval '5 hours'), ('plan-u18', 41, interval '20 minutes'))
  x(name, sp, ago)
 WHERE r.task_id = pg_temp.t670k(x.name) AND r.squad_player_id = pg_temp.t670id(x.sp);
-- And sent on known days, so Sent tasks' newest first can be checked.
UPDATE public.trak_tasks t SET created_at = now() - x.ago FROM (VALUES
  ('boots', interval '4 days'), ('stretch', interval '3 days'), ('clip', interval '2 days'), ('leo-own', interval '1 day')) x(name, ago)
 WHERE t.id = pg_temp.t670k(x.name);
SET LOCAL ROLE authenticated;

-- ── 2. The coach who asked reads who answered ────────────────────────────────
SELECT pg_temp.t670actor(10);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('boots')) = 'Kai=got_it, Leo=got_it, Ola=got_it, Ben=got_it',
  '2 a squad task: every player who answered, newest first', pg_temp.t670who(pg_temp.t670k('boots')));
SELECT pg_temp.t670check((SELECT bool_and(a.time_zone = 'Asia/Dubai' AND a.answered_at < now() AND a.squad_player_id IS NOT NULL)
    FROM public.task_answers(pg_temp.t670k('boots')) a),
  '2 each answer has its day (when) and the academy''s time zone, for showing it');
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('stretch')) = 'Ola=done',
  '2 only who answered: the three who didn''t answer Done aren''t listed', pg_temp.t670who(pg_temp.t670k('stretch')));
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('clip')) = 'Ola=ready_for_review',
  '2 a task for one player lists at most that player, with Ready for review', pg_temp.t670who(pg_temp.t670k('clip')));
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('note')) = 'Ola=got_it' AND pg_temp.t670who(pg_temp.t670k('note-task')) = 'Ola=got_it',
  '2 an announcement''s Got it: by the announcement, or by its task', pg_temp.t670who(pg_temp.t670k('note')));
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670id(900)) = 'Ola=got_it, Kai=got_it',
  '2 a training plan''s Got it, every squad together, a player on two squads once (latest answer)', pg_temp.t670who(pg_temp.t670id(900)));
SELECT pg_temp.t670check((SELECT a.squad_player_id FROM public.task_answers(pg_temp.t670id(900)) a WHERE a.player_name = 'Synthetic Player Ola') = pg_temp.t670id(41),
  '2 the player on two squads is shown with the roster row of their latest answer');
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670id(999)) = 'none',
  '2 anything else reads nothing');
SELECT pg_temp.t670check(pg_temp.t670sent() = 'Twenty keep-ups, Watch the clip of Saturday''s press, Ten minutes of stretching, Bring your boots for the team photo',
  '2 Sent tasks: the tasks sent from "+", newest first; no announcement or plan', pg_temp.t670sent());
SELECT pg_temp.t670check((SELECT c.player_name = 'Synthetic Player Ola' AND c.squad = 'U16' AND c.answer_kind = 'ready_for_review'
    AND c.squad_player_id = pg_temp.t670id(40) AND c.sent_at = now() - interval '2 days' AND c.time_zone = 'Asia/Dubai'
    AND c.due_at = (current_date + 5)::timestamp AT TIME ZONE 'Asia/Dubai'
    FROM public.coach_tasks() c WHERE c.task_id = pg_temp.t670k('clip')),
  '2 a task for one player names them, with its squad, answer, sent day and due time');
SELECT pg_temp.t670check((SELECT c.player_name IS NULL AND c.squad_player_id IS NULL FROM public.coach_tasks() c WHERE c.task_id = pg_temp.t670k('boots')),
  '2 a squad task names nobody');

-- ── 3. Nobody else reads anything ───────────────────────────────────────────
SELECT pg_temp.t670actor(11);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('boots')) = 'none' AND pg_temp.t670who(pg_temp.t670k('note')) = 'none'
    AND pg_temp.t670who(pg_temp.t670id(900)) = 'none' AND pg_temp.t670sent() = 'none',
  '3 another coach in the same academy reads nothing');
SELECT pg_temp.t670actor(12);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('boots')) = 'none' AND pg_temp.t670who(pg_temp.t670id(900)) = 'none',
  '3 a coach in another academy reads nothing of Coach One''s');
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('b-task')) = 'Max=got_it' AND pg_temp.t670sent() = 'Academy B kit check',
  '3 that coach reads their own: who answered, and only their own Sent tasks', pg_temp.t670sent());
SELECT pg_temp.t670actor(20);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('boots')) = 'none' AND pg_temp.t670who(pg_temp.t670k('clip')) = 'none'
    AND pg_temp.t670sent() = 'none',
  '3 a player reads nothing, not even about their own answers');
SELECT pg_temp.t670actor(30);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('boots')) = 'none' AND pg_temp.t670sent() = 'none',
  '3 a parent reads nothing');

-- ── 4. What leaves the list ─────────────────────────────────────────────────
SELECT pg_temp.t670actor(22);
SELECT public.undo_task_response(pg_temp.t670k('boots'));
SELECT pg_temp.t670actor(10);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('boots')) = 'Leo=got_it, Ola=got_it, Ben=got_it',
  '4 an answer the player undid leaves the list', pg_temp.t670who(pg_temp.t670k('boots')));
RESET ROLE;
-- The coach saves the plan again: each squad's plan task moves to the next version.
UPDATE public.trak_tasks SET source_version = source_version + 1 WHERE source_type = 'training_plan' AND source_id = pg_temp.t670id(900);
-- A Done made "older" the same way is kept, as on the player's side.
UPDATE public.trak_tasks SET source_version = 2 WHERE id = pg_temp.t670k('stretch');
SET LOCAL ROLE authenticated;
SELECT pg_temp.t670actor(10);
-- TRAK-688 (fix 10, Kostas 2 Dec): a plan's Got it stays when the plan changes.
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670id(900)) = 'Ola=got_it, Kai=got_it',
  '4 a newer save of the plan keeps each Got it on the list (TRAK-688)', pg_temp.t670who(pg_temp.t670id(900)));
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('stretch')) = 'Ola=done',
  '4 a Done stays after a change', pg_temp.t670who(pg_temp.t670k('stretch')));
-- Any other Got it made out of date still leaves (none can be today: only plans change).
RESET ROLE;
UPDATE public.trak_tasks SET source_version = 2 WHERE id = pg_temp.t670k('note-task');
SET LOCAL ROLE authenticated;
SELECT pg_temp.t670actor(10);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('note')) = 'none',
  '4 an announcement''s Got it made out of date leaves the list', pg_temp.t670who(pg_temp.t670k('note')));
SELECT pg_temp.t670actor(31);
SELECT public.withdraw_parental_consent(pg_temp.t670id(26));
SELECT pg_temp.t670actor(10);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('boots')) = 'Ola=got_it, Ben=got_it',
  '4 a player whose consent is withdrawn is left out', pg_temp.t670who(pg_temp.t670k('boots')));
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('leo-own')) = 'none'
    AND pg_temp.t670sent() = 'Watch the clip of Saturday''s press, Ten minutes of stretching, Bring your boots for the team photo',
  '4 and the task sent to them alone leaves Sent tasks', pg_temp.t670sent());
RESET ROLE;
UPDATE public.squad_players SET status = 'released' WHERE id = pg_temp.t670id(48);
-- Sent tasks keeps a task once it is past its day.
UPDATE public.trak_tasks SET due_at = now() - interval '1 day' WHERE id = pg_temp.t670k('stretch');
SET LOCAL ROLE authenticated;
SELECT pg_temp.t670actor(10);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('boots')) = 'Ola=got_it',
  '4 a player no longer on the roster is left out', pg_temp.t670who(pg_temp.t670k('boots')));
SELECT pg_temp.t670check(pg_temp.t670sent() LIKE '%Ten minutes of stretching%' AND pg_temp.t670who(pg_temp.t670k('stretch')) = 'Ola=done',
  '4 a task past its day stays in Sent tasks, with who answered');

-- ── 5. No count anywhere; the switch; who may call ──────────────────────────
SELECT pg_temp.t670check((SELECT proargnames FROM pg_proc WHERE oid = 'public.task_answers(uuid)'::regprocedure)
    = ARRAY['p_about','squad_player_id','player_name','answer_kind','answered_at','time_zone']
    AND (SELECT proargnames FROM pg_proc WHERE oid = 'public.coach_tasks()'::regprocedure)
    = ARRAY['task_id','squad','squad_player_id','player_name','answer_kind','title','due_at','sent_at','time_zone'],
  '5 neither read has a count or a list of who hasn''t answered: these are all their columns');
RESET ROLE;
DELETE FROM public.academy_features WHERE organization_id = pg_temp.t670id(100) AND feature = 'tasks';
SET LOCAL ROLE authenticated;
SELECT pg_temp.t670actor(10);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('boots')) = 'none' AND pg_temp.t670who(pg_temp.t670k('note')) = 'none'
    AND pg_temp.t670sent() = 'none',
  '5 with the tasks switch off, the coach reads nothing');
SELECT pg_temp.t670actor(12);
SELECT pg_temp.t670check(pg_temp.t670who(pg_temp.t670k('b-task')) = 'Max=got_it',
  '5 the other academy, switch still on, is untouched');
RESET ROLE;
SELECT pg_temp.t670check(has_function_privilege('authenticated', 'public.task_answers(uuid)', 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.coach_tasks()', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.task_answers(uuid)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.coach_tasks()', 'EXECUTE'),
  '5 signed-in users may call both reads; a visitor may call neither');
SELECT pg_temp.t670check(NOT has_table_privilege('authenticated', 'public.task_responses', 'SELECT')
    AND NOT has_table_privilege('authenticated', 'public.trak_tasks', 'SELECT'),
  '5 still no app role reads the answers or tasks tables directly');
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT pg_temp.t670check(pg_temp.t670refused(format('SELECT * FROM public.task_answers(%L)', pg_temp.t670k('b-task')), '42501')
    AND pg_temp.t670refused('SELECT * FROM public.coach_tasks()', '42501'),
  '5 a visitor who isn''t signed in can''t call them');
RESET ROLE;

DO $$
DECLARE failed text;
BEGIN
 SELECT string_agg(label || coalesce(' [' || detail || ']', ''), '; ') INTO failed FROM pg_temp.t670_results WHERE NOT ok;
 IF failed IS NOT NULL THEN RAISE EXCEPTION 'Task answer checks failed: %', failed; END IF;
 IF (SELECT count(*) FROM pg_temp.t670_results) < 31 THEN RAISE EXCEPTION 'Task answers: only % checks ran', (SELECT count(*) FROM pg_temp.t670_results); END IF;
END $$;
ROLLBACK;
