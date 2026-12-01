-- Coach–player rename 1/6 (TRAK-667, index TRAK-659; Imad's decision of 1 Dec: main takes the names in Makis's
-- contract). Two changes to the tasks of TRAK-578 (P01) and TRAK-583 (P18):
--
-- 1. task_responses gets the contract's answer_kind: each answer stores the kind its task asked for. Until now the
--    kind lived only on the task. Existing answers are filled from their task, then the column is required, so a
--    missed row would stop this migration rather than go unnoticed.
-- 2. create_task refuses with 42501 every time, as the contract's write guard (rule 0.3) says. A wrong answer kind, a
--    missing or past day, and a blank or too long title raised 22023 or 23514; each is now 42501 and writes nothing.
--    Send a task shows the same "Couldn't send it" for any refusal, and its own fields can't send any of these.
--
-- Both functions keep their names, arguments and grants (CREATE OR REPLACE), so a phone on an older copy of the app
-- keeps working. Rollback: a follow-up migration that drops task_responses.answer_kind and restores respond_to_task
-- from 20261125190000 and create_task from 20261125220000.

ALTER TABLE public.task_responses ADD COLUMN answer_kind text;

UPDATE public.task_responses r SET answer_kind = t.answer_kind
FROM public.trak_tasks t WHERE t.id = r.task_id;

ALTER TABLE public.task_responses
  ALTER COLUMN answer_kind SET NOT NULL,
  ADD CONSTRAINT task_responses_answer_kind_check CHECK (answer_kind IN ('got_it', 'done', 'ready_for_review', 'seen'));

-- Answering again (after an update) records the task's current version, and the kind it asks for.
CREATE OR REPLACE FUNCTION public.respond_to_task(p_task_id uuid, p_child uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
 v_copy uuid := trak_private.my_task_copy(p_task_id, p_child);
BEGIN
 INSERT INTO public.task_responses (task_id, squad_player_id, responder_user_id, source_version, answer_kind)
 SELECT t.id, v_copy, (SELECT auth.uid()), t.source_version, t.answer_kind FROM public.trak_tasks t WHERE t.id = p_task_id
 ON CONFLICT (task_id, squad_player_id) DO UPDATE
  SET responder_user_id = EXCLUDED.responder_user_id, source_version = EXCLUDED.source_version,
      answer_kind = EXCLUDED.answer_kind, responded_at = now();
END $$;

CREATE OR REPLACE FUNCTION public.create_task(p_squad text, p_squad_player_id uuid, p_answer_kind text, p_title text, p_due_on date)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
 v_squad text := btrim(p_squad);
 v_title text := btrim(p_title);
 v_org uuid := public.my_coach_organization_id();
 v_id uuid;
BEGIN
 IF (SELECT auth.uid()) IS NULL OR NOT public.is_coach() OR v_org IS NULL OR NOT trak_private.coaches_squad(v_squad) THEN
  RAISE EXCEPTION 'This squad isn''t one of yours' USING ERRCODE = '42501';
 END IF;
 IF NOT public.feature_on('tasks') THEN
  RAISE EXCEPTION 'Tasks are switched off for your academy' USING ERRCODE = '42501';
 END IF;
 IF p_squad_player_id IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM public.squad_players sp
   WHERE sp.id = p_squad_player_id AND sp.coach_user_id = (SELECT auth.uid()) AND btrim(sp.age_group) = v_squad
     AND sp.organization_id = v_org AND sp.status = 'active'
     AND NOT trak_private.squad_player_consent_required(sp.id)) THEN
  RAISE EXCEPTION 'This player isn''t on that squad, or is waiting for consent' USING ERRCODE = '42501';
 END IF;
 IF p_answer_kind IS NULL OR p_answer_kind NOT IN ('got_it', 'done', 'ready_for_review') THEN
  RAISE EXCEPTION 'Ask for Got it, Done or Ready for review' USING ERRCODE = '42501';
 END IF;
 IF p_due_on IS NULL OR p_due_on < trak_private.academy_today(v_org) THEN
  RAISE EXCEPTION 'Select a day from today on' USING ERRCODE = '42501';
 END IF;
 IF v_title IS NULL OR char_length(v_title) NOT BETWEEN 1 AND 80 THEN
  RAISE EXCEPTION 'Say what to do in 1 to 80 characters' USING ERRCODE = '42501';
 END IF;
 INSERT INTO public.trak_tasks (organization_id, coach_user_id, squad, squad_player_id, source_type, answer_kind, title, due_at)
 VALUES (v_org, (SELECT auth.uid()), v_squad, p_squad_player_id, 'manual', p_answer_kind, v_title,
   (p_due_on + 1)::timestamp AT TIME ZONE trak_private.academy_time_zone(v_org))
 RETURNING id INTO v_id;
 RETURN v_id;
END $$;

COMMENT ON COLUMN public.task_responses.answer_kind IS
  'TRAK-667: the kind the task asked for, stored with each answer (Makis''s contract). Always the task''s answer_kind.';
COMMENT ON FUNCTION public.respond_to_task(uuid, uuid) IS
  'TRAK-578: the player answers their own copy of a task with the answer it asks for, stored with its answer_kind (TRAK-667). 42501 for anyone else, after the due time, with consent missing or the switch off.';
COMMENT ON FUNCTION public.create_task(text, uuid, text, text, date) IS
  'TRAK-578, P18: a coach sends a task by hand to their squad or one player on it, due by the end of p_due_on on the academy''s clock. Checks the coach, the squad, the tasks switch, the player and their consent, the answer kind, the day and the title; every refusal is 42501 (TRAK-667).';
