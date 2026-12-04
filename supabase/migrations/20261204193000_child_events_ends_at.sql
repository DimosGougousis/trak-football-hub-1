-- TRAK-750 (Imad, 4 Dec): an event shows its end time. The coach already sets each event's length when creating it,
-- and the end is stored as coach_calendar_events.ends_at; families never received it. child_events() now returns it
-- too, last, so every existing column keeps its place. Body and rules unchanged from 20261021090000_saved_team_kits.

DROP FUNCTION public.child_events(uuid);
CREATE FUNCTION public.child_events(p_child uuid)
RETURNS TABLE (
 id uuid, event_type text, title text, event_date date, start_time time,
 starts_at timestamptz, meet_time time, venue text, kit text, opponent text,
 home_away text, status text, cancel_reason text, sequence integer,
 updated_at timestamptz, family_note text, kit_snapshot jsonb, ends_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT e.id, e.event_type, e.title, e.event_date, e.start_time, e.starts_at,
  e.meet_time, e.venue, e.kit, e.opponent, e.home_away, e.status,
  trak_private.family_safe_reason(e.cancel_reason,e.coach_user_id,e.organization_id),
  e.sequence,e.updated_at,
  trak_private.family_safe_reason(e.family_note,e.coach_user_id,e.organization_id),e.kit_snapshot,e.ends_at
 FROM public.coach_calendar_events e
 WHERE e.published
  AND (p_child=auth.uid() OR EXISTS (SELECT 1 FROM public.player_parent_links l
       WHERE l.player_user_id=p_child AND l.parent_user_id=auth.uid()))
  AND NOT public.player_consent_required(p_child)
  AND EXISTS (SELECT 1 FROM public.squad_players sp
       WHERE sp.linked_player_id=p_child AND sp.coach_user_id=e.coach_user_id
        AND sp.organization_id=e.organization_id AND sp.status <> 'coach_departed'
        AND (e.squad IS NULL OR sp.age_group=e.squad));
$$;
REVOKE ALL ON FUNCTION public.child_events(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.child_events(uuid) TO authenticated;
