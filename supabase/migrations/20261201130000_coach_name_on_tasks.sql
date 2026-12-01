-- TRAK-684 (fix 9 of the coach → player review, TRAK-681; Kostas 1 Dec): a player's tasks and announcements say which
-- coach sent them ("From Coach <name>"), as reviews and reports already do. A player with two coaches (U16 and U18)
-- could not tell who sent "Bring your shin pads".
--
-- my_tasks() and my_announcements() each gain one column, coach_name: the sending coach's profile name, trimmed, or
-- null when it is empty (the app then says "From Coach"). my_tasks() also gains sent_at, when the task was sent, so
-- the player's bell can list a new task in its place (fix 5, TRAK-685). Nothing else changes: the same rows, order,
-- checks and grants. A new column changes the return type, so each function is dropped and created again in this transaction.
-- Rollback: a follow-up migration that recreates both without coach_name.

DROP FUNCTION public.my_tasks(uuid);
CREATE FUNCTION public.my_tasks(p_child uuid DEFAULT NULL)
RETURNS TABLE (
  task_id uuid, title text, source_type text, source_id uuid, answer_kind text, due_at timestamptz,
  time_zone text, answered boolean, outdated boolean, coach_name text, sent_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT t.id, t.title, t.source_type, t.source_id, t.answer_kind, t.due_at,
    trak_private.academy_time_zone(t.organization_id),
    a.task_id IS NOT NULL,
    coalesce(a.source_version < t.source_version AND t.answer_kind IN ('got_it', 'seen'), false),
    (SELECT nullif(btrim(pr.full_name), '') FROM public.profiles pr WHERE pr.user_id = t.coach_user_id),
    t.created_at
  FROM trak_private.readable_tasks(p_child) r
  JOIN public.trak_tasks t ON t.id = r.task_id
  LEFT JOIN public.task_responses a ON a.task_id = r.task_id AND a.squad_player_id = r.squad_player_id
  ORDER BY t.due_at NULLS LAST, t.created_at, t.id;
$$;
REVOKE ALL ON FUNCTION public.my_tasks(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_tasks(uuid) TO authenticated;
COMMENT ON FUNCTION public.my_tasks(uuid) IS
  'TRAK-578: the caller''s open tasks that aren''t due yet, with answered and outdated. Players only, for themselves. No rows with the tasks switch off, consent missing or the player off the roster. TRAK-684: and the sending coach''s name and when it was sent.';

DROP FUNCTION public.my_announcements(uuid);
CREATE FUNCTION public.my_announcements(p_child uuid DEFAULT NULL)
RETURNS TABLE (id uuid, body text, link text, published_at timestamptz, time_zone text, coach_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.id, a.body, a.link, a.published_at, trak_private.academy_time_zone(a.organization_id),
    (SELECT nullif(btrim(pr.full_name), '') FROM public.profiles pr WHERE pr.user_id = a.coach_user_id)
  FROM public.announcements a
  WHERE a.withdrawn_at IS NULL
    AND (p_child IS NULL OR p_child = (SELECT auth.uid()))
    AND EXISTS (SELECT 1 FROM public.squad_players sp
      WHERE sp.linked_player_id = (SELECT auth.uid()) AND sp.status = 'active' AND sp.organization_id = a.organization_id
        AND sp.coach_user_id = a.coach_user_id AND btrim(sp.age_group) = a.squad
        AND NOT public.player_consent_required(sp.linked_player_id))
    AND EXISTS (SELECT 1 FROM public.academy_features f WHERE f.organization_id = a.organization_id AND f.feature = 'announcements')
  ORDER BY a.published_at DESC, a.id;
$$;
REVOKE ALL ON FUNCTION public.my_announcements(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_announcements(uuid) TO authenticated;
COMMENT ON FUNCTION public.my_announcements(uuid) IS
  'TRAK-602: the caller''s squads'' live announcements, newest first. Players only, for themselves; no rows off the roster, with consent missing or the switch off. TRAK-684: and the sending coach''s name.';
