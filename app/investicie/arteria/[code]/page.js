import Link from 'next/link'
import { redirect, notFound } from 'next/navigation'
import { getViewer } from '@/lib/auth'
import Shell from '@/components/Shell'
import NoAccess from '@/components/NoAccess'
import IvNav from '@/components/investicie/Nav'
import UnitCalc from '@/components/investicie/UnitCalc'
import UnitHead from '@/components/investicie/UnitHead'
import { canInv } from '@/lib/inv-core'
import { PROJECTS, perM2 } from '@/lib/arteria'
import '../../investicie.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Jednotka · ARTERIA Living' }

export default async function ArteriaUnitPage({ params }) {
  const { code: raw } = await params
  const code = decodeURIComponent(raw)
  const { s, user, me, isAdmin, blocked } = await getViewer()
  if (!user) redirect(`/login?next=/investicie/arteria/${encodeURIComponent(code)}`)
  if (blocked) return <NoAccess email={user.email} />
  if (!canInv(me)) redirect('/investicie')
  const { data: u } = await s.from('inv_units').select('*').eq('project', 'arteria').eq('code', code).maybeSingle()
  if (!u) notFound()
  const unit = { ...u, presale_price: Number(u.presale_price), area_interior: Number(u.area_interior), list_price: u.list_price == null ? null : Number(u.list_price) }
  const P = PROJECTS.arteria
  return (
    <Shell me={me} user={user} isAdmin={isAdmin} active="investicie" guruApp="crm" hideFooter>
      <div className="iv">
        <div className="iv-head"><div><h1>{unit.code} · {P.name}</h1><p className="iv-sub"><Link href="/investicie/arteria">← Všetky jednotky</Link> · {P.place}</p></div></div>
        <IvNav active="arteria" isAdmin={isAdmin} />
        <UnitHead unit={{ ...unit, per_m2: perM2(unit) }} />
        <UnitCalc unit={unit} />
        <p className="iv-hint">{P.prices_note} Kalkulácia je odhad, nie záruka výnosu ani záväzná ponuka. Interný podklad.</p>
      </div>
    </Shell>
  )
}
