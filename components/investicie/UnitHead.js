'use client'
import { useState } from 'react'
import { eur, eur2 } from '@/lib/inv-fmt'
import { UNIT_STATUS, KIND_LABEL } from '@/lib/arteria'
import { useAct, Toast } from '@/components/investicie/ui'
import { setUnitStatusAction, saveUnitAction } from '@/app/investicie/arteria/actions'

const m2 = (x) => (x == null || x === '' ? null : `${String(Number(x)).replace('.', ',')} m²`)

/** Hlavička jednotky: parametre, stav predaja jedným kliknutím a oprava údajov (cena, výmery, poznámka). */
export default function UnitHead({ unit: u }) {
  const { run, pending, msg, setMsg } = useAct()
  const [edit, setEdit] = useState(false)
  const [f, setF] = useState({ presale_price: u.presale_price, list_price: u.list_price ?? '', area_interior: u.area_interior, area_exterior: u.area_exterior ?? '', area_total: u.area_total ?? '', note: u.note || '' })
  const rows = [['Budova / podlažie', `${u.building} · ${u.floor_label}`], ['Typ', `${KIND_LABEL[u.kind]}${u.furnished ? ', zariadený' : ', štandard bez zariadenia'}`], ['Dispozícia', u.layout], ['Interiér', m2(u.area_interior)], ['Balkón / terasa', m2(u.area_exterior)], ['Pivničná kobka', m2(u.cellar)], ['Výmera spolu', m2(u.area_total)], ['Cenníková cena', u.list_price != null ? eur(u.list_price) : null]].filter((r) => r[1])
  return (
    <section className="card">
      <div className="iv-actions" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div><div className="iv-price-big">{eur(u.presale_price)}</div><div className="iv-hint">predpredajová cena s DPH · {u.per_m2 != null ? `${eur(u.per_m2)} / m² interiéru` : ''}</div></div>
        <div className="iv-noprint"><div className="iv-seg" role="group" aria-label="Stav predaja">{UNIT_STATUS.map((s) => <button key={s.id} type="button" disabled={pending} className={`${s.id}${u.status === s.id ? ' on' : ''}`} aria-pressed={u.status === s.id} onClick={() => u.status !== s.id && run(() => setUnitStatusAction(u.project, u.code, s.id), `Stav: ${s.label.toLowerCase()}.`)}>{s.label}</button>)}</div>
          {u.status_by && <div className="iv-hint" style={{ marginTop: 4 }}>Naposledy zmenil/a {u.status_by}{u.status_at ? `, ${new Date(u.status_at).toLocaleDateString('sk-SK')}` : ''}</div>}</div>
      </div>
      <div className="iv-scroll" style={{ marginTop: 8 }}><table className="iv-table"><tbody>{rows.map(([k, val]) => <tr key={k}><td>{k}</td><td className="r">{val}</td></tr>)}</tbody></table></div>
      {u.note && <p className="iv-hint" style={{ marginTop: 8 }}>Poznámka: {u.note}</p>}
      <div className="iv-actions iv-noprint" style={{ marginTop: 10 }}>
        <button type="button" className="mini" onClick={() => setEdit((x) => !x)}>{edit ? 'Zavrieť úpravu' : 'Opraviť údaje jednotky'}</button>
        <button type="button" className="btn" onClick={() => window.print()}>Tlačiť / uložiť ako PDF</button>
      </div>
      {edit && (
        <form className="iv-calc-grid iv-noprint" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); run(() => saveUnitAction(u.project, u.code, f), 'Údaje jednotky uložené.', () => setEdit(false)) }}>
          {[['presale_price', 'Predpredajová cena (€)'], ['list_price', 'Cenníková cena (€)'], ['area_interior', 'Interiér (m²)'], ['area_exterior', 'Balkón / terasa (m²)'], ['area_total', 'Výmera spolu (m²)']].map(([k, l]) => <label key={k}>{l}<input inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>)}
          <label style={{ gridColumn: '1 / -1' }}>Poznámka<input value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
          <div className="iv-actions"><button className="btn" disabled={pending}>Uložiť</button></div>
        </form>
      )}
      <Toast msg={msg} onClose={() => setMsg(null)} />
    </section>
  )
}
