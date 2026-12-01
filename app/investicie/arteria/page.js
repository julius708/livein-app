import { redirect } from 'next/navigation'
import { getViewer } from '@/lib/auth'
import Shell from '@/components/Shell'
import NoAccess from '@/components/NoAccess'
import IvNav from '@/components/investicie/Nav'
import ArteriaList from '@/components/investicie/ArteriaList'
import ShareLinks from '@/components/investicie/ShareLinks'
import { canInv } from '@/lib/inv-core'
import { PROJECTS, unitSummary } from '@/lib/arteria'
import '../investicie.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'ARTERIA Living · Investície' }

export default async function ArteriaPage() {
  const { s, user, me, isAdmin, blocked } = await getViewer()
  if (!user) redirect('/login?next=/investicie/arteria')
  if (blocked) return <NoAccess email={user.email} />
  if (!canInv(me)) redirect('/investicie')
  const P = PROJECTS.arteria
  const { data, error } = await s.from('inv_units').select('*').eq('project', 'arteria').order('building').order('floor_no').order('code')
  const { data: links } = await s.from('inv_share_links').select('token,label,active,views,last_view_at,created_at').eq('project', 'arteria').order('created_at', { ascending: false })
  const units = (data || []).map((u) => ({ ...u, price: Number(u.presale_price), area: Number(u.area_interior), sum: unitSummary(u) }))
  return (
    <Shell me={me} user={user} isAdmin={isAdmin} active="investicie" guruApp="crm" hideFooter>
      <div className="iv">
        <div className="iv-head"><div><h1>{P.name}</h1><p className="iv-sub">{P.offer}. {P.place}. Klikom na stav označíš jednotku ako rezervovanú alebo predanú, klikom na kód otvoríš investičnú kalkuláciu.</p></div></div>
        <IvNav active="arteria" isAdmin={isAdmin} />
        {error && <p className="iv-msg warn">Jednotky sa nepodarilo načítať: {error.message}</p>}
        <ArteriaList units={units} />
        <ShareLinks project="arteria" links={links || []} />
        <p className="iv-hint">{P.prices_note} Kalkulácia je odhad pri predpokladoch uvedených v detaile jednotky, nie záruka výnosu. Interný podklad: cenník Friends &amp; Family nepatrí na ďalšie zdieľanie.</p>
      </div>
    </Shell>
  )
}
