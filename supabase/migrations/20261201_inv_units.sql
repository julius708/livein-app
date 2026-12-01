-- Predpredajné jednotky developerských projektov (ARTERIA Living a ďalšie): cenník, stav predaja a audit zmien.
-- Zobrazujú a menia ich len obchodný tím (CRM) a admini. Zmeny idú cez funkcie, ktoré zapisujú aj do spoločného záznamu udalostí.
create table if not exists public.inv_units (
  project text not null default 'arteria',
  code text not null,
  building text not null,
  floor_label text not null,
  floor_no int not null,
  kind text not null check (kind in ('apartman', 'byt')),
  layout text not null,
  rooms int not null check (rooms between 1 and 6),
  furnished boolean not null default false,
  area_total numeric(7,2),
  area_interior numeric(7,2) not null,
  area_exterior numeric(7,2),
  cellar numeric(6,2),
  list_price numeric(12,2),
  presale_price numeric(12,2) not null check (presale_price > 0),
  status text not null default 'free' check (status in ('free', 'reserved', 'sold')),
  note text,
  source text,
  status_by text,
  status_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (project, code)
);
create index if not exists inv_units_status on public.inv_units (project, status);

alter table public.inv_units enable row level security;
revoke all on public.inv_units from public, anon;
revoke insert, update, delete, truncate, references, trigger on public.inv_units from authenticated;
grant select on public.inv_units to authenticated;
drop policy if exists inv_units_select on public.inv_units;
create policy inv_units_select on public.inv_units for select to authenticated
  using (public.has_app_role('crm') or public.is_app_admin());

create or replace function public.inv_unit_set_status(p_project text, p_code text, p_status text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_email text := lower(coalesce(auth.jwt() ->> 'email', '')); v_old text;
begin
  if v_email = '' or not (public.has_app_role('crm') or public.is_app_admin()) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_status not in ('free', 'reserved', 'sold') then return jsonb_build_object('ok', false, 'status', 'bad_input'); end if;
  select status into v_old from public.inv_units where project = p_project and code = p_code for update;
  if not found then return jsonb_build_object('ok', false, 'status', 'not_found'); end if;
  update public.inv_units set status = p_status, note = case when p_note is null then note else nullif(left(btrim(p_note), 300), '') end, status_by = v_email, status_at = now(), updated_at = now()
   where project = p_project and code = p_code;
  insert into public.core_events (actor_email, module, event, subject_type, subject_id, data)
  values (v_email, 'investicie', 'unit.status', 'unit', p_project || ':' || p_code, jsonb_build_object('from', v_old, 'to', p_status));
  return jsonb_build_object('ok', true, 'from', v_old, 'to', p_status);
end $fn$;

-- Oprava údajov jednotky (cena, výmery, poznámka): len vybrané polia, zmena sa zapíše do záznamu udalostí.
create or replace function public.inv_unit_save(p_project text, p_code text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_email text := lower(coalesce(auth.jwt() ->> 'email', '')); v_old record;
begin
  if v_email = '' or not (public.has_app_role('crm') or public.is_app_admin()) then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into v_old from public.inv_units where project = p_project and code = p_code for update;
  if not found then return jsonb_build_object('ok', false, 'status', 'not_found'); end if;
  if (p ? 'presale_price' and (p ->> 'presale_price')::numeric <= 0) or (p ? 'area_interior' and (p ->> 'area_interior')::numeric <= 0) then return jsonb_build_object('ok', false, 'status', 'bad_input'); end if;
  update public.inv_units set
    presale_price = coalesce((p ->> 'presale_price')::numeric, presale_price),
    list_price = case when p ? 'list_price' then (p ->> 'list_price')::numeric else list_price end,
    area_interior = coalesce((p ->> 'area_interior')::numeric, area_interior),
    area_exterior = case when p ? 'area_exterior' then (p ->> 'area_exterior')::numeric else area_exterior end,
    area_total = case when p ? 'area_total' then (p ->> 'area_total')::numeric else area_total end,
    note = case when p ? 'note' then nullif(left(btrim(p ->> 'note'), 300), '') else note end,
    updated_at = now()
   where project = p_project and code = p_code;
  insert into public.core_events (actor_email, module, event, subject_type, subject_id, data)
  values (v_email, 'investicie', 'unit.save', 'unit', p_project || ':' || p_code, jsonb_build_object('price_from', v_old.presale_price, 'price_to', coalesce((p ->> 'presale_price')::numeric, v_old.presale_price)));
  return jsonb_build_object('ok', true);
end $fn$;

revoke execute on function public.inv_unit_set_status(text, text, text, text) from public, anon;
revoke execute on function public.inv_unit_save(text, text, jsonb) from public, anon;
grant execute on function public.inv_unit_set_status(text, text, text, text) to authenticated, service_role;
grant execute on function public.inv_unit_save(text, text, jsonb) to authenticated, service_role;
