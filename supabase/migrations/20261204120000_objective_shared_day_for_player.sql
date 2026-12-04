-- TRAK-721 (for TRAK-701's objective pop-up): each objective the player reads carries shared_at, the day the coach
-- first shared it, so the pop-up can say "Set on". The column is Share's own stamp (TRAK-396), so the player still reads
-- only what was shared. Nothing else changes; the signature is the same, so the grants and comment stay.
CREATE OR REPLACE FUNCTION public.season_plan_for_player(p_child uuid DEFAULT NULL)
RETURNS TABLE (
  squad_player_id uuid, squad text, coach_name text, time_zone text,
  starts_on date, ends_on date, eval_every text, eval_day smallint, last_evaluation_on date,
  "position" text, also_plays text[], roles text[],
  season_objectives jsonb, objectives jsonb,
  is_new boolean, shared_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT sp.id, btrim(sp.age_group), coalesce(btrim(pr.full_name), ''), trak_private.academy_time_zone(sp.organization_id),
    pl.shared_starts_on, pl.shared_ends_on, pl.shared_eval_every, pl.shared_eval_day,
    (SELECT max(ev.due_on) FROM public.season_evaluations ev WHERE ev.plan_id = pl.id),
    sp.position,
    coalesce((SELECT array_agg(a.position ORDER BY a.added_at, a.position) FROM public.squad_player_also_plays a
      WHERE a.squad_player_id = sp.id), '{}'),
    coalesce((SELECT array_agg(r.role ORDER BY r.added_at, r.role) FROM public.squad_player_roles r
      WHERE r.squad_player_id = sp.id), '{}'),
    coalesce((SELECT jsonb_agg(jsonb_build_object('id', so.id, 'place', so.place, 'title', so.shared_title,
        'looks_like', so.shared_looks_like) ORDER BY so.place)
      FROM public.season_objectives so
      WHERE so.plan_id = pl.id AND so.status = 'open' AND so.shared_title IS NOT NULL), '[]'::jsonb),
    coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', po.id, 'slot', po.slot, 'title', po.title, 'status', po.status, 'shared_at', po.shared_at,
        'current', (SELECT p1.status FROM public.objective_progress p1 JOIN public.season_evaluations e1 ON e1.id = p1.evaluation_id
          WHERE p1.player_objective_id = po.id ORDER BY e1.due_on DESC LIMIT 1),
        'supports', (SELECT s1.id FROM public.season_objectives s1
          WHERE s1.id = po.season_objective_id AND s1.status = 'open' AND s1.shared_title IS NOT NULL),
        'history', coalesce((SELECT jsonb_agg(jsonb_build_object('due_on', e2.due_on, 'status', p2.status) ORDER BY e2.due_on)
          FROM public.objective_progress p2 JOIN public.season_evaluations e2 ON e2.id = p2.evaluation_id
          WHERE p2.player_objective_id = po.id), '[]'::jsonb))
      ORDER BY (po.status = 'met'), po.slot, po.created_at)
      FROM public.player_objectives po
      WHERE po.squad_player_id = sp.id AND po.shared_at IS NOT NULL AND po.status <> 'retired'), '[]'::jsonb),
    coalesce(stamp.changed_at > seen.seen_at, stamp.changed_at IS NOT NULL AND seen.seen_at IS NULL, false),
    pl.last_shared_at
  FROM trak_private.readable_season_plans(p_child) r
  JOIN public.squad_players sp ON sp.id = r.squad_player_id
  JOIN public.season_plans pl ON pl.id = r.plan_id
  LEFT JOIN public.profiles pr ON pr.user_id = pl.coach_user_id
  LEFT JOIN public.season_plan_player_shares stamp ON stamp.squad_player_id = sp.id
  LEFT JOIN public.season_plan_seen seen ON seen.squad_player_id = sp.id AND seen.viewer_user_id = (SELECT auth.uid())
  ORDER BY sp.created_at, sp.id;
$$;
