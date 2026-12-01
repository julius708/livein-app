import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultRental, unitProperty, unitFinancing, unitCalc, unitSummary, statusCounts, checkPriceList, perM2, DEFAULT_ASSUMPTIONS, PROJECTS } from '../lib/arteria.js'

const mk = (o = {}) => ({ project: 'arteria', code: 'C2.1.1', rooms: 1, area_interior: 15.8, area_exterior: null, cellar: null, area_total: 15.8, list_price: 186200, presale_price: 175000, furnished: true, status: 'free', ...o })

test('vstup kalkulačky: cena z cenníka, náklady kúpy, zariadenie len pri štandarde bez zariadenia', () => {
  const p = unitProperty(mk())
  assert.equal(p.price, 175000)
  assert.equal(p.legal_costs, 1750)
  assert.equal(p.furnishing, 0)
  assert.equal(p.monthly_fixed, Math.round(50 + 2.5 * 15.8))
  assert.equal(p.bedrooms, 1)
  assert.equal(p.zone, 'jadro')
  const std = unitProperty(mk({ furnished: false, area_interior: 56.39, rooms: 3, presale_price: 547300 }))
  assert.equal(std.furnishing, Math.round(56.39 * 450))
  assert.equal(std.bedrooms, 3)
})
test('prepísanie vstupov: vlastná cena, náklady majiteľa a cena za noc', () => {
  const p = unitProperty(mk(), { price: 170000, fixed_month: 120, adr: 80, occupancy: 75 })
  assert.deepEqual([p.price, p.monthly_fixed, p.rental.adr, p.rental.occupancy], [170000, 120, 80, 75])
})
test('hypotéka: 80 % ceny, 4 % p. a., 30 rokov; bez úveru pri 0 %', () => {
  const f = unitFinancing(mk())
  assert.deepEqual([f.loan, f.rate_pct, f.years], [140000, 4, 30])
  assert.equal(unitFinancing(mk(), { ltv_pct: 0 }), null)
})
test('kalkulácia C2.1.1 a C8.5.1: čísla sedia na výpočet (splátka, súčty, cashflow)', () => {
  const { calc } = unitCalc(mk())
  assert.equal(calc.financing.payment, 668.38)                        // 140 000 € / 4 % / 30 rokov
  assert.equal(calc.investment.known_total, 175000 + 1750 + 1750)      // cena + právne + rezerva
  const b = calc.metrics.base
  assert.ok(Math.abs(b.cashflow_year - (b.noi_year - calc.financing.annualDebt)) < 0.02)
  assert.ok(Math.abs(b.equity - (calc.investment.known_total - 140000)) < 0.01)
  const s = unitSummary(mk({ code: 'C8.5.1', area_interior: 31.67, presale_price: 304500 }))
  assert.equal(s.ok, true)
  assert.ok(s.yield_pct > 3 && s.yield_pct < 6)                       // 31,67 m²: ~88 € za noc, 75 % obsadenosť
})
test('počty podľa stavu a hodnota voľných', () => {
  const c = statusCounts([mk(), mk({ status: 'sold', presale_price: 100000 }), mk({ status: 'reserved' }), mk({ presale_price: 200000 })])
  assert.deepEqual([c.free, c.reserved, c.sold, c.total, c.free_value], [2, 1, 1, 4, 375000])
})
test('kontrola cenníka zachytí zlú cenu, zaokrúhlenie a výmery', () => {
  assert.deepEqual(checkPriceList([mk(), mk({ code: 'C4.2.1', presale_price: 529900, list_price: 563800, area_interior: 52.66, area_exterior: 11.96, cellar: 1.56, area_total: 66.18 })]), [])
  const bad = checkPriceList([mk({ presale_price: 165000 }), mk({ code: 'X', presale_price: 175050, list_price: 186200 }), mk({ code: 'Y', area_total: 30 })])
  assert.deepEqual(bad.map((x) => `${x.code}:${x.issue}`).sort(), ['C2.1.1:cena', 'X:zaokrúhlenie', 'Y:výmera'])
})
test('€/m² a predvolené predpoklady', () => {
  assert.equal(perM2(mk()), Math.round(175000 / 15.8))
  assert.equal(DEFAULT_ASSUMPTIONS.rate_pct, 4)
})

test('správa pre investorov ARTERIA je 15 % (nie bežných 17 %)', () => {
  const { calc } = unitCalc(mk())
  const m = calc.str.base.month
  assert.equal(PROJECTS.arteria.management_pct, 15)
  assert.ok(Math.abs(m.management - m.income * 0.15) < 0.02, `správa ${m.management} vs ${m.income * 0.15}`)
})

test('východzia cena za noc: 79 € pri malých, okolo 91 € pri väčších bytoch, obsadenosť 75 %', () => {
  assert.deepEqual(defaultRental(mk({ area_interior: 15.8 })), { adr: 79, occupancy: 75 })
  assert.equal(defaultRental(mk({ area_interior: 20 })).adr, 79)
  assert.equal(defaultRental(mk({ area_interior: 27.5 })).adr, 85)
  assert.equal(defaultRental(mk({ area_interior: 35 })).adr, 91)
  assert.equal(defaultRental(mk({ area_interior: 52.7 })).adr, 91)
})

test('kalkulácia bez zásahu používateľa vychádza z východzích 79 € a 75 %; zásah ich prepíše', () => {
  const { calc } = unitCalc(mk())
  assert.equal(calc.str.base.adr, 79)
  assert.equal(calc.str.base.occupancy, 75)
  assert.ok(calc.str.conservative.occupancy < 75 && calc.str.optimistic.occupancy > 75)
  assert.ok(calc.str.conservative.adr < 79)
  const own = unitCalc(mk(), { adr: 100, occupancy: 60 }).calc
  assert.equal(own.str.base.adr, 100)
  assert.equal(own.str.base.occupancy, 60)
})
