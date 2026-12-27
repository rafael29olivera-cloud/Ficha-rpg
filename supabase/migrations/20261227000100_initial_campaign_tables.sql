-- Ficha RPG / Ecádia
-- Estrutura inicial para campanhas, jogadores, personagens e encontros.
-- Execute em um projeto Supabase novo/sem tabelas com estes nomes.
-- A resolução confiável de combate será implementada em funções de servidor.

create schema if not exists private;

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 100),
  owner_id uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.campaign_members (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('gm', 'player')),
  joined_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);

create table if not exists public.campaign_invites (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid not null references auth.users(id) on delete restrict,
  max_uses integer not null default 10 check (max_uses between 1 and 100),
  uses_count integer not null default 0 check (uses_count >= 0 and uses_count <= max_uses),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 80),
  character_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(character_data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.encounters (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 100),
  status text not null default 'preparing'
    check (status in ('preparing', 'active', 'paused', 'finished')),
  round_number integer not null default 1 check (round_number >= 1),
  active_combatant_id uuid,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.combatants (
  id uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references public.encounters(id) on delete cascade,
  character_id uuid references public.characters(id) on delete set null,
  kind text not null check (kind in ('character', 'npc')),
  display_name text not null check (length(btrim(display_name)) between 1 and 100),
  initiative integer,
  visible_to_players boolean not null default false,
  visible_status text,
  conditions text[] not null default array[]::text[],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.encounters
  drop constraint if exists encounters_active_combatant_id_fkey;
alter table public.encounters
  add constraint encounters_active_combatant_id_fkey
  foreign key (active_combatant_id)
  references public.combatants(id)
  on delete set null;

-- Segredos ficam em tabela separada; RLS protege a linha inteira dos jogadores.
create table if not exists public.combatant_secrets (
  combatant_id uuid primary key references public.combatants(id) on delete cascade,
  current_hp integer check (current_hp is null or current_hp >= 0),
  maximum_hp integer check (maximum_hp is null or maximum_hp >= 0),
  armor_class integer check (armor_class is null or armor_class between 0 and 100),
  private_stats jsonb not null default '{}'::jsonb
    check (jsonb_typeof(private_stats) = 'object'),
  resistances text[] not null default array[]::text[],
  vulnerabilities text[] not null default array[]::text[],
  immunities text[] not null default array[]::text[],
  private_notes text,
  updated_at timestamptz not null default now(),
  check (current_hp is null or maximum_hp is null or current_hp <= maximum_hp)
);

create table if not exists public.combat_effects (
  id uuid primary key default gen_random_uuid(),
  combatant_id uuid not null references public.combatants(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 100),
  description text not null default '',
  source_name text,
  rounds_remaining integer check (rounds_remaining is null or rounds_remaining >= 0),
  requires_concentration boolean not null default false,
  visible_to_players boolean not null default false,
  effect_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(effect_data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- O navegador envia pedidos; somente o servidor/Mestre publica o resultado validado.
create table if not exists public.combat_action_requests (
  id uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references public.encounters(id) on delete cascade,
  actor_character_id uuid not null references public.characters(id) on delete cascade,
  target_combatant_id uuid references public.combatants(id) on delete set null,
  requested_by uuid not null references auth.users(id) on delete restrict,
  action_type text not null check (action_type in ('attack', 'spell', 'saving_throw', 'ability_check', 'other')),
  request_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(request_data) = 'object'),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.combat_events (
  id uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references public.encounters(id) on delete cascade,
  actor_character_id uuid references public.characters(id) on delete set null,
  event_type text not null,
  public_message text not null default '',
  public_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(public_data) = 'object'),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.combat_event_secrets (
  event_id uuid primary key references public.combat_events(id) on delete cascade,
  private_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(private_data) = 'object'),
  created_at timestamptz not null default now()
);

-- Funções auxiliares SECURITY DEFINER: schema privado, search_path vazio e
-- nomes qualificados. Elas apenas respondem a verificações de autorização.
create or replace function private.is_campaign_member(p_campaign_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.campaign_members cm
    where cm.campaign_id = p_campaign_id
      and cm.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_campaign_gm(p_campaign_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.campaign_members cm
    where cm.campaign_id = p_campaign_id
      and cm.user_id = (select auth.uid())
      and cm.role = 'gm'
  );
$$;

create or replace function private.owns_character(p_character_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.characters c
    where c.id = p_character_id
      and c.owner_id = (select auth.uid())
  );
$$;

create or replace function private.is_encounter_member(p_encounter_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.encounters e
    join public.campaign_members cm on cm.campaign_id = e.campaign_id
    where e.id = p_encounter_id
      and cm.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_encounter_gm(p_encounter_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.encounters e
    join public.campaign_members cm on cm.campaign_id = e.campaign_id
    where e.id = p_encounter_id
      and cm.user_id = (select auth.uid())
      and cm.role = 'gm'
  );
$$;

create or replace function private.is_combatant_gm(p_combatant_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.combatants cb
    join public.encounters e on e.id = cb.encounter_id
    join public.campaign_members cm on cm.campaign_id = e.campaign_id
    where cb.id = p_combatant_id
      and cm.user_id = (select auth.uid())
      and cm.role = 'gm'
  );
$$;

create or replace function private.is_combat_event_gm(p_event_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.combat_events ce
    join public.encounters e on e.id = ce.encounter_id
    join public.campaign_members cm on cm.campaign_id = e.campaign_id
    where ce.id = p_event_id
      and cm.user_id = (select auth.uid())
      and cm.role = 'gm'
  );
$$;

revoke all on function private.is_campaign_member(uuid) from public, anon;
revoke all on function private.is_campaign_gm(uuid) from public, anon;
revoke all on function private.owns_character(uuid) from public, anon;
revoke all on function private.is_encounter_member(uuid) from public, anon;
revoke all on function private.is_encounter_gm(uuid) from public, anon;
revoke all on function private.is_combatant_gm(uuid) from public, anon;
revoke all on function private.is_combat_event_gm(uuid) from public, anon;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_campaign_member(uuid) to authenticated;
grant execute on function private.is_campaign_gm(uuid) to authenticated;
grant execute on function private.owns_character(uuid) to authenticated;
grant execute on function private.is_encounter_member(uuid) to authenticated;
grant execute on function private.is_encounter_gm(uuid) to authenticated;
grant execute on function private.is_combatant_gm(uuid) to authenticated;
grant execute on function private.is_combat_event_gm(uuid) to authenticated;

-- Criador entra automaticamente como Mestre ao criar uma campanha.
create or replace function private.add_campaign_creator_as_gm()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.campaign_members (campaign_id, user_id, role)
  values (new.id, new.owner_id, 'gm');
  return new;
end;
$$;

drop trigger if exists on_campaign_created_add_owner on public.campaigns;
create trigger on_campaign_created_add_owner
after insert on public.campaigns
for each row execute function private.add_campaign_creator_as_gm();
revoke all on function private.add_campaign_creator_as_gm() from public, anon, authenticated;

-- O código do convite é guardado somente como hash SHA-256.
create or replace function public.redeem_campaign_invite(p_token_hash text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_invite_id uuid;
  v_campaign_id uuid;
begin
  if v_user_id is null then
    raise exception 'É necessário entrar na conta para aceitar um convite.';
  end if;

  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Convite inválido ou expirado.';
  end if;

  select ci.id, ci.campaign_id
    into v_invite_id, v_campaign_id
  from public.campaign_invites ci
  where ci.token_hash = lower(p_token_hash)
    and (ci.expires_at is null or ci.expires_at > pg_catalog.now())
    and ci.uses_count < ci.max_uses
  for update;

  if v_invite_id is null then
    raise exception 'Convite inválido, expirado ou sem usos restantes.';
  end if;

  if exists (
    select 1 from public.campaign_members cm
    where cm.campaign_id = v_campaign_id and cm.user_id = v_user_id
  ) then
    return v_campaign_id;
  end if;

  update public.campaign_invites
  set uses_count = uses_count + 1
  where id = v_invite_id;

  insert into public.campaign_members (campaign_id, user_id, role)
  values (v_campaign_id, v_user_id, 'player')
  on conflict (campaign_id, user_id) do nothing;

  return v_campaign_id;
end;
$$;

revoke all on function public.redeem_campaign_invite(text) from public, anon;
grant execute on function public.redeem_campaign_invite(text) to authenticated;

create or replace function private.set_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists campaigns_set_updated_at on public.campaigns;
create trigger campaigns_set_updated_at before update on public.campaigns
for each row execute function private.set_updated_at();
drop trigger if exists characters_set_updated_at on public.characters;
create trigger characters_set_updated_at before update on public.characters
for each row execute function private.set_updated_at();
drop trigger if exists encounters_set_updated_at on public.encounters;
create trigger encounters_set_updated_at before update on public.encounters
for each row execute function private.set_updated_at();
drop trigger if exists combatants_set_updated_at on public.combatants;
create trigger combatants_set_updated_at before update on public.combatants
for each row execute function private.set_updated_at();
drop trigger if exists combatant_secrets_set_updated_at on public.combatant_secrets;
create trigger combatant_secrets_set_updated_at before update on public.combatant_secrets
for each row execute function private.set_updated_at();
drop trigger if exists combat_effects_set_updated_at on public.combat_effects;
create trigger combat_effects_set_updated_at before update on public.combat_effects
for each row execute function private.set_updated_at();

revoke all on function private.set_updated_at() from public, anon, authenticated;

-- Índices para consultas comuns da mesa.
create index if not exists campaign_members_user_id_idx on public.campaign_members (user_id);
create index if not exists campaign_invites_campaign_id_idx on public.campaign_invites (campaign_id);
create index if not exists characters_campaign_owner_idx on public.characters (campaign_id, owner_id);
create index if not exists encounters_campaign_status_idx on public.encounters (campaign_id, status);
create index if not exists combatants_encounter_order_idx on public.combatants (encounter_id, initiative desc nulls last);
create index if not exists combat_effects_combatant_idx on public.combat_effects (combatant_id);
create index if not exists combat_action_requests_encounter_idx on public.combat_action_requests (encounter_id, status, created_at);
create index if not exists combat_events_encounter_created_idx on public.combat_events (encounter_id, created_at);

-- RLS em todas as tabelas desta migração.
alter table public.campaigns enable row level security;
alter table public.campaign_members enable row level security;
alter table public.campaign_invites enable row level security;
alter table public.characters enable row level security;
alter table public.encounters enable row level security;
alter table public.combatants enable row level security;
alter table public.combatant_secrets enable row level security;
alter table public.combat_effects enable row level security;
alter table public.combat_action_requests enable row level security;
alter table public.combat_events enable row level security;
alter table public.combat_event_secrets enable row level security;

revoke all on table
  public.campaigns, public.campaign_members, public.campaign_invites,
  public.characters, public.encounters, public.combatants,
  public.combatant_secrets, public.combat_effects,
  public.combat_action_requests, public.combat_events, public.combat_event_secrets
from anon, authenticated;

grant select, insert, update, delete on public.campaigns to authenticated;
grant select on public.campaign_members to authenticated;
grant select, insert, update, delete on public.campaign_invites to authenticated;
grant select, insert, update, delete on public.characters to authenticated;
grant select, insert, update, delete on public.encounters to authenticated;
grant select, insert, update, delete on public.combatants to authenticated;
grant select, insert, update, delete on public.combatant_secrets to authenticated;
grant select, insert, update, delete on public.combat_effects to authenticated;
grant select, insert, update, delete on public.combat_action_requests to authenticated;
grant select, insert, update, delete on public.combat_events to authenticated;
grant select, insert, update, delete on public.combat_event_secrets to authenticated;

-- Campanhas
drop policy if exists campaigns_select_members on public.campaigns;
create policy campaigns_select_members on public.campaigns
for select to authenticated using (private.is_campaign_member(id));
drop policy if exists campaigns_insert_owner on public.campaigns;
create policy campaigns_insert_owner on public.campaigns
for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists campaigns_update_gm on public.campaigns;
create policy campaigns_update_gm on public.campaigns
for update to authenticated
using (private.is_campaign_gm(id))
with check (private.is_campaign_gm(id) and owner_id = (select auth.uid()));
drop policy if exists campaigns_delete_gm on public.campaigns;
create policy campaigns_delete_gm on public.campaigns
for delete to authenticated using (private.is_campaign_gm(id));

-- Participantes: leitura do próprio grupo; entrada somente pelo convite RPC.
drop policy if exists campaign_members_select_roster on public.campaign_members;
create policy campaign_members_select_roster on public.campaign_members
for select to authenticated using (private.is_campaign_member(campaign_id));

-- Convites: somente Mestre consulta e administra os hashes.
drop policy if exists campaign_invites_gm_all on public.campaign_invites;
create policy campaign_invites_gm_all on public.campaign_invites
for all to authenticated
using (private.is_campaign_gm(campaign_id))
with check (private.is_campaign_gm(campaign_id) and created_by = (select auth.uid()));

-- Personagens: dono e Mestre consultam a ficha completa.
drop policy if exists characters_select_owner_or_gm on public.characters;
create policy characters_select_owner_or_gm on public.characters
for select to authenticated
using (owner_id = (select auth.uid()) or private.is_campaign_gm(campaign_id));
drop policy if exists characters_insert_owner on public.characters;
create policy characters_insert_owner on public.characters
for insert to authenticated
with check (owner_id = (select auth.uid()) and private.is_campaign_member(campaign_id));
drop policy if exists characters_update_owner_or_gm on public.characters;
create policy characters_update_owner_or_gm on public.characters
for update to authenticated
using (owner_id = (select auth.uid()) or private.is_campaign_gm(campaign_id))
with check (
  private.is_campaign_member(campaign_id)
  and (owner_id = (select auth.uid()) or private.is_campaign_gm(campaign_id))
);
drop policy if exists characters_delete_owner_or_gm on public.characters;
create policy characters_delete_owner_or_gm on public.characters
for delete to authenticated
using (owner_id = (select auth.uid()) or private.is_campaign_gm(campaign_id));

-- Encontros: leitura dos participantes, alterações somente do Mestre.
drop policy if exists encounters_select_members on public.encounters;
create policy encounters_select_members on public.encounters
for select to authenticated using (private.is_campaign_member(campaign_id));
drop policy if exists encounters_insert_gm on public.encounters;
create policy encounters_insert_gm on public.encounters
for insert to authenticated
with check (private.is_campaign_gm(campaign_id) and created_by = (select auth.uid()));
drop policy if exists encounters_update_gm on public.encounters;
create policy encounters_update_gm on public.encounters
for update to authenticated
using (private.is_campaign_gm(campaign_id))
with check (private.is_campaign_gm(campaign_id));
drop policy if exists encounters_delete_gm on public.encounters;
create policy encounters_delete_gm on public.encounters
for delete to authenticated using (private.is_campaign_gm(campaign_id));

-- Combatentes: jogadores só recebem os que o Mestre tornou visíveis.
drop policy if exists combatants_select_visible_or_gm on public.combatants;
create policy combatants_select_visible_or_gm on public.combatants
for select to authenticated
using (
  private.is_encounter_member(encounter_id)
  and (visible_to_players or private.is_encounter_gm(encounter_id))
);
drop policy if exists combatants_gm_insert on public.combatants;
create policy combatants_gm_insert on public.combatants
for insert to authenticated with check (private.is_encounter_gm(encounter_id));
drop policy if exists combatants_gm_update on public.combatants;
create policy combatants_gm_update on public.combatants
for update to authenticated
using (private.is_encounter_gm(encounter_id))
with check (private.is_encounter_gm(encounter_id));
drop policy if exists combatants_gm_delete on public.combatants;
create policy combatants_gm_delete on public.combatants
for delete to authenticated using (private.is_encounter_gm(encounter_id));

-- Segredos de combatentes: acesso exclusivo do Mestre.
drop policy if exists combatant_secrets_gm_all on public.combatant_secrets;
create policy combatant_secrets_gm_all on public.combatant_secrets
for all to authenticated
using (private.is_combatant_gm(combatant_id))
with check (private.is_combatant_gm(combatant_id));

-- Efeitos compartilhados somente quando marcados como visíveis.
drop policy if exists combat_effects_select_visible_or_gm on public.combat_effects;
create policy combat_effects_select_visible_or_gm on public.combat_effects
for select to authenticated
using (
  exists (
    select 1 from public.combatants cb
    where cb.id = combatant_id
      and private.is_encounter_member(cb.encounter_id)
      and (visible_to_players or private.is_encounter_gm(cb.encounter_id))
  )
);
drop policy if exists combat_effects_gm_insert on public.combat_effects;
create policy combat_effects_gm_insert on public.combat_effects
for insert to authenticated with check (private.is_combatant_gm(combatant_id));
drop policy if exists combat_effects_gm_update on public.combat_effects;
create policy combat_effects_gm_update on public.combat_effects
for update to authenticated
using (private.is_combatant_gm(combatant_id))
with check (private.is_combatant_gm(combatant_id));
drop policy if exists combat_effects_gm_delete on public.combat_effects;
create policy combat_effects_gm_delete on public.combat_effects
for delete to authenticated using (private.is_combatant_gm(combatant_id));

-- Pedidos enviados pelo jogador precisam pertencer ao personagem dele.
drop policy if exists combat_action_requests_select_owner_or_gm on public.combat_action_requests;
create policy combat_action_requests_select_owner_or_gm on public.combat_action_requests
for select to authenticated
using (
  private.is_encounter_member(encounter_id)
  and (private.is_encounter_gm(encounter_id) or private.owns_character(actor_character_id))
);
drop policy if exists combat_action_requests_insert_member on public.combat_action_requests;
create policy combat_action_requests_insert_member on public.combat_action_requests
for insert to authenticated
with check (
  requested_by = (select auth.uid())
  and private.is_encounter_member(encounter_id)
  and (private.is_encounter_gm(encounter_id) or private.owns_character(actor_character_id))
  and exists (
    select 1 from public.characters ch
    join public.encounters en on en.campaign_id = ch.campaign_id
    where ch.id = actor_character_id and en.id = encounter_id
  )
  and (
    target_combatant_id is null
    or exists (
      select 1 from public.combatants cb
      where cb.id = target_combatant_id
        and cb.encounter_id = encounter_id
        and (cb.visible_to_players or private.is_encounter_gm(encounter_id))
    )
  )
);
drop policy if exists combat_action_requests_gm_update on public.combat_action_requests;
create policy combat_action_requests_gm_update on public.combat_action_requests
for update to authenticated
using (private.is_encounter_gm(encounter_id))
with check (private.is_encounter_gm(encounter_id));
drop policy if exists combat_action_requests_gm_delete on public.combat_action_requests;
create policy combat_action_requests_gm_delete on public.combat_action_requests
for delete to authenticated using (private.is_encounter_gm(encounter_id));

-- Resultados públicos: leitura para participantes, escrita pelo Mestre.
drop policy if exists combat_events_select_members on public.combat_events;
create policy combat_events_select_members on public.combat_events
for select to authenticated using (private.is_encounter_member(encounter_id));
drop policy if exists combat_events_gm_insert on public.combat_events;
create policy combat_events_gm_insert on public.combat_events
for insert to authenticated
with check (private.is_encounter_gm(encounter_id) and created_by = (select auth.uid()));
drop policy if exists combat_events_gm_update on public.combat_events;
create policy combat_events_gm_update on public.combat_events
for update to authenticated
using (private.is_encounter_gm(encounter_id))
with check (private.is_encounter_gm(encounter_id));
drop policy if exists combat_events_gm_delete on public.combat_events;
create policy combat_events_gm_delete on public.combat_events
for delete to authenticated using (private.is_encounter_gm(encounter_id));

-- Detalhes privados da resolução: somente o Mestre.
drop policy if exists combat_event_secrets_gm_all on public.combat_event_secrets;
create policy combat_event_secrets_gm_all on public.combat_event_secrets
for all to authenticated
using (private.is_combat_event_gm(event_id))
with check (private.is_combat_event_gm(event_id));

-- Habilita Realtime nas tabelas compartilhadas, se a publicação existir.
do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array[
      'campaign_members', 'characters', 'encounters', 'combatants',
      'combat_effects', 'combat_action_requests', 'combat_events'
    ]
    loop
      if not exists (
        select 1 from pg_catalog.pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute pg_catalog.format(
          'alter publication supabase_realtime add table public.%I', v_table
        );
      end if;
    end loop;
  end if;
end;
$$;

comment on table public.campaigns is
  'Campanhas da Ficha RPG. O criador é adicionado automaticamente como GM.';
comment on table public.campaign_members is
  'Participantes e função de cada usuário em uma campanha.';
comment on table public.campaign_invites is
  'Hashes SHA-256 de convites; o código legível nunca deve ser persistido.';
comment on table public.characters is
  'Fichas compartilhadas. character_data contém a estrutura completa da ficha do jogador.';
comment on table public.combatants is
  'Dados públicos dos combatentes. Use visible_to_players=false para ocultar a linha aos jogadores.';
comment on table public.combatant_secrets is
  'PV, CA, resistências, vulnerabilidades, imunidades e estatísticas secretas; somente o Mestre.';
comment on table public.combat_action_requests is
  'Pedidos não confiáveis do navegador; ainda precisam de validação no servidor.';
comment on table public.combat_events is
  'Resultados públicos validados, publicados pelo Mestre ou por função de servidor.';
comment on table public.combat_event_secrets is
  'Detalhes privados da resolução, visíveis apenas ao Mestre.';
