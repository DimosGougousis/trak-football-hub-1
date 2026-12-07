-- TRAK-778 (Stats and Development 5/6, index TRAK-773): a player's Play It Right progress is kept on their account, so
-- the week's bars ("3 of 8 moments this week") follow them to any phone or laptop. Play It Right is the player's own
-- practice: no coach, parent or academy reads it (Kostas, 5 Dec).
--
-- One row per player and moment played: the moment's id from the app's content (c1, a12, o30…) and when it was first
-- played. Never which call was picked, and no score. Only its owner reads or saves a row; only a player saves one.
-- Played stays played, so there is no change and no clearing; deleting the account removes the rows.

CREATE TABLE public.play_it_right_played (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  moment_id text NOT NULL CHECK (moment_id ~ '^[a-z]{1,3}[0-9]{1,3}$'),
  played_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, moment_id)
);

ALTER TABLE public.play_it_right_played ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.play_it_right_played FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.play_it_right_played TO authenticated;

CREATE POLICY "Players read their own Play It Right" ON public.play_it_right_played
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Players save their own Play It Right" ON public.play_it_right_played
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = (SELECT auth.uid()) AND p.role = 'player')
  );
