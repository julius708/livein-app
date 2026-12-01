'use client'
import { useState } from 'react'
import { useAct, Toast } from '@/components/investicie/ui'
import { createShareLinkAction, toggleShareLinkAction } from '@/app/investicie/arteria/actions'

export const SHARE_BASE = 'https://live-in.international/arteria/'
const fmt = (d) => (d ? new Date(d).toLocaleString('sk-SK', { dateStyle: 'short', timeStyle: 'short' }) : '—')

/** Odkazy na verejnú stránku s kalkuláciou: vytvorenie, kopírovanie, vypnutie a počet otvorení. */
export default function ShareLinks({ project, links }) {
  const { run, pending, msg, setMsg } = useAct()
  const [label, setLabel] = useState('')
  const copy = async (url) => { try { await navigator.clipboard.writeText(url); setMsg({ ok: 'Odkaz skopírovaný.' }) } catch { window.prompt('Skopíruj odkaz:', url) } }
  return (
    <section className="card">
      <h2 style={{ marginTop: 0 }}>Stránka pre developera a investorov</h2>
      <p className="iv-hint">Samostatná stránka na webe s kalkuláciou a výberom jednotiek. Nie je v menu ani vo vyhľadávačoch, vidí ju len ten, kto má odkaz. Stav „predaný“ a „rezervovaný“ sa na nej ukazuje podľa tejto tabuľky. Vypnutý odkaz prestane fungovať.</p>
      <div className="iv-scroll"><table className="iv-table"><thead><tr><th>Popis</th><th>Odkaz</th><th className="r">Otvorení</th><th>Naposledy</th><th>Stav</th><th /></tr></thead><tbody>
        {links.map((l) => { const url = SHARE_BASE + l.token; return (
          <tr key={l.token}><td>{l.label || '—'}</td><td style={{ wordBreak: 'break-all', maxWidth: 360 }}><a href={url} target="_blank" rel="noreferrer">{url}</a></td><td className="r">{l.views}</td><td>{fmt(l.last_view_at)}</td>
            <td><span className={`iv-pill ${l.active ? 'ok' : 'muted'}`}>{l.active ? 'zapnutý' : 'vypnutý'}</span></td>
            <td><div className="iv-actions"><button type="button" className="mini" onClick={() => copy(url)}>Kopírovať</button><button type="button" className="mini" disabled={pending} onClick={() => run(() => toggleShareLinkAction(l.token, !l.active), l.active ? 'Odkaz vypnutý.' : 'Odkaz zapnutý.')}>{l.active ? 'Vypnúť' : 'Zapnúť'}</button></div></td></tr>) })}
        {!links.length && <tr><td colSpan={6} className="iv-hint">Zatiaľ žiadny odkaz.</td></tr>}
      </tbody></table></div>
      <form className="iv-actions" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); run(() => createShareLinkAction(project, label), 'Nový odkaz vytvorený.', () => setLabel('')) }}>
        <input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} placeholder="Popis odkazu (napr. Developer, klientka Novák)" style={{ minWidth: 280 }} aria-label="Popis nového odkazu" />
        <button className="btn" disabled={pending}>Vytvoriť nový odkaz</button>
      </form>
      <Toast msg={msg} onClose={() => setMsg(null)} />
    </section>
  )
}
