-- ============================================================
-- PARTNER ACCESS: MORE THAN ONE OUTSIDE TEAM
--
-- Team One was FTG's only outside team. LaFrenz Nickle CPA joins it (asked for
-- in Dec 2026): a CPA firm that only ever works on TAX. Under "Partner Access"
-- each team sees only the clients assigned to it, and only its own updates and
-- its own chat with FTG, even where two teams share a client. Staff see every
-- team. More teams can be added by name.
--
-- A partner login keeps the 'team_one' role, which now means "a login of an
-- outside team"; profiles.partner_team says which one. Every row that exists
-- before this file runs is Team One's, so Team One keeps everything it has.
--
-- The activity emails are kept to Team One, as they were: n8n emails every
-- login in email_ready_team_one, so that view now holds Team One's logins only
-- and another team's news goes out as its own audience once the n8n flow knows
-- it (email_ready_partners, partner_clients).
--
-- Run after team_one_access.sql, team_one_updates.sql, team_one_chat.sql and
-- activity_emails.sql, and put the app that knows about teams live straight
-- after: until then, saving a client's Team One access fails.
-- SAFE TO RE-RUN.
-- ============================================================

begin;

-- ── The teams ────────────────────────────────────────────────
create table if not exists public.partner_teams (
  key        text        primary key check (key ~ '^[a-z0-9_]+$'),
  name       text        not null check (length(btrim(name)) > 0),
  -- What the team may be given. Team One: everything; LaFrenz Nickle CPA: TAX.
  services   text[]      not null default '{}'
                         check (services <@ array['TAX', 'YER', 'BK', 'CFO']::text[]),
  created_by text,
  created_at timestamptz not null default now()
);

insert into public.partner_teams (key, name, services) values
  ('team_one',           'Team One',           array['TAX', 'YER', 'BK', 'CFO']),
  ('lafrenz_nickle_cpa', 'LaFrenz Nickle CPA', array['TAX'])
on conflict (key) do nothing;

-- ── Which team a partner login belongs to ────────────────────
alter table public.profiles      add column if not exists partner_team text references public.partner_teams(key);
alter table public.pending_staff add column if not exists partner_team text references public.partner_teams(key);

update public.profiles set partner_team = 'team_one'
 where role = 'team_one' and partner_team is null;

-- A partner login takes its team from the invite it signed up with, and is
-- Team One when nothing says otherwise. Any other login has no team. This runs
-- inside handle_new_user's insert, while the invite is still there.
create or replace function public.set_partner_team()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'team_one' then
    if new.partner_team is null then
      select s.partner_team into new.partner_team
        from public.pending_staff s where s.email = lower(new.email);
    end if;
    new.partner_team := coalesce(new.partner_team, 'team_one');
  else
    new.partner_team := null;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_partner_team on public.profiles;
create trigger profiles_partner_team
  before insert or update of role, partner_team on public.profiles
  for each row execute procedure public.set_partner_team();

-- The signed-in partner login's team; null for anyone else, and for a partner
-- login switched off on the Staff page.
create or replace function public.my_partner_team()
returns text language sql security definer stable set search_path = public as $$
  select coalesce(partner_team, 'team_one') from public.profiles
   where id = auth.uid() and role = 'team_one' and coalesce(is_active, true);
$$;
grant execute on function public.my_partner_team() to authenticated;

alter table public.partner_teams enable row level security;

drop policy if exists "staff manage partner teams" on public.partner_teams;
create policy "staff manage partner teams"
  on public.partner_teams for all
  using (public.is_staff_or_admin()) with check (public.is_staff_or_admin());

drop policy if exists "partners read their own team" on public.partner_teams;
create policy "partners read their own team"
  on public.partner_teams for select using (key = public.my_partner_team());

-- ── Assignments: one row per team and client ─────────────────
alter table public.team_one_assignments
  add column if not exists team text not null default 'team_one' references public.partner_teams(key);

-- The key was the client alone, which allowed one team per client.
do $$
declare pk text;
begin
  select conname into pk from pg_constraint
   where conrelid = 'public.team_one_assignments'::regclass and contype = 'p';
  if pk is not null and pg_get_constraintdef((select oid from pg_constraint
       where conrelid = 'public.team_one_assignments'::regclass and conname = pk)) <> 'PRIMARY KEY (team, client_email)' then
    execute format('alter table public.team_one_assignments drop constraint %I', pk);
    alter table public.team_one_assignments add primary key (team, client_email);
  elsif pk is null then
    alter table public.team_one_assignments add primary key (team, client_email);
  end if;
end $$;

-- A team is only given what it does.
create or replace function public.check_partner_services()
returns trigger language plpgsql security definer set search_path = public as $$
declare allowed text[];
begin
  select services into allowed from public.partner_teams where key = new.team;
  if allowed is null then
    raise exception 'No partner team called %', new.team;
  end if;
  if not (new.services <@ allowed) then
    raise exception '% does not work on %', new.team, array_to_string(new.services, ', ');
  end if;
  return new;
end;
$$;
drop trigger if exists team_one_assignments_services on public.team_one_assignments;
create trigger team_one_assignments_services
  before insert or update on public.team_one_assignments
  for each row execute procedure public.check_partner_services();

-- A partner reads its own team's rows only.
drop policy if exists "team one reads its assignments" on public.team_one_assignments;
create policy "team one reads its assignments"
  on public.team_one_assignments for select using (team = public.my_partner_team());

-- Does the signed-in partner login reach this client, for this service or for
-- any service when p_service is null? Through its own team's assignment only.
-- Every policy that lets a partner read a profile, a folder, a subfolder or
-- write a file goes through this, so they all follow the team from here.
create or replace function public.team_one_sees(p_email text, p_service text)
returns boolean language sql security definer stable set search_path = public as $$
  select public.is_team_one() and exists (
    select 1 from public.team_one_assignments a
     where a.team = public.my_partner_team()
       and a.client_email = lower(p_email)
       and cardinality(a.services) > 0
       and (p_service is null or p_service = any(a.services)));
$$;
grant execute on function public.team_one_sees(text, text) to authenticated;

-- ── Updates and items: each team's own ───────────────────────
alter table public.team_one_updates
  add column if not exists team text not null default 'team_one' references public.partner_teams(key);
alter table public.team_one_items
  add column if not exists team text not null default 'team_one' references public.partner_teams(key);

-- TAX now comes with files too: the tax returns and other tax documents.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.team_one_items'::regclass and contype = 'c'
       and (pg_get_constraintdef(oid) ~* '\mservice\M' or pg_get_constraintdef(oid) ~* '\mkind\M')
  loop
    execute format('alter table public.team_one_items drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.team_one_items
  add constraint team_one_items_service_check check (service in ('TAX', 'BK', 'CFO')),
  add constraint team_one_items_kind_check
    check (kind in ('query_sheet', 'pnl', 'balance', 'tax_return', 'other_tax_doc'));

-- What the partner says when it sends a turned-down item back for review.
alter table public.team_one_items add column if not exists partner_note   text;
alter table public.team_one_items add column if not exists resubmitted_at timestamptz;

create index if not exists team_one_items_team_idx on public.team_one_items (team, status, created_at desc);

drop policy if exists "team one reads its updates" on public.team_one_updates;
create policy "team one reads its updates"
  on public.team_one_updates for select
  using (team = public.my_partner_team() and public.team_one_sees(client_email, service));

drop policy if exists "team one adds updates" on public.team_one_updates;
create policy "team one adds updates"
  on public.team_one_updates for insert
  with check (team = public.my_partner_team() and public.team_one_sees(client_email, service));

drop policy if exists "team one reads its items" on public.team_one_items;
create policy "team one reads its items"
  on public.team_one_items for select
  using (team = public.my_partner_team() and public.team_one_sees(client_email, service));

drop policy if exists "team one adds items" on public.team_one_items;
create policy "team one adds items"
  on public.team_one_items for insert
  with check (
    team = public.my_partner_team()
    and public.team_one_sees(client_email, service)
    and status = 'pending'
    and review_note is null and reviewed_by is null and reviewed_at is null
    and filed_table is null and filed_document_id is null
    and partner_note is null and resubmitted_at is null
    and exists (select 1 from public.team_one_updates u
                 where u.id = update_id and u.client_email = team_one_items.client_email
                   and u.service = team_one_items.service and u.team = team_one_items.team));

-- Turned down (denied, or sent back to revise): the partner answers with a
-- note and it goes back to FTG for review. The partner still cannot review
-- anything; this is the one change it may make to an item.
create or replace function public.resubmit_team_one_item(p_id uuid, p_note text)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if length(btrim(coalesce(p_note, ''))) = 0 then
    raise exception 'Say what changed before sending it back';
  end if;
  update public.team_one_items i
     set status = 'pending', partner_note = left(btrim(p_note), 4000), resubmitted_at = now()
   where i.id = p_id
     and i.status in ('denied', 'revise')
     and i.team = public.my_partner_team()
     and public.team_one_sees(i.client_email, i.service);
  get diagnostics n = row_count;
  return n > 0;
end;
$$;
revoke all on function public.resubmit_team_one_item(uuid, text) from public, anon;
grant execute on function public.resubmit_team_one_item(uuid, text) to authenticated;

-- ── Chat: a thread per team and client ───────────────────────
alter table public.team_one_chat
  add column if not exists team text not null default 'team_one' references public.partner_teams(key);
create index if not exists team_one_chat_team_idx on public.team_one_chat (team, client_email, created_at);

drop policy if exists "FTG and the client's Team One read the chat" on public.team_one_chat;
create policy "FTG and the client's Team One read the chat"
  on public.team_one_chat for select
  using (public.is_staff_or_admin()
         or (team = public.my_partner_team() and public.team_one_sees(client_email, null)));

drop policy if exists "FTG and the client's Team One write the chat" on public.team_one_chat;
create policy "FTG and the client's Team One write the chat"
  on public.team_one_chat for insert
  with check (
    sender_id = auth.uid()
    and is_read = false
    and (
      (public.is_staff_or_admin() and sender_role = public.my_profile_role())
      or (sender_role = 'team_one' and team = public.my_partner_team()
          and public.team_one_sees(client_email, null))
    )
  );

-- Marking read takes the thread's team now. Without one, staff mark every
-- team's thread for the client, as the app did before teams.
drop function if exists public.read_team_one_chat(text);
create or replace function public.read_team_one_chat(p_email text, p_team text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.is_staff_or_admin() then
    update public.team_one_chat set is_read = true
     where client_email = lower(p_email) and sender_role = 'team_one' and not is_read
       and (p_team is null or team = p_team);
  elsif public.team_one_sees(p_email, null) then
    update public.team_one_chat set is_read = true
     where client_email = lower(p_email) and team = public.my_partner_team()
       and sender_role in ('staff', 'admin') and not is_read;
  end if;
end;
$$;
revoke all on function public.read_team_one_chat(text, text) from public, anon;
grant execute on function public.read_team_one_chat(text, text) to authenticated;

-- ── Who the emails go to ─────────────────────────────────────
-- Kept to Team One, as before: n8n emails every login in this view about any
-- client in team_one_clients.
create or replace view public.email_ready_team_one as
select p.email,
       lower(p.email) as email_key,
       p.first_name,
       p.full_name,
       p.role
from public.profiles p
where p.role = 'team_one'
  and coalesce(p.partner_team, 'team_one') = 'team_one'
  and coalesce(p.is_active, true)
  and p.email is not null
  and lower(p.email) not like '%@financetherapygroup.com';

create or replace view public.team_one_clients as
select a.client_email as email_key,
       coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.company_name), ''), a.client_email) as name
from public.team_one_assignments a
left join public.profiles p on lower(p.email) = a.client_email and p.role = 'client'
where cardinality(a.services) > 0
  and a.team = 'team_one';

-- Every team's logins and clients, for when the n8n flow emails each team its own.
create or replace view public.email_ready_partners as
select p.email,
       lower(p.email) as email_key,
       p.first_name,
       p.full_name,
       coalesce(p.partner_team, 'team_one') as team
from public.profiles p
where p.role = 'team_one'
  and coalesce(p.is_active, true)
  and p.email is not null
  and lower(p.email) not like '%@financetherapygroup.com';

create or replace view public.partner_clients as
select a.team,
       a.client_email as email_key,
       coalesce(nullif(trim(p.full_name), ''), nullif(trim(p.company_name), ''), a.client_email) as name
from public.team_one_assignments a
left join public.profiles p on lower(p.email) = a.client_email and p.role = 'client'
where cardinality(a.services) > 0;

revoke all on public.email_ready_team_one, public.team_one_clients,
              public.email_ready_partners, public.partner_clients
  from public, anon, authenticated;
grant select on public.email_ready_team_one, public.team_one_clients,
                public.email_ready_partners, public.partner_clients
  to service_role;

commit;

-- What it left: each team, its logins and its clients.
select t.key, t.name, t.services,
       (select count(*) from public.profiles p
         where p.role = 'team_one' and p.partner_team = t.key)                    as logins,
       (select count(*) from public.team_one_assignments a
         where a.team = t.key and cardinality(a.services) > 0)                    as clients
from public.partner_teams t
order by t.created_at, t.key;
