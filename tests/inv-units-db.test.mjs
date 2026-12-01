// Migrácia 20261201_inv_units.sql na PGlite: oprávnenia (CRM a admin), zmena stavu predaja, oprava údajov a záznam udalostí.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const PG = '/home/user/pracovna/node_modules/@electric-sql/pglite/dist/index.js'
const have = existsSync(PG)
const MIG = readFileSync(new URL('../supabase/migrations/20261201_inv_units.sql', import.meta.url), 'utf8')
const MIG2 = readFileSync(new URL('../supabase/migrations/20261202_inv_share_links.sql', import.meta.url), 'utf8')
const STUBS = `
create role authenticated nologin; create role anon nologin; create role service_role nologin;
create schema auth;
grant usage on schema public to anon, authenticated;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table public.app_users (email text primary key, roles text[] not null default '{}', active boolean not null default true);
create function public.is_app_admin() returns boolean language sql stable security definer as $$ select exists (select 1 from public.app_users where lower(email) = lower(auth.jwt() ->> 'email') and active and 'admin' = any(roles)) $$;
create function public.has_app_role(r text) returns boolean language sql stable security definer as $$ select exists (select 1 from public.app_users where lower(email) = lower(auth.jwt() ->> 'email') and active and r = any(roles)) $$;
create table public.core_events (id bigint generated always as identity primary key, at timestamptz not null default now(), actor_email text not null, module text not null, event text not null, subject_type text, subject_id text, data jsonb not null default '{}'::jsonb);
alter default privileges in schema public grant all on tables to anon, authenticated;
`
let db
const rows = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => (await rows(sql, params))[0]
const as = async (email) => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claims', $1, false)", [email ? JSON.stringify({ email }) : '']); if (email) await db.exec('set role authenticated') }
const rpc = async (email, fn, ...args) => { await as(email); try { return (await one(`select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args)).r } finally { await as(null) } }
const fails = async (p) => { try { await p } catch (e) { return e.code || e.message } return null }

before(async () => {
  if (!have) return
  const { PGlite } = await import(PG)
  db = new PGlite()
  await db.exec(STUBS)
  await db.exec(MIG)
  await db.exec('create or replace function public.gen_random_uuid() returns uuid language sql as $$ select md5(random()::text || clock_timestamp()::text)::uuid $$')
  await db.exec(MIG2)
  await db.exec(`insert into public.app_users (email, roles) values ('crm@x.sk', array['crm']), ('admin@x.sk', array['admin']), ('clean@x.sk', array['cleaning'])`)
  await db.exec(`insert into public.inv_units (project, code, building, floor_label, floor_no, kind, layout, rooms, furnished, area_interior, presale_price) values ('t', 'A.1.1', 'A', '1.NP', 1, 'byt', '1+kk', 1, true, 20, 100000)`)
})
after(async () => { await db?.close() })

test('jednotky vidí len CRM a admin, zapisovať priamo nejde', { skip: !have }, async () => {
  await as('crm@x.sk'); assert.equal((await rows('select code from public.inv_units')).length, 1)
  assert.ok(await fails(db.query("update public.inv_units set status = 'sold'")))
  assert.ok(await fails(db.query("insert into public.inv_units (code, building, floor_label, floor_no, kind, layout, rooms, area_interior, presale_price) values ('x','A','1',1,'byt','1+kk',1,1,1)")))
  await as('admin@x.sk'); assert.equal((await rows('select code from public.inv_units')).length, 1)
  await as('clean@x.sk'); assert.equal((await rows('select code from public.inv_units')).length, 0)
  await as(null)
})
test('zmena stavu: CRM áno, ostatní nie, zlý stav a neznáma jednotka sa odmietnu, zmena sa zapíše', { skip: !have }, async () => {
  const r = await rpc('crm@x.sk', 'inv_unit_set_status', 't', 'A.1.1', 'sold', 'predané')
  assert.deepEqual([r.ok, r.from, r.to], [true, 'free', 'sold'])
  await db.exec('reset role')
  const u = await one("select status, status_by, note from public.inv_units where code = 'A.1.1'")
  assert.deepEqual([u.status, u.status_by, u.note], ['sold', 'crm@x.sk', 'predané'])
  const e = await one("select actor_email, event, data from public.core_events where event = 'unit.status'")
  assert.deepEqual([e.actor_email, e.data.from, e.data.to], ['crm@x.sk', 'free', 'sold'])
  assert.ok(await fails(rpc('clean@x.sk', 'inv_unit_set_status', 't', 'A.1.1', 'free')))
  assert.equal((await rpc('crm@x.sk', 'inv_unit_set_status', 't', 'A.1.1', 'hotovo')).status, 'bad_input')
  assert.equal((await rpc('crm@x.sk', 'inv_unit_set_status', 't', 'ZZZ', 'free')).status, 'not_found')
  assert.equal((await rpc('admin@x.sk', 'inv_unit_set_status', 't', 'A.1.1', 'free')).ok, true) // späť na voľný
})
test('oprava údajov: len povolené polia, kladná cena, záznam udalosti', { skip: !have }, async () => {
  assert.equal((await rpc('crm@x.sk', 'inv_unit_save', 't', 'A.1.1', { presale_price: 105000, note: 'oprava' })).ok, true)
  await db.exec('reset role')
  const u = await one("select presale_price, note, status from public.inv_units where code = 'A.1.1'")
  assert.deepEqual([Number(u.presale_price), u.note, u.status], [105000, 'oprava', 'free'])
  assert.equal((await rpc('crm@x.sk', 'inv_unit_save', 't', 'A.1.1', { presale_price: 0 })).status, 'bad_input')
  assert.ok(await fails(rpc('clean@x.sk', 'inv_unit_save', 't', 'A.1.1', { presale_price: 1 })))
  await db.exec('reset role')
  assert.equal((await one("select count(*)::int n from public.core_events where event = 'unit.save'")).n, 1)
})
test('anonym funkcie nespustí', { skip: !have }, async () => {
  await db.exec('reset role'); await db.exec('set role anon')
  assert.ok(await fails(db.query("select public.inv_unit_set_status('t','A.1.1','sold')")))
  await db.exec('reset role')
})

test('odkaz pre investorov: vytvorí len CRM/admin, verejne sa číta len s platným kódom a len bezpečné polia', { skip: !have }, async () => {
  assert.ok(await fails(rpc('clean@x.sk', 'inv_share_link_create', 't', 'x')))
  assert.equal((await rpc('crm@x.sk', 'inv_share_link_create', 'neexistuje', 'x')).status, 'not_found')
  const c = await rpc('crm@x.sk', 'inv_share_link_create', 't', 'Developer')
  assert.equal(c.ok, true); assert.ok(c.token.length >= 32)
  await db.exec("update public.inv_units set note = 'interná poznámka' where code = 'A.1.1'")
  // anonym s kódom
  await db.exec('reset role'); await db.exec('set role anon')
  const r = (await one('select public.inv_public_units($1) as r', [c.token])).r
  assert.equal(r.project, 't'); assert.equal(r.units.length, 1)
  assert.deepEqual(Object.keys(r.units[0]).sort(), ['area_exterior', 'area_interior', 'area_total', 'building', 'cellar', 'code', 'floor_label', 'floor_no', 'furnished', 'kind', 'layout', 'presale_price', 'rooms', 'status'])
  assert.ok(!JSON.stringify(r).includes('interná'))
  // zlý a krátky kód, anonym nečíta tabuľku odkazov
  assert.equal((await one("select public.inv_public_units('zly-kod') as r")).r, null)
  assert.equal((await one("select public.inv_public_units('x'.repeat(40)) as r".replace("'x'.repeat(40)", "repeat('x', 40)"))).r, null)
  assert.ok(await fails(db.query('select token from public.inv_share_links')))
  await db.exec('reset role')
  assert.equal((await one('select views from public.inv_share_links where token = $1', [c.token])).views, 1)
  // vypnutie odkazu
  assert.equal((await rpc('crm@x.sk', 'inv_share_link_set_active', c.token, false)).ok, true)
  await db.exec('reset role'); await db.exec('set role anon')
  assert.equal((await one('select public.inv_public_units($1) as r', [c.token])).r, null)
  await db.exec('reset role')
  assert.ok(await fails(rpc('clean@x.sk', 'inv_share_link_set_active', c.token, true)))
})
