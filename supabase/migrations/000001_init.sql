create table readings (
  id bigint generated always as identity primary key,
  probe_id smallint not null check (probe_id in (1,2,3)),
  depth_m numeric not null,
  temperature_c numeric not null,
  moisture_pct numeric not null,
  ambient_rh_pct numeric not null,
  fan_on boolean not null default false,
  created_at timestamptz not null default now()
);

create table alerts (
  id bigint generated always as identity primary key,
  message text not null,
  probe_id smallint,
  triggered_at timestamptz not null default now()
);

create table fan_control (
  id smallint primary key default 1,
  mode text not null default 'auto' check (mode in ('auto','manual')),
  manual_state boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into fan_control (id, mode, manual_state) values (1, 'auto', false);

alter table readings enable row level security;
alter table alerts enable row level security;
alter table fan_control enable row level security;

create policy "public read readings" on readings for select using (true);
create policy "public read alerts" on alerts for select using (true);
create policy "public read fan_control" on fan_control for select using (true);
create policy "public update fan_control" on fan_control for update using (true);
create policy "service insert readings" on readings for insert with check (true);
create policy "service insert alerts" on alerts for insert with check (true);
