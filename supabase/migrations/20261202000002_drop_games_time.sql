-- games_time (الوقت المحدد للالعاب, in hours) was Form 1's first way of giving
-- the games time. It was replaced by `schedule` (now sub events with time
-- slots) in 20261112000000 and kept only for older events. Nothing writes or
-- reads it any more, so drop it.
alter table public.events drop column if exists games_time;
