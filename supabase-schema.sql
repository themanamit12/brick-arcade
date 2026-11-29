-- Sets up per-user cross-device best scores + global leaderboard for Brick Arcade.

create table if not exists public.arcade_scores (
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id text not null check (
    game_id in (
      'tetrix_best',
      'snake_best',
      'breaker_best',
      'racing_best',
      'shooter_best',
      'tank_best'
    )
  ),
  player_name text not null default 'Player' check (char_length(player_name) between 1 and 32),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  best_score integer not null default 0 check (best_score >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id)
);

alter table public.arcade_scores
  add column if not exists avatar_url text;

create index if not exists idx_arcade_scores_game_score
  on public.arcade_scores (game_id, best_score desc);

alter table public.arcade_scores enable row level security;

grant select on public.arcade_scores to anon;
grant select, insert, update, delete on public.arcade_scores to authenticated;

drop policy if exists "Anyone can read arcade scores" on public.arcade_scores;
create policy "Anyone can read arcade scores"
  on public.arcade_scores
  for select
  using (true);

drop policy if exists "Users can insert own arcade scores" on public.arcade_scores;
create policy "Users can insert own arcade scores"
  on public.arcade_scores
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own arcade scores" on public.arcade_scores;
create policy "Users can update own arcade scores"
  on public.arcade_scores
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own arcade scores" on public.arcade_scores;
create policy "Users can delete own arcade scores"
  on public.arcade_scores
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create or replace view public.arcade_total_leaderboard
with (security_invoker = true) as
select
  user_id,
  max(player_name) as player_name,
  max(avatar_url) as avatar_url,
  sum(best_score)::bigint as total_score,
  max(updated_at) as updated_at
from public.arcade_scores
group by user_id
order by total_score desc
limit 25;

grant select on public.arcade_total_leaderboard to anon, authenticated;
