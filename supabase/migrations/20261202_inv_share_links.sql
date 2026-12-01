-- Odkazy na verejnú (neindexovanú) stránku s investičnou kalkuláciou predpredajových jednotiek.
-- Stránku vidí len ten, kto má odkaz s náhodným kódom. Odkaz vie vytvoriť a vypnúť obchodný tím (CRM) a admin.
create table if not exists public.inv_share_links (
  token text primary key,
  project text not null,
  label text not null default '',
  active boolean not null default true,
  expires_at timestamptz,
  views int not null default 0,
  last_view_at timestamptz,
  created_by text,
  created_at timestamptz not null default now()
);
alter table public.inv_share_links enable row level security;
revoke all on public.inv_share_links from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.inv_share_links from authenticated;
grant select on public.inv_share_links to authenticated;
drop policy if exists inv_share_links_select on public.inv_share_links;
create policy inv_share_links_select on public.inv_share_links for select to authenticated
  using (public.has_app_role('crm') or public.is_app_admin());

create or replace function public.inv_share_link_create(p_project text, p_label text default '')
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_email text := lower(coalesce(auth.jwt() ->> 'email', '')); v_token text;
begin
  if v_email = '' or not (public.has_app_role('crm') or public.is_app_admin()) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.inv_units where project = p_project) then return jsonb_build_object('ok', false, 'status', 'not_found'); end if;
  v_token := replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  insert into public.inv_share_links (token, project, label, created_by) values (v_token, p_project, left(btrim(coalesce(p_label, '')), 80), v_email);
  insert into public.core_events (actor_email, module, event, subject_type, subject_id, data)
  values (v_email, 'investicie', 'share.create', 'project', p_project, jsonb_build_object('label', left(btrim(coalesce(p_label, '')), 80)));
  return jsonb_build_object('ok', true, 'token', v_token);
end $fn$;

create or replace function public.inv_share_link_set_active(p_token text, p_active boolean)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_email text := lower(coalesce(auth.jwt() ->> 'email', '')); v_proj text;
begin
  if v_email = '' or not (public.has_app_role('crm') or public.is_app_admin()) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.inv_share_links set active = coalesce(p_active, false) where token = p_token returning project into v_proj;
  if not found then return jsonb_build_object('ok', false, 'status', 'not_found'); end if;
  insert into public.core_events (actor_email, module, event, subject_type, subject_id, data)
  values (v_email, 'investicie', case when p_active then 'share.on' else 'share.off' end, 'project', v_proj, '{}'::jsonb);
  return jsonb_build_object('ok', true);
end $fn$;

-- Verejné čítanie: len s platným kódom odkazu a len polia vhodné pre investora (bez poznámok, cenníkovej ceny a mien).
create or replace function public.inv_public_units(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare l public.inv_share_links%rowtype; res jsonb;
begin
  if p_token is null or char_length(p_token) < 24 then return null; end if;
  select * into l from public.inv_share_links where token = p_token and active and (expires_at is null or expires_at > now());
  if not found then return null; end if;
  update public.inv_share_links set views = views + 1, last_view_at = now() where token = l.token;
  select jsonb_build_object(
    'project', l.project,
    'updated_at', max(u.updated_at),
    'units', coalesce(jsonb_agg(jsonb_build_object(
      'code', u.code, 'building', u.building, 'floor_label', u.floor_label, 'floor_no', u.floor_no, 'kind', u.kind, 'layout', u.layout, 'rooms', u.rooms,
      'furnished', u.furnished, 'area_interior', u.area_interior, 'area_exterior', u.area_exterior, 'cellar', u.cellar, 'area_total', u.area_total,
      'presale_price', u.presale_price, 'status', u.status) order by u.building, u.floor_no, u.code), '[]'::jsonb))
    into res from public.inv_units u where u.project = l.project;
  return res;
end $fn$;

revoke execute on function public.inv_share_link_create(text, text) from public, anon;
revoke execute on function public.inv_share_link_set_active(text, boolean) from public, anon;
revoke execute on function public.inv_public_units(text) from public;
grant execute on function public.inv_share_link_create(text, text) to authenticated, service_role;
grant execute on function public.inv_share_link_set_active(text, boolean) to authenticated, service_role;
grant execute on function public.inv_public_units(text) to anon, authenticated, service_role;
