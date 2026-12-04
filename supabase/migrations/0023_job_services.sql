-- fenvix: block D amendment 1 (D1b), the learned services flag. Safe to run more than once. Run it AFTER 0001 to 0022.
-- Additive; the GitHub App's role already has select/update on gh_repositories.
--
--   * gh_repositories.job_services: set when the engine's guard saw a job talk to a service it did not declare
--     ("not proven: undeclared service"). Every machine of the repository then gets it (FENVIX_TEST_STEPS_B64,
--     job_services) and the bash wrapper declares the job's services to the engine (FENVIX_JOB_SERVICES=1). It costs
--     speed (the clock and the cache off for the job), never a verdict, and unlike the parallel switch it is not
--     turned off by this cause. Off by default.
alter table public.gh_repositories add column if not exists job_services boolean not null default false;
