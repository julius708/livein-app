'use server'
import { revalidatePath } from 'next/cache'
import { getViewer } from '@/lib/auth'
import { canInv } from '@/lib/inv-core'
import { rpc } from '@/lib/cl-server'
import { PROJECTS, UNIT_STATUS } from '@/lib/arteria'

async function viewer() {
  const v = await getViewer()
  if (!v.user || v.blocked) return { error: 'Prihlásenie vypršalo. Obnov stránku a prihlás sa.' }
  if (!canInv(v.me)) return { error: 'Investície sú pre obchodný tím (rola CRM).' }
  return v
}
const project = (p) => (PROJECTS[p] ? p : 'arteria')
const refresh = (code) => { revalidatePath('/investicie/arteria'); if (code) revalidatePath(`/investicie/arteria/${code}`) }
const toNum = (x) => { if (x === '' || x == null) return null; const n = Number(String(x).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : NaN }

/** Označí jednotku ako voľnú, rezervovanú alebo predanú (jedným kliknutím). */
export async function setUnitStatusAction(proj, code, status) {
  const v = await viewer(); if (v.error) return { ok: false, error: v.error }
  if (!UNIT_STATUS.some((s) => s.id === status)) return { ok: false, error: 'Neplatný stav.' }
  const r = await rpc(v.s, 'inv_unit_set_status', { p_project: project(proj), p_code: String(code || ''), p_status: status, p_note: null })
  if (r.ok) refresh(code)
  return r.ok ? { ok: true } : { ok: false, error: r.status === 'not_found' ? 'Jednotka sa nenašla.' : r.error || 'Nepodarilo sa uložiť.' }
}

/** Oprava údajov jednotky (cena, výmery, poznámka). */
export async function saveUnitAction(proj, code, form = {}) {
  const v = await viewer(); if (v.error) return { ok: false, error: v.error }
  const p = {}
  for (const k of ['presale_price', 'list_price', 'area_interior', 'area_exterior', 'area_total']) {
    if (form[k] === undefined) continue
    const n = toNum(form[k])
    if (Number.isNaN(n) || (n != null && n < 0)) return { ok: false, error: 'Skontroluj čísla (cena a výmery).' }
    if ((k === 'presale_price' || k === 'area_interior') && (n == null || n <= 0)) return { ok: false, error: 'Cena a výmera interiéru musia byť väčšie ako nula.' }
    p[k] = n
  }
  if (form.note !== undefined) p.note = String(form.note || '').slice(0, 300)
  const r = await rpc(v.s, 'inv_unit_save', { p_project: project(proj), p_code: String(code || ''), p })
  if (r.ok) refresh(code)
  return r.ok ? { ok: true } : { ok: false, error: r.status === 'not_found' ? 'Jednotka sa nenašla.' : r.error || 'Nepodarilo sa uložiť.' }
}

/** Nový odkaz na verejnú stránku s kalkuláciou (pre developera a investorov). */
export async function createShareLinkAction(proj, label) {
  const v = await viewer(); if (v.error) return { ok: false, error: v.error }
  const r = await rpc(v.s, 'inv_share_link_create', { p_project: project(proj), p_label: String(label || '').slice(0, 80) })
  if (r.ok) refresh()
  return r.ok ? { ok: true } : { ok: false, error: r.error || 'Nepodarilo sa vytvoriť odkaz.' }
}

/** Vypnutie alebo zapnutie odkazu (vypnutý odkaz ukáže stránku „nenašlo sa“). */
export async function toggleShareLinkAction(token, active) {
  const v = await viewer(); if (v.error) return { ok: false, error: v.error }
  if (!/^[a-f0-9]{24,64}$/.test(String(token || ''))) return { ok: false, error: 'Neplatný odkaz.' }
  const r = await rpc(v.s, 'inv_share_link_set_active', { p_token: token, p_active: !!active })
  if (r.ok) refresh()
  return r.ok ? { ok: true } : { ok: false, error: r.error || 'Nepodarilo sa uložiť.' }
}
