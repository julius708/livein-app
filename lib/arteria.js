// Predpredajné jednotky developerských projektov (ARTERIA Living): prepočet na investičnú kalkuláciu LIVE-IN.
// Využíva existujúcu kalkulačku (lib/inv-calc.js): krátkodobý prenájom s našou správou + hypotéka. Všetky predpoklady sú viditeľné a upraviteľné.
import { computeInvestment } from './inv-calc.js'

export const PROJECTS = {
  arteria: {
    id: 'arteria',
    name: 'ARTERIA Living',
    developer: 'ARTERIA Living (partner Lordship)',
    city: 'Bratislava',
    zone: 'jadro',
    place: 'Cintorínska ulica, Bratislava (pár krokov od Kamenného námestia a hotela Kyjev)',
    offer: 'Friends & Family: predpredaj prvej etapy',
    // Správa pre investorov tohto projektu: 15 % (14 % LIVE-IN + 1 % Lordship), nie bežných 17 %. Podľa ponuky LIVE-IN pre Lordship z 27. 4. 2026 a upresnenia zo 16. 11. 2026.
    management_pct: 15,
    // Východzie predpoklady prenájmu (zadal majiteľ LIVE-IN, 1. 12. 2026): menšie byty okolo 79 € za noc, väčšie okolo 91 €, obsadenosť okolo 75 %.
    rental: { occupancy: 75, adr_small: 79, adr_large: 91, small_m2: 20, large_m2: 35, cons_occ_delta: -6, opt_occ_delta: 8, cons_adr_factor: 0.91 },
    prices_note: 'Ceny sú v eurách s DPH a zahŕňajú štandard a zariadenie bytu (pri bytoch v štandarde bez zariadenia). Developer si vyhradzuje právo na zmeny cien. Podklady môžu prejsť drobnými úpravami.',
  },
}

export const UNIT_STATUS = [
  { id: 'free', label: 'Voľný' },
  { id: 'reserved', label: 'Rezervovaný' },
  { id: 'sold', label: 'Predaný' },
]
export const statusLabel = (id) => (UNIT_STATUS.find((s) => s.id === id) || { label: id || '—' }).label
export const KIND_LABEL = { apartman: 'Apartmán', byt: 'Byt' }

/** Predvolené predpoklady kalkulácie (úrok 4 % p. a. podľa zadania developera). Ostatné sú ilustračné a v kalkulačke sa dajú prepísať. */
export const DEFAULT_ASSUMPTIONS = {
  ltv_pct: 80,            // úver z kúpnej ceny
  rate_pct: 4,            // úroková sadzba
  years: 30,              // splatnosť
  legal_pct: 1,           // právne a administratívne náklady kúpy (% z ceny)
  reserve_pct: 1,         // rezerva (% z ceny)
  fixed_base: 50,         // mesačné náklady majiteľa: základ (energie, internet, poistenie)
  fixed_per_m2: 2.5,      // + €/m² (fond opráv, daň z nehnuteľnosti)
  furnishing_per_m2: 450, // zariadenie pri byte v štandarde bez zariadenia (€/m²)
  setup: 0,               // sprevádzkovanie
  standard: 'standardny', // štandard vybavenia pre odhad ceny za noc
  fixed_month: null,      // vlastné mesačné náklady majiteľa (prepíšu odhad zo základu a výmery)
  adr: null,              // vlastná cena za obsadenú noc (prepíše odhad z portfólia)
  occupancy: null,        // vlastná obsadenosť základného scenára (%)
}
export const RATE_SOURCE = 'predpoklad podľa zadania developera (4 % p. a.)'
export const RATE_DATE = '2026-11-30'

const num = (x, d = 0) => (x === '' || x == null || !Number.isFinite(Number(x)) ? d : Number(x))
const round = (x) => Math.round(x)

/** Východzia cena za obsadenú noc a obsadenosť jednotky: 79 € do 20 m², 91 € od 35 m², medzi tým plynulo; obsadenosť 75 %. */
export function defaultRental(u, project = 'arteria') {
  const R = PROJECTS[project].rental, area = num(u.area_interior)
  const t = area <= R.small_m2 ? 0 : area >= R.large_m2 ? 1 : (area - R.small_m2) / (R.large_m2 - R.small_m2)
  return { adr: Math.round(R.adr_small + t * (R.adr_large - R.adr_small)), occupancy: R.occupancy }
}

/** Jednotka a predpoklady → vstup pre kalkulačku. */
export function unitProperty(u, a = {}) {
  const A = { ...DEFAULT_ASSUMPTIONS, ...Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) }
  const price = num(A.price, num(u.presale_price))
  const area = num(u.area_interior)
  return {
    price,
    parking_mandatory: false,
    commission_in_price: true,
    legal_costs: round((price * num(A.legal_pct)) / 100),
    reno: 0,
    furnishing: u.furnished ? 0 : round(area * num(A.furnishing_per_m2)),
    setup: num(A.setup),
    reserve: round((price * num(A.reserve_pct)) / 100),
    monthly_fixed: A.fixed_month != null && A.fixed_month !== '' ? round(num(A.fixed_month)) : round(num(A.fixed_base) + num(A.fixed_per_m2) * area),
    city: PROJECTS[u.project || 'arteria'].city,
    zone: PROJECTS[u.project || 'arteria'].zone,
    bedrooms: num(u.rooms, 1),
    area_interior: area,
    standard: A.standard,
    rental_mode: 'str',
    rental: { adr: A.adr != null && A.adr !== '' ? num(A.adr) : defaultRental(u).adr, occupancy: A.occupancy != null && A.occupancy !== '' ? num(A.occupancy) : defaultRental(u).occupancy },
  }
}

export function unitFinancing(u, a = {}) {
  const A = { ...DEFAULT_ASSUMPTIONS, ...Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) }
  const price = num(A.price, num(u.presale_price))
  const ltv = Math.min(100, Math.max(0, num(A.ltv_pct)))
  const loan = round((price * ltv) / 100)
  return loan > 0 ? { loan, rate_pct: num(A.rate_pct), years: Math.max(1, num(A.years, 30)), rate_source: RATE_SOURCE, rate_date: RATE_DATE } : null
}

/** Celý výpočet jednotky: investícia, tri scenáre krátkodobého prenájmu, hypotéka a výnosy. */
export function unitCalc(u, a = {}) {
  const p = unitProperty(u, a), fin = unitFinancing(u, a)
  // Cena za noc a obsadenosť zadáme cez scenáre (opatrnejší = nižšia cena aj obsadenosť, optimistickejší = vyššia obsadenosť), aby sa základ nerozšíril na všetky tri rovnako.
  const R = PROJECTS.arteria.rental, adr = p.rental.adr, occ = p.rental.occupancy
  const settings = {
    ops: { management_pct: PROJECTS.arteria.management_pct },
    scenarios: {
      conservative: { occupancy: Math.max(0, occ + R.cons_occ_delta), adr: Math.round(adr * R.cons_adr_factor * 100) / 100 },
      base: { occupancy: occ, adr },
      optimistic: { occupancy: Math.min(100, occ + R.opt_occ_delta), adr },
    },
  }
  const calc = computeInvestment({ ...p, rental: { ...p.rental, adr: null, occupancy: null } }, fin, settings)
  return { p, fin, calc }
}

/** Skrátený súhrn pre zoznam: základný scenár. */
export function unitSummary(u, a = {}) {
  const { calc } = unitCalc(u, a)
  const m = calc.metrics && calc.metrics.base
  const s = calc.str && calc.str.base
  if (!m || !s || s.none) return { ok: false, per_m2: perM2(u) }
  return {
    ok: true,
    per_m2: perM2(u),
    total: calc.investment.known_total,
    noi_year: m.noi_year,
    yield_pct: m.yield_total_pct,
    cashflow_month: m.cashflow_month,
    cash_on_cash_pct: m.cash_on_cash_pct,
    payment: calc.financing && !calc.financing.incomplete ? calc.financing.payment : null,
    income_month: s.month.income,
    adr: s.adr,
    occupancy: s.occupancy,
  }
}
export const perM2 = (u) => (num(u.area_interior) > 0 ? Math.round(num(u.presale_price) / num(u.area_interior)) : null)

/** Počty podľa stavu a súčet cien voľných jednotiek. */
export function statusCounts(units) {
  const c = { free: 0, reserved: 0, sold: 0, total: units.length, free_value: 0 }
  for (const u of units) { c[u.status] = (c[u.status] || 0) + 1; if (u.status === 'free') c.free_value += num(u.presale_price) }
  return c
}

/** Kontrola cenníka: predpredajová cena ≈ 94 % cenníkovej (zaokrúhlená na 100 €), výmery sedia. Vracia zoznam podozrivých jednotiek. */
export function checkPriceList(units) {
  const issues = []
  for (const u of units) {
    const pp = num(u.presale_price), lp = num(u.list_price)
    if (lp > 0 && Math.abs(Math.round((lp * 0.94) / 100) * 100 - pp) > 100) issues.push({ code: u.code, issue: 'cena', detail: `cenníková ${lp}, predpredajová ${pp}` })
    if (pp % 100 !== 0) issues.push({ code: u.code, issue: 'zaokrúhlenie', detail: `${pp}` })
    const parts = num(u.area_interior) + num(u.area_exterior) + num(u.cellar)
    if (num(u.area_total) > 0 && Math.abs(parts - num(u.area_total)) > 0.011) issues.push({ code: u.code, issue: 'výmera', detail: `súčet ${parts.toFixed(2)}, spolu ${num(u.area_total)}` })
  }
  return issues
}
