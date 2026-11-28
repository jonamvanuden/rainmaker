-- Rainmaker operational data. Content lives in FireDontHire; this is only about agent runs.

create table if not exists runs (
  id            serial primary key,
  agent         text        not null default 'rainmaker',
  trigger       text        not null,               -- schedule | manual | cli
  status        text        not null,               -- running | drafted | empty | failed | dry-run
  dry_run       boolean     not null default false,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  idea_id       text,
  idea_title    text,
  post_id       text,
  post_title    text,
  edit_url      text,
  words         integer,
  model         text,
  input_tokens  integer,
  output_tokens integer,
  cost_usd      numeric(10, 4),
  error         text,
  log           text
);

create index if not exists runs_started_at_idx on runs (started_at desc);
create index if not exists runs_agent_idx on runs (agent);

create table if not exists settings (
  key        text primary key,
  value      jsonb       not null,
  updated_at timestamptz not null default now()
);
