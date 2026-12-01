'use client'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { eur, pct1 } from '@/lib/inv-fmt'
import { UNIT_STATUS, KIND_LABEL, statusCounts } from '@/lib/arteria'
import { useAct, Toast } from '@/components/investicie/ui'
import { setUnitStatusAction } from '@/app/investicie/arteria/actions'

const SORTS = { code: 'Podľa kódu', price_asc: 'Cena od najnižšej', price_desc: 'Cena od najvyššej', yield: 'Výnos od najvyššieho', cash: 'Cashflow od najvyššieho', per_m2: '€/m² od najnižšieho' }

/** Zoznam jednotiek ARTERIA Living: filtre, výnos podľa základnej kalkulácie a stav predaja jedným kliknutím. */
export default function ArteriaList({ units }) {
  const [b, setB] = useState('all'), [st, setSt] = useState('free'), [kind, setKind] = useState('all'), [q, setQ] = useState(''), [sort, setSort] = useState('code'), [maxP, setMaxP] = useState('')
  const { run, pending, msg, setMsg } = useAct()
  const cnt = useMemo(() => statusCounts(units), [units])
  const buildings = useMemo(() => [...new Set(units.map((u) => u.building))], [units])
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase(), cap = Number(maxP) > 0 ? Number(maxP) : null
    let l = units.filter((u) => (b === 'all' || u.building === b) && (st === 'all' || u.status === st) && (kind === 'all' || u.kind === kind) && (!t || u.code.toLowerCase().includes(t) || u.layout.toLowerCase().includes(t)) && (!cap || u.price <= cap))
    const by = { code: (x, y) => 0, price_asc: (x, y) => x.price - y.price, price_desc: (x, y) => y.price - x.price, yield: (x, y) => (y.sum.yield_pct ?? -99) - (x.sum.yield_pct ?? -99), cash: (x, y) => (y.sum.cashflow_month ?? -1e9) - (x.sum.cashflow_month ?? -1e9), per_m2: (x, y) => (x.sum.per_m2 ?? 1e9) - (y.sum.per_m2 ?? 1e9) }
    return sort === 'code' ? l : [...l].sort(by[sort])
  }, [units, b, st, kind, q, sort, maxP])
  const set = (u, status) => run(() => setUnitStatusAction(u.project, u.code, status), status === 'sold' ? `${u.code}: označené ako predané.` : status === 'reserved' ? `${u.code}: označené ako rezervované.` : `${u.code}: znova voľné.`)
  return (
    <>
      <div className="iv-kpis" aria-label="Prehľad predaja">
        <div className="iv-kpi"><b>{cnt.free}</b><span>voľných</span></div>
        <div className="iv-kpi"><b>{cnt.reserved}</b><span>rezervovaných</span></div>
        <div className="iv-kpi"><b>{cnt.sold}</b><span>predaných</span></div>
        <div className="iv-kpi"><b>{eur(cnt.free_value)}</b><span>hodnota voľných</span></div>
      </div>
      <section className="card">
        <div className="iv-actions iv-filters">
          <label>Budova<select value={b} onChange={(e) => setB(e.target.value)}><option value="all">Všetky</option>{buildings.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
          <label>Stav<select value={st} onChange={(e) => setSt(e.target.value)}><option value="all">Všetky</option>{UNIT_STATUS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
          <label>Typ<select value={kind} onChange={(e) => setKind(e.target.value)}><option value="all">Všetky</option>{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Cena do (€)<input type="number" inputMode="numeric" min="0" step="1000" value={maxP} onChange={(e) => setMaxP(e.target.value)} placeholder="napr. 250000" /></label>
          <label>Hľadať<input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="kód alebo dispozícia" /></label>
          <label>Zoradiť<select value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <p className="iv-hint" style={{ margin: '8px 0' }}>Zobrazených {shown.length} z {units.length} jednotiek. Výnos a cashflow sú odhad z <b>základného scenára</b> pri úvere 80 % ceny, 4 % p. a., 30 rokov; presné číslo a predpoklady sú v detaile jednotky.</p>
        <div className="iv-scroll"><table className="iv-table iv-units">
          <thead><tr><th>Jednotka</th><th>Podlažie</th><th>Typ</th><th>Dispozícia</th><th className="r">Interiér</th><th className="r">Cena s DPH</th><th className="r">€/m²</th><th className="r">Výnos</th><th className="r">Cashflow / mes. po splátke</th><th>Stav predaja</th></tr></thead>
          <tbody>{shown.map((u) => (
            <tr key={u.code} className={u.status === 'sold' ? 'sold' : u.status === 'reserved' ? 'rsv' : ''}>
              <td><Link href={`/investicie/arteria/${encodeURIComponent(u.code)}`} style={{ fontWeight: 800 }}>{u.code}</Link>{u.note && <span className="iv-tag" title={u.note}>poznámka</span>}</td>
              <td>{u.floor_label}</td><td>{KIND_LABEL[u.kind]}{u.furnished ? ', zariadený' : ', štandard'}</td><td>{u.layout}</td>
              <td className="r">{String(u.area).replace('.', ',')} m²</td>
              <td className="r"><b className="iv-price">{eur(u.price)}</b></td>
              <td className="r">{u.sum.per_m2 != null ? eur(u.sum.per_m2) : '—'}</td>
              <td className="r">{u.sum.ok ? pct1(u.sum.yield_pct) : '—'}</td>
              <td className="r">{u.sum.ok && u.sum.cashflow_month != null ? <span className={u.sum.cashflow_month < 0 ? 'iv-neg' : 'iv-pos'}>{eur(u.sum.cashflow_month)}</span> : '—'}</td>
              <td><div className="iv-seg" role="group" aria-label={`Stav jednotky ${u.code}`}>{UNIT_STATUS.map((s) => <button key={s.id} type="button" disabled={pending} className={`${s.id}${u.status === s.id ? ' on' : ''}`} aria-pressed={u.status === s.id} onClick={() => u.status !== s.id && set(u, s.id)}>{s.label}</button>)}</div></td>
            </tr>))}
            {!shown.length && <tr><td colSpan={10} className="iv-hint">Žiadna jednotka nezodpovedá filtru.</td></tr>}
          </tbody>
        </table></div>
      </section>
      <Toast msg={msg} onClose={() => setMsg(null)} />
    </>
  )
}
