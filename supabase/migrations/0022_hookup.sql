-- fenvix: block D, the hookup (the engine starts on a connected repository's Vitest / node:test step). Safe to run more
-- than once. Run it AFTER 0001 to 0021. Additive; the GitHub App's role already has select/insert/update on both tables.
--
--   * gh_repositories.test_steps: the connected job's test step as onboarding recorded it (workflow file, job, the
--     step's run: text byte for byte, the engine's runner and args or why it runs as written, working directory, path
--     move / side-by-side). Every machine of the repository gets it as FENVIX_TEST_STEPS_B64; the machine's bash
--     wrapper starts the engine only on an exact match.
--   * gh_repositories.parallel_switch_on: the move path (the customer's gate) runs the engine only when it is on. Off by
--     default; the onboarding check of block G turns it on; a gating run whose engine verdict was incomplete turns it off.
--   * gh_run_summaries: a machine whose test step ran as written sends "engine not used: <reason>" instead of a summary
--     (engine_not_used); then summary is null. One of the two is always there.
alter table public.gh_repositories add column if not exists test_steps jsonb;
alter table public.gh_repositories add column if not exists parallel_switch_on boolean not null default false;

alter table public.gh_run_summaries alter column summary drop not null;
alter table public.gh_run_summaries add column if not exists engine_not_used text;
alter table public.gh_run_summaries drop constraint if exists gh_run_summaries_engine_not_used_check;
alter table public.gh_run_summaries add constraint gh_run_summaries_engine_not_used_check check (
  (summary is not null or engine_not_used is not null)
  and (engine_not_used is null or (char_length(engine_not_used) <= 300 and engine_not_used like 'engine not used: %'))
);
