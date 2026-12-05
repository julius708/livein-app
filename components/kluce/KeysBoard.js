'use client'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { board, tileState, matches, owedBy, dupHeads, tileName, courierName, shortWho } from '@/lib/keys-core'
import { takeKeysAction, returnKeysAction } from '@/app/kluce/actions'

const STATE_LABEL = { ok: 'na háčiku', part: 'časť vonku', out: 'vonku', none: 'bez sád', unknown: 'nie je v evidencii' }
const fmtT = (iso) => { try { return new Date(iso).toLocaleString('sk-SK', { timeZone: 'Europe/Bratislava', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) } catch { return '' } }
const fmtDay = (ymd) => { try { return new Date(ymd + 'T12:00:00Z').toLocaleDateString('sk-SK', { day: 'numeric', month: 'numeric', timeZone: 'UTC' }) } catch { return '' } }
const dayName = (ymd, today) => (ymd === today ? 'Dnes ' : '') + new Date(ymd + 'T12:00:00Z').toLocaleDateString('sk-SK', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' })
/** Krátky názov na dlaždicu: ulica bez prívlastku za čiarkou („29. Augusta, Grand“ → „29. Augusta“), skratky bez bodky na konci. */
export const shortName = (s) => { const t = String(s || '').replace(/\s*\(.*?\)\s*/g, ' ').trim(); const i = t.indexOf(','); const head = (i > 0 ? t.slice(0, i) : t).trim(); return head.length >= 3 ? head : t }
const plural = (n, a, b, c) => `${n} ${n === 1 ? a : n < 5 ? b : c}`

/**
 * Tabuľa kľúčov (kiosk aj appka): dlaždice podľa pozície na stene, modré = dnes zobrať (tašky Práčovne), červené = vonku.
 * Meno sa potvrdzuje v okne pri každom zobratí a vrátení (nič sa nepredvyberá, nič sa nepamätá). Pozície kľúčov sú na tabuli stále viditeľné a po zápise sa zopakujú v paneli s výsledkom. Výber ťuknutím na dlaždice s lištou Zobrať/Vrátiť,
 * zbalený zoznam podľa tašiek. Hlásenia sa ukazujú priamo v lište, nie hore nad tabuľou.
 */
export default function KeysBoard({ units = [], rows = [], persons = [], couriers = [], days = [], today, overdue = [], overdueHours = 24, kiosk = false }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState([])          // listing_id[]
  const [info, setInfo] = useState(null)            // listing_id – byt, ktorého detail je v lište
  const [msg, setMsg] = useState(null)
  const [day, setDay] = useState(0)
  const [gate, setGate] = useState(null)            // { action, items?, itemsFor?, names[] } – okno „Potvrď meno“
  const [choice, setChoice] = useState(null)        // { kind: 'staff'|'courier'|'new', name? } – vybrané v okne (vždy prázdne pri otvorení, nič sa nepredvyberá)
  const [cName, setCName] = useState(''), [cOrg, setCOrg] = useState('')   // nový kuriér: meno a firma/služba
  const [result, setResult] = useState(null)        // { kind, who, rows[], failed[], mismatch } – pozície sa ukážu až po potvrdení a zápise

  const closeGate = () => { setGate(null); setChoice(null); setCName(''); setCOrg('') }
  const ask = (action, spec) => { if (busy) return; setChoice(null); setCName(''); setCOrg(''); setGate({ action, ...spec }) }

  // kiosk: obnova každých 45 s, keď nie je rozrobený výber ani okno s menom; obrazovka nezhasína
  useEffect(() => {
    if (!kiosk) return
    // nový deň = celé znovunačítanie (dnešné tašky, modré dlaždice); inak tichá obnova dát každých 45 s a po návrate na obrazovku
    const ymdNow = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bratislava', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    const tick = () => { if (ymdNow() !== today) { window.location.reload(); return } if (!picked.length && !busy && !gate) router.refresh() }
    const t = setInterval(tick, 45000)
    let lock = null
    const wake = async () => { try { if (navigator.wakeLock && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen') } catch {} }
    const onVis = () => { wake(); if (document.visibilityState === 'visible') tick() }
    wake(); document.addEventListener('visibilitychange', onVis); window.addEventListener('focus', tick); window.addEventListener('online', tick)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('focus', tick); window.removeEventListener('online', tick); try { lock && lock.release() } catch {} }
  }, [kiosk, picked.length, busy, gate, router, today])
  useEffect(() => { if (!kiosk || !picked.length) return; const t = setTimeout(() => setPicked([]), 120000); return () => clearTimeout(t) }, [kiosk, picked])
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), msg.err ? 15000 : 8000); return () => clearTimeout(t) }, [msg])
  // okno s menom: Esc ho zavrie, na kiosku sa po 90 s nečinnosti samo zatvorí (aby nezostalo otvorené pre ďalšieho)
  useEffect(() => {
    if (!gate) return
    const onKey = (e) => { if (e.key === 'Escape') { setGate(null); setChoice(null) } }
    document.addEventListener('keydown', onKey)
    const t = kiosk ? setTimeout(() => { setGate(null); setChoice(null) }, 90000) : null
    return () => { document.removeEventListener('keydown', onKey); if (t) clearTimeout(t) }
  }, [gate, kiosk])
  // pozície, ktoré sa ukázali po zápise, sa po minúte zase skryjú
  useEffect(() => { if (!result) return; const t = setTimeout(() => setResult(null), 60000); return () => clearTimeout(t) }, [result])

  const b = useMemo(() => board(units, rows), [units, rows])
  const dups = useMemo(() => dupHeads(units), [units])
  const byId = useMemo(() => new Map(units.map((u) => [u.listing_id, u])), [units])
  const list = days[day] || { date: today, items: [] }
  const filtered = useMemo(() => (q ? units.filter((u) => u.active !== false && matches(u, q)) : null), [units, q])
  const outNow = units.filter((u) => (u.out_sets || 0) > 0)
  const todayList = days[0] || { date: today, items: [] }
  const todayIds = useMemo(() => new Set(todayList.items.filter((i) => i.unit && tileState(i.unit) === 'ok').map((i) => i.listing_id)), [todayList])
  const todayLeft = todayList.items.filter((i) => i.unit && tileState(i.unit) !== 'out' && tileState(i.unit) !== 'none')
  const pickedUnits = picked.map((id) => byId.get(id)).filter(Boolean)
  const canTake = pickedUnits.filter((u) => tileState(u) === 'ok' || tileState(u) === 'part')
  const canReturn = pickedUnits.filter((u) => (u.out_sets || 0) > 0)

  const toggle = (u) => { setInfo(u.listing_id); setPicked((p) => (p.includes(u.listing_id) ? p.filter((x) => x !== u.listing_id) : [...p, u.listing_id])) }
  const nameList = (us) => { const n = us.map((u) => shortName(u.listing_name)); return n.slice(0, 6).join(', ') + (n.length > 6 ? ` +${n.length - 6}` : '') }

  /** Potvrdenie mena: zápis sa spraví až po výslovnom potvrdení vybraného mena. Pozície kľúčov sa ukážu až potom, v paneli s výsledkom. */
  const cFull = courierName(cName, cOrg)
  const resolved = !choice ? null : choice.kind === 'staff' ? persons.find((x) => x.name === choice.name) || null : choice.kind === 'courier' ? { name: choice.name, email: null, courier: true } : cFull ? { name: cFull, email: null, courier: true } : null
  async function confirm() {
    const g = gate; if (!g || !resolved || busy) return
    const p = resolved
    const items = g.items || (g.itemsFor ? g.itemsFor(p) : [])
    const first = shortWho(p.name)
    if (!items.length) { closeGate(); setMsg({ err: g.action === 'take' ? 'Nie je čo zobrať.' : `${first} nemá vonku žiadne kľúče.` }); return }
    setBusy(true)
    try {
      const r = await (g.action === 'take' ? takeKeysAction : returnKeysAction)({ person: p, items, kiosk, confirmed: true })
      if (!r || (!r.ok && !r.done)) { closeGate(); setMsg({ err: (r && (r.error || (r.failed || []).join(' · '))) || 'Zápis zlyhal. Skús znova.' }); return }
      setResult({ kind: g.action, who: p.name, rows: (r.moved || []).map((m) => ({ id: m.listing_id, hook: m.hook_no, name: shortName(m.listing_name) })), failed: r.failed || [], mismatch: !!r.mismatch })
      setPicked([]); setInfo(null); closeGate(); router.refresh()
    } catch (e) {
      console.error('kluce action', e)
      closeGate(); setMsg({ err: 'Zápis sa nepodaril (spojenie alebo prihlásenie). Obnov stránku a skús znova.' })
    } finally { setBusy(false) }
  }
  const takeItems = (ids) => ids.map((u) => ({ listing_id: u.listing_id, sets: 1, ...(todayIds.has(u.listing_id) ? { package_id: (todayList.items.find((i) => i.listing_id === u.listing_id) || {}).package_id, package_date: todayList.date } : {}) }))
  const takeToday = () => ask('take', { summary: `Dnešné kľúče (${todayLeft.length})`, items: todayLeft.map((i) => ({ listing_id: i.listing_id, sets: 1, package_id: i.package_id, package_date: i.date })), names: todayLeft.map((i) => shortName(i.listing_name)) })
  const returnAll = () => ask('return', { summary: 'Všetky kľúče, ktoré máš vonku', itemsFor: (p) => owedBy(units, p).map((o) => ({ listing_id: o.listing_id, sets: o.sets })) })
  const takePicked = () => ask('take', { summary: `Vybrané kľúče (${canTake.length})`, items: takeItems(canTake), names: canTake.map((u) => shortName(u.listing_name)) })
  const returnPicked = () => ask('return', { summary: `Vybrané kľúče (${canReturn.length})`, items: canReturn.map((u) => ({ listing_id: u.listing_id, sets: 1 })), names: canReturn.map((u) => shortName(u.listing_name)) })

  const Tile = ({ n, u }) => {
    if (!u) return <div className="kl-hook s-empty" aria-label={`Pozícia ${n}, voľná`}><span className="n">{n}</span></div>
    const st = tileState(u), td = todayIds.has(u.listing_id), pk = picked.includes(u.listing_id)
    const who = (u.holders || []).map((h) => shortWho(h.name)).join(', ')
    return (
      <button type="button" className={`kl-hook s-${st}${td ? ' s-today' : ''}${pk ? ' picked' : ''}`} onClick={() => toggle(u)} aria-pressed={pk}
        aria-label={`${n != null ? 'Pozícia ' + n + ', ' : ''}${u.listing_name}, ${td ? 'dnes zobrať' : STATE_LABEL[st]}${who ? ', má ' + who : ''}`}
        title={`${u.listing_name}${u.note ? ' · ' + u.note : ''}\n${td ? 'dnes zobrať' : STATE_LABEL[st]}${(u.holders || []).length ? '\n' + u.holders.map((h) => `${h.name} (${h.sets}) ${fmtT(h.at)}`).join('\n') : ''}`}>
        <span className="n">{n != null ? n : '–'}{u.sets > 1 && <i className="c">{u.sets - (u.out_sets || 0)}/{u.sets}</i>}</span>
        <span className="a">{tileName(u.listing_name, dups)}</span>
        {st !== 'ok' && who && <span className="h">{who}</span>}
      </button>
    )
  }

  return (
    <div className={`kl${kiosk ? ' kiosk' : ''}`}>
      <div className="kl-grid">
        <section className="card kl-board" aria-label="Tabuľa kľúčov">
          <div className="kl-legend"><span><i className="s-today" />dnes zobrať</span><span><i className="s-ok" />na háčiku</span><span><i className="s-part" />časť vonku</span><span><i className="s-out" />vonku</span><span><i className="s-empty" />voľné</span>{!!overdue.length && <span className="kl-od" title={overdue.map((o) => `${o.hook_no != null ? o.hook_no + ' ' : ''}${shortName(o.listing_name)} · ${o.name} · ${o.hours} h`).join('\n')}>⏰ {plural(overdue.length, 'kľúč', 'kľúče', 'kľúčov')} vonku dlhšie než {overdueHours} h</span>}</div>
          {filtered ? (
            <div className="kl-row"><h3>Hľadanie <b>{filtered.length}</b></h3><div className="kl-hooks">{filtered.map((u) => <Tile key={u.listing_id} n={u.hook_no} u={u} />)}</div>{!filtered.length && <p className="kl-hint">Nič sa nenašlo.</p>}</div>
          ) : (
            <>
              {b.rows.map((r) => <div className="kl-row" key={r.row}><h3>{r.label || `Lišta ${r.row}`} <b>{r.from}–{r.to}</b></h3><div className="kl-hooks">{r.hooks.map((h) => <Tile key={h.hook_no} n={h.hook_no} u={h.unit} />)}</div></div>)}
              {!!b.outside.length && <div className="kl-row"><h3>Mimo líšt</h3><div className="kl-hooks">{b.outside.map((u) => <Tile key={u.listing_id} n={u.hook_no} u={u} />)}</div></div>}
              {!!b.unplaced.length && <div className="kl-row"><h3>Bez pozície <b>{b.unplaced.length}</b></h3><div className="kl-hooks">{b.unplaced.map((u) => <Tile key={u.listing_id} n={null} u={u} />)}</div></div>}
              {!units.length && <p className="kl-hint">Evidencia je prázdna. Naplň ju v Nastaveniach tlačidlom „Načítať byty z registra“.</p>}
            </>
          )}
        </section>

        <div className="card kl-rail" role="complementary">
          <p className="kl-who-note">Pri každom zobratí a vrátení potvrdíš svoje meno.</p>
          {msg && <div className={`kl-msg ${msg.err ? 'err' : 'ok'}`} role="status">{msg.err || msg.ok}</div>}

          {result && (
            <div className={`kl-result ${result.kind}`} role="status" aria-live="polite">
              <div className="kl-result-h"><b>{result.kind === 'take' ? 'Zobraté' : 'Vrátené'} · {result.who}</b><button type="button" className="kl-x" onClick={() => setResult(null)} aria-label="Zavrieť">✕</button></div>
              <div className="kl-result-s">{result.kind === 'take' ? 'Kľúče nájdeš na týchto pozíciách:' : 'Zaves kľúče na tieto pozície:'}</div>
              <ul>{result.rows.map((r) => <li key={r.id}><span className="pos">{r.hook != null ? r.hook : '–'}</span><span className="nm">{r.name}</span></li>)}</ul>
              {!!result.failed.length && <div className="kl-result-f">Nepodarilo sa: {result.failed.join('; ')}</div>}
              {result.mismatch && <div className="kl-result-f">Niektoré kľúče boli vrátené bez záznamu o zobratí.</div>}
              <button type="button" className="kl-btn take sm" onClick={() => setResult(null)}>Hotovo</button>
            </div>
          )}

          <div className="kl-actions">
            <button type="button" className="kl-btn today" onClick={takeToday} disabled={busy || !todayLeft.length} title="Označí všetky dnešné kľúče z tašiek Práčovne ako zobraté. Najprv potvrdíš svoje meno.">{busy ? '…' : `Zobrať na dnes ${fmtDay(today)}`} <b>{todayLeft.length}</b></button>
            <button type="button" className="kl-btn back" onClick={returnAll} disabled={busy || !outNow.length} title="Vráti všetko, čo máš vonku. Najprv potvrdíš svoje meno.">Vrátiť moje kľúče</button>
          </div>

          {!!picked.length && (
            <div className="kl-selbar" role="group" aria-label="Vybrané kľúče">
              <span className="kl-selcount">{plural(picked.length, 'vybraný', 'vybrané', 'vybraných')}</span>
              <button type="button" className="kl-btn take sm" onClick={takePicked} disabled={busy || !canTake.length}>Zobrať <b>{canTake.length}</b></button>
              <button type="button" className="kl-btn back sm" onClick={returnPicked} disabled={busy || !canReturn.length}>Vrátiť <b>{canReturn.length}</b></button>
              <button type="button" className="kl-x" onClick={() => setPicked([])} aria-label="Zrušiť výber">✕</button>
            </div>
          )}

          {info && byId.get(info) && (() => { const u = byId.get(info); const st = tileState(u); return (
            <div className="kl-info" role="note">
              <div className="kl-info-h"><b>{u.hook_no != null ? `${u.hook_no} · ` : ''}{u.listing_name}</b><button type="button" className="kl-x" onClick={() => setInfo(null)} aria-label="Zavrieť">✕</button></div>
              {u.address && <div className="kl-info-r">📍 {u.address}</div>}
              {u.detail && <div className="kl-info-r">🏢 {u.detail}</div>}
              {u.note && <div className="kl-info-r kl-info-n">{u.note}</div>}
              <div className="kl-info-r"><i className={`kl-dot s-${st}`} />{todayIds.has(u.listing_id) ? 'dnes zobrať · ' : ''}{STATE_LABEL[st]}{u.sets > 1 ? ` · ${u.sets - (u.out_sets || 0)}/${u.sets} sád na háčiku` : ''}{(u.holders || []).length ? ' · má ' + u.holders.map((h) => `${h.name} (${fmtT(h.at)})`).join(', ') : ''}</div>
              {!u.address && !u.detail && <div className="kl-info-r kl-hint">Adresa a poschodie sa dopĺňajú v Nastaveniach pri tomto kľúči.</div>}
            </div>
          ) })()}

          <input id="kl-q" className="kl-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Hľadať byt alebo pozíciu" aria-label="Hľadať byt alebo pozíciu" autoComplete="off" />

          <details className="kl-today">
            <summary>Podľa tašiek <b>{days.map((d) => d.items.length).join(' · ')}</b><span className="kl-chev" aria-hidden="true" /></summary>
            <div className="kl-days">{days.map((d, i) => <button key={d.date} type="button" className={i === day ? 'on' : ''} onClick={() => setDay(i)}>{dayName(d.date, today)} <b>{d.items.length}</b></button>)}</div>
            {list.items.length ? (
              <ul className="kl-list">{list.items.map((i) => <li key={i.package_id}><button type="button" onClick={() => i.unit && toggle(i.unit)} disabled={!i.unit} aria-pressed={picked.includes(i.listing_id)} className={picked.includes(i.listing_id) ? 'on' : ''}><span className="pos">{i.hook_no != null ? i.hook_no : '–'}</span><span className="nm">{shortName(i.listing_name)}</span><span className={`st s-${i.key}`}>{STATE_LABEL[i.key]}</span></button></li>)}</ul>
            ) : <p className="kl-hint">Na tento deň Práčovňa nemá tašky.</p>}
          </details>

          {!kiosk && !!outNow.length && <details className="kl-today"><summary>Práve vonku <b>{outNow.length}</b><span className="kl-chev" aria-hidden="true" /></summary><ul className="kl-list">{outNow.map((u) => <li key={u.listing_id}><button type="button" onClick={() => toggle(u)} aria-pressed={picked.includes(u.listing_id)} className={picked.includes(u.listing_id) ? 'on' : ''}><span className="pos">{u.hook_no != null ? u.hook_no : '–'}</span><span className="nm">{shortName(u.listing_name)}</span><span className="who">{(u.holders || []).map((h) => `${shortWho(h.name)} ${fmtT(h.at)}`).join(', ')}</span></button></li>)}</ul></details>}

          <nav className="kl-more" aria-label="Ďalšie"><a href="/kluce/historia">História</a><span>·</span><a href="/kluce/sprava">Nastavenia</a></nav>
        </div>
      </div>
      {gate && createPortal(
        <div className="kl-gate-bg" onClick={closeGate}>
          <div className="kl-gate" role="dialog" aria-modal="true" aria-labelledby="kl-gate-t" onClick={(e) => e.stopPropagation()}>
            <h2 id="kl-gate-t">{gate.action === 'take' ? 'Kto berie kľúče?' : 'Kto vracia kľúče?'}</h2>
            <p className="kl-gate-p">Potvrď svoje meno, aby bolo jasné, kto kľúče {gate.action === 'take' ? 'berie' : 'vracia'}.</p>
            <div className="kl-gate-sum"><b>{gate.summary}</b>{gate.names && gate.names.length ? <span>{gate.names.slice(0, 6).join(', ')}{gate.names.length > 6 ? ` +${gate.names.length - 6}` : ''}</span> : null}</div>
            {[['team', 'Tím'], ['cleaning', 'Upratovanie'], ['maintenance', 'Údržba']].map(([g, label]) => { const list = persons.filter((p) => (p.group || 'team') === g); return list.length ? (
              <div key={g} className="kl-gate-grp"><h3>{label}</h3>
                <div className="kl-gate-names" role="radiogroup" aria-label={label}>
                  {list.map((p) => <button type="button" key={p.email || p.name} role="radio" aria-checked={choice?.kind === 'staff' && choice.name === p.name} className={choice?.kind === 'staff' && choice.name === p.name ? 'on' : ''} onClick={() => setChoice({ kind: 'staff', name: p.name })}>{p.name}</button>)}
                </div>
              </div>) : null })}
            <div className="kl-gate-grp"><h3>Kuriér (externý)</h3>
              <div className="kl-gate-names" role="radiogroup" aria-label="Kuriér">
                {couriers.map((n) => <button type="button" key={n} role="radio" aria-checked={choice?.kind === 'courier' && choice.name === n} className={`courier${choice?.kind === 'courier' && choice.name === n ? ' on' : ''}`} onClick={() => setChoice({ kind: 'courier', name: n })}>{n.replace(/^Kuriér\s+/, '')}</button>)}
                <button type="button" role="radio" aria-checked={choice?.kind === 'new'} className={`courier new${choice?.kind === 'new' ? ' on' : ''}`} onClick={() => setChoice({ kind: 'new' })}>＋ Iný kuriér</button>
              </div>
              {choice?.kind === 'new' && (
                <div className="kl-gate-courier">
                  <label>Meno kuriéra<input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="napr. Ján Novák" maxLength={40} autoComplete="off" autoFocus /></label>
                  <label>Firma alebo služba (nepovinné)<input value={cOrg} onChange={(e) => setCOrg(e.target.value)} placeholder="napr. Wolt, Bolt, vlastný kuriér" maxLength={24} autoComplete="off" /></label>
                </div>
              )}
            </div>
            {!persons.length && <p className="kl-hint">Zoznam mien je prázdny. Admin ho doplní v Nastaveniach.</p>}
            <div className="kl-gate-acts">
              <button type="button" className="kl-btn sm" onClick={closeGate}>Zrušiť</button>
              <button type="button" className={`kl-btn ${gate.action === 'take' ? 'take' : 'back'}`} onClick={confirm} disabled={!resolved || busy}>{busy ? 'Zapisujem…' : resolved ? `Potvrdzujem: som ${resolved.courier ? resolved.name : resolved.name}` : choice?.kind === 'new' ? 'Napíš meno kuriéra' : 'Najprv vyber svoje meno'}</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
