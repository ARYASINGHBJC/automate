-- Applywise's per-user workspace payload. Run this in Supabase SQL Editor.
create table if not exists public.workspace_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.workspace_state enable row level security;

drop policy if exists "Users can read their workspace" on public.workspace_state;
create policy "Users can read their workspace"
  on public.workspace_state for select
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their workspace" on public.workspace_state;
create policy "Users can create their workspace"
  on public.workspace_state for insert
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their workspace" on public.workspace_state;
create policy "Users can update their workspace"
  on public.workspace_state for update
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
