-- TRAK-681 fix 11 (Kostas's 29 Nov coach → player review): what a person has already seen in Trak is saved on their
-- account, not only in one browser. Until now the bell's read and dismissed marks, the bell's first-seen list ("New" or
-- "Changed") and the opened marks behind "New" on reports, evaluations, plans and reviews lived in localStorage, so a new
-- phone, another browser or cleared data showed everything as New again.
--
-- One row per person and mark. The browser keeps working from its own copy; on sign-in it merges this table into it, and
-- each change is saved back. Only its owner reads or writes a row, and a mark's key must carry the owner's own id, as
-- the browser's keys already do. It holds ids, times and change numbers (event, report, child), never names or words.

CREATE TABLE public.user_seen_marks (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  mark_key text NOT NULL CHECK (mark_key ~ '^trak:(player-alerts-seen|parent-alerts-seen|coach-alerts-seen|player-alerts-events|parent-alerts-events|family-news-opened):[0-9a-f-]{36}(:[0-9a-f-]{36})?(:read|:dismissed)?$'),
  value jsonb NOT NULL CHECK (jsonb_typeof(value) IN ('object', 'array') AND pg_column_size(value) <= 65536),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, mark_key)
);
CREATE TRIGGER user_seen_marks_updated_at BEFORE UPDATE ON public.user_seen_marks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_seen_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_seen_marks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_seen_marks TO authenticated;

CREATE POLICY "People read their own seen marks" ON public.user_seen_marks
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY "People save their own seen marks" ON public.user_seen_marks
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND strpos(mark_key, (SELECT auth.uid())::text) > 0);
CREATE POLICY "People change their own seen marks" ON public.user_seen_marks
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND strpos(mark_key, (SELECT auth.uid())::text) > 0);
CREATE POLICY "People clear their own seen marks" ON public.user_seen_marks
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));
