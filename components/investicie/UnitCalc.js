'use client'
import { useMemo, useState } from 'react'
import { eur, eur2, pct1, num1 } from '@/lib/inv-fmt'
import { unitCalc, DEFAULT_ASSUMPTIONS, PROJECTS } from '@/lib/arteria'

const SC = ['conservative', 'base', 'optimistic']
const FIELDS = [
  ['price', 'Kúpna cena (€)', 'cena s DPH z cenníka'],
  ['ltv_pct', 'Úver z ceny (%)', 'zvyšok sú vlastné zdroje'],
  ['rate_pct', 'Úrok (% p. a.)', 'podľa zadania 4 %'],
  ['years', 'Splatnosť (roky)', ''],
  ['occupancy', 'Obsadenosť (%)', 'základný scenár'],
  ['adr', 'Cena za noc (€)', 'prázdne = východzie 79 až 91 € podľa veľkosti'],
  ['fixed_month', 'Náklady majiteľa (€/mes.)', 'prázdne = odhad zo základu a výmery'],
  ['legal_pct', 'Právne náklady kúpy (%)', 'kataster, advokát, úver'],
]
const clean = (v) => (v === '' || v == null ? null : Number(String(v).replace(',', '.')))

/** Interaktívna investičná kalkulácia jednotky: krátkodobý prenájom so správou LIVE-IN a hypotéka; hodnoty sa dajú upraviť a výsledok sa prepočíta hneď. */
export default function UnitCalc({ unit }) {
  const [v, setV] = useState({ price: unit.presale_price, ltv_pct: DEFAULT_ASSUMPTIONS.ltv_pct, rate_pct: DEFAULT_ASSUMPTIONS.rate_pct, years: DEFAULT_ASSUMPTIONS.years, occupancy: '', adr: '', fixed_month: '', legal_pct: DEFAULT_ASSUMPTIONS.legal_pct })
  const a = useMemo(() => ({ price: clean(v.price), ltv_pct: clean(v.ltv_pct) ?? 0, rate_pct: clean(v.rate_pct) ?? 0, years: clean(v.years) ?? 30, occupancy: clean(v.occupancy), adr: clean(v.adr), fixed_month: clean(v.fixed_month), legal_pct: clean(v.legal_pct) ?? 0 }), [v])
  const { calc, fin } = useMemo(() => unitCalc(unit, a), [unit, a])
  const inv = calc.investment, m = calc.metrics, sc = SC.filter((k) => calc.str[k] && !calc.str[k].none)
  const base = m.base, pay = calc.financing && !calc.financing.incomplete ? calc.financing : null
  const changed = Object.entries({ price: unit.presale_price, ltv_pct: 80, rate_pct: 4, years: 30, occupancy: '', adr: '', fixed_month: '', legal_pct: 1 }).some(([k, d]) => String(v[k]) !== String(d))
  const reset = () => setV({ price: unit.presale_price, ltv_pct: 80, rate_pct: 4, years: 30, occupancy: '', adr: '', fixed_month: '', legal_pct: 1 })
  const auto = { occupancy: calc.str.base && !calc.str.base.none ? Math.round(calc.str.base.occupancy) : '', adr: calc.str.base && !calc.str.base.none ? num1(calc.str.base.adr) : '', fixed_month: calc.inputs.find((i) => i.key === 'monthly_fixed')?.value ?? '' }
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <section className="card iv-noprint">
        <div className="iv-actions" style={{ justifyContent: 'space-between' }}><h2 style={{ margin: 0 }}>Vstupy kalkulácie</h2>{changed && <button type="button" className="mini" onClick={reset}>Obnoviť predvolené</button>}</div>
        <div className="iv-calc-grid" style={{ marginTop: 10 }}>
          {FIELDS.map(([k, label, hint]) => (
            <label key={k}>{label}
              <input inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} placeholder={auto[k] !== undefined && auto[k] !== '' ? String(auto[k]) : ''} />
              {hint && <small>{hint}</small>}
            </label>
          ))}
        </div>
      </section>

      <div className="iv-kpis">
        <div className="iv-kpi big"><b>{eur(inv.known_total)}</b><span>celková investícia (cena + náklady kúpy{unit.furnished ? '' : ' + zariadenie'})</span></div>
        <div className="iv-kpi big"><b>{base && base.equity != null ? eur(base.equity) : eur(inv.known_total)}</b><span>vlastné zdroje{fin ? ` (úver ${eur(fin.loan)})` : ''}</span></div>
        <div className="iv-kpi big"><b>{pay ? eur(pay.payment) : '—'}</b><span>splátka hypotéky / mes.</span></div>
        <div className={`iv-kpi big ${base && base.cashflow_month != null ? (base.cashflow_month >= 0 ? 'good' : 'bad') : ''}`}><b>{base && base.cashflow_month != null ? eur(base.cashflow_month) : '—'}</b><span>cashflow po splátke / mes. (základný scenár)</span></div>
        <div className="iv-kpi big"><b>{base ? pct1(base.yield_total_pct) : '—'}</b><span>hrubý výnos z celkovej investície / rok</span></div>
        <div className="iv-kpi big"><b>{base && base.cash_on_cash_pct != null ? pct1(base.cash_on_cash_pct) : '—'}</b><span>výnos z vlastných zdrojov / rok</span></div>
      </div>

      {sc.length > 0 && (
        <section className="card"><h2>Scenáre krátkodobého prenájmu</h2>
          <div className="iv-scroll"><table className="iv-table"><thead><tr><th>Mesačne (30-dňový mesiac)</th>{sc.map((k) => <th key={k} className="r">{calc.str[k].label}</th>)}</tr></thead><tbody>
            <tr><td>Cena za obsadenú noc</td>{sc.map((k) => <td key={k} className="r">{eur(calc.str[k].adr)}</td>)}</tr>
            <tr><td>Obsadenosť</td>{sc.map((k) => <td key={k} className="r">{Math.round(calc.str[k].occupancy)} %</td>)}</tr>
            <tr><td>Príjem z prenájmu</td>{sc.map((k) => <td key={k} className="r">{eur2(calc.str[k].month.income)}</td>)}</tr>
            <tr><td>Správa LIVE-IN, DPH, upratovanie, softvér</td>{sc.map((k) => { const x = calc.str[k].month; return <td key={k} className="r">−{eur2(x.management + x.vat + x.cleaning + x.software)}</td> })}</tr>
            <tr><td>Náklady majiteľa (energie, fond opráv, poistenie, daň)</td>{sc.map((k) => <td key={k} className="r">−{eur2(calc.str[k].month.fixed || 0)}</td>)}</tr>
            <tr><td><b>Čistý výsledok / rok</b> (pred splátkou a zdanením)</td>{sc.map((k) => <td key={k} className="r"><b>{eur(m[k].noi_year)}</b></td>)}</tr>
            <tr><td>Výnos z celkovej investície</td>{sc.map((k) => <td key={k} className="r">{pct1(m[k].yield_total_pct)}</td>)}</tr>
            {pay && <tr><td><b>Cashflow po splátke hypotéky / mes.</b></td>{sc.map((k) => <td key={k} className={'r ' + (m[k].cashflow_month < 0 ? 'iv-neg' : 'iv-pos')}><b>{eur(m[k].cashflow_month)}</b></td>)}</tr>}
            {pay && <tr><td>Výnos z vlastných zdrojov / rok</td>{sc.map((k) => <td key={k} className="r">{m[k].cash_on_cash_pct != null ? pct1(m[k].cash_on_cash_pct) : '—'}</td>)}</tr>}
            <tr><td>Obsadenosť, pri ktorej sa pokryjú náklady a splátka</td>{sc.map((k) => <td key={k} className="r">{m[k].break_even_occupancy_after_debt != null ? pct1(m[k].break_even_occupancy_after_debt) : m[k].break_even_occupancy != null ? pct1(m[k].break_even_occupancy) : '—'}</td>)}</tr>
          </tbody></table></div>
        </section>
      )}

      {pay && (
        <section className="card"><h2>Hypotéka</h2>
          <div className="iv-scroll"><table className="iv-table"><tbody>
            <tr><td>Úver</td><td className="r">{eur(pay.loan)}</td></tr>
            <tr><td>Úrok / splatnosť</td><td className="r">{pct1(pay.rate_pct)} p. a. / {pay.years} rokov</td></tr>
            <tr><td>Mesačná splátka</td><td className="r"><b>{eur2(pay.payment)}</b></td></tr>
            <tr><td>Ročne: úroky / istina (1. rok)</td><td className="r">{eur(pay.interestYear1)} / {eur(pay.principalYear1)}</td></tr>
            <tr><td>Úroky za celú dobu</td><td className="r">{eur(pay.total_interest)}</td></tr>
          </tbody></table></div>
        </section>
      )}

      <section className="card"><h2>Z čoho sa skladá investícia</h2>
        <div className="iv-scroll"><table className="iv-table"><tbody>
          {inv.items.filter((i) => i.amount != null && (i.amount > 0 || i.key === 'price')).map((i) => <tr key={i.key}><td>{i.label}</td><td className="r">{eur(i.amount)}</td></tr>)}
          <tr><td><b>Spolu</b></td><td className="r"><b>{eur(inv.known_total)}</b></td></tr>
        </tbody></table></div>
        <p className="iv-hint">{unit.furnished ? 'Cena zahŕňa štandard a zariadenie jednotky.' : 'Cena zahŕňa štandard bez zariadenia; zariadenie je doplnené odhadom 450 €/m² interiéru.'}</p>
      </section>

      <details className="card"><summary style={{ cursor: 'pointer', fontWeight: 800 }}>Predpoklady a poznámky</summary>
        <ul className="iv-reasons">
          <li>Krátkodobý prenájom (Airbnb a podobné portály) so správou LIVE-IN: správa {PROJECTS.arteria.management_pct} % (zvýhodnená sadzba pre investorov projektu), DPH 5 %, softvér 50 €/mes., upratovanie na pobyt, 30-dňový mesiac (rovnaké pravidlá ako webová kalkulačka LIVE-IN).</li>
          <li>Východzia cena za noc je okolo 79 € pri menších a okolo 91 € pri väčších bytoch, obsadenosť okolo 75 % (predpoklad LIVE-IN, nie záruka); tri scenáre sa líšia obsadenosťou a cenou ({sc.map((k) => `${calc.str[k].label.toLowerCase()} ${Math.round(calc.str[k].occupancy)} %`).join(', ')}). Ide o historické výsledky portfólia, nie o záruku pre túto jednotku.</li>
          <li>Náklady majiteľa a právne náklady kúpy sú odhad (viď vstupy hore); skutočné hodnoty potvrdí developer, banka a správca budovy.</li>
          <li>Výsledok je pred daňou z príjmu a bez prípadného vrátenia DPH. Hypotéka: 4 % p. a. je predpoklad zo zadania, nie ponuka banky.</li>
          {calc.warnings.map((w, i) => <li key={i} className="u">{w}</li>)}
        </ul>
      </details>
    </div>
  )
}
