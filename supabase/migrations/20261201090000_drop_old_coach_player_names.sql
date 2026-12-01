-- Coach–player rename 6/6 (TRAK-673, index TRAK-659). The last step of the renames: drop the two old names that
-- TRAK-668 and TRAK-672 kept working for phones and laptops still on an older copy of the app.
--
--   post_announcement   -> publish_announcement (TRAK-668, 20261201070000)
--   my_training_plans   -> child_training_plan  (TRAK-672, 20261201050000)
--
-- The issue proposed 7 days with no calls first; Kostas decided on 1 Dec to drop them the same day. The API logs then
-- showed no call to either since 1 Dec 03:16 UTC (post_announcement: none in the last 24 hours; my_training_plans:
-- last called just before #863 went live), while the new names were in use. The app on main calls neither.
--
-- Rollback: a follow-up migration that recreates post_announcement (as the one-line wrapper of publish_announcement
-- in 20261201070000) and my_training_plans() from 20261127120000_player_training_plans.sql, with their grants.

DROP FUNCTION public.post_announcement(text, text, text, date);
DROP FUNCTION public.my_training_plans();
