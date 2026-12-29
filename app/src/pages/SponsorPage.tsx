import { useMemo, useState } from 'react'
import { sponsorSpent, updateSponsor } from '../lib/store'
import type { AppState } from '../types'
import { Badge, SectionTitle, Stat, SyntheticBadge, download, rm } from '../components/ui'
import { DuplicateCard, LongStayCard, PhotoCard } from '../components/ModelCard'

interface Props {
  state: AppState
  commit: (s: AppState) => void
}

export default function SponsorPage({ state, commit }: Props) {
  const cfg = state.sponsor
  const checks = state.checks
  const uploads = checks.length
  const approved = checks.filter((c) => c.status === 'approved').length
  const blocked = uploads - approved
  const spent = sponsorSpent(state.ledger)
  const beneficiaries = new Set(state.ledger.filter((e) => (e.kind === 'allocation' || e.kind === 'micro_donation') && e.petId).map((e) => e.petId)).size
  const set = (patch: Partial<typeof cfg>) => commit(updateSponsor(state, patch))

  const funnel = [
    { label: 'Photos submitted (this browser)', value: uploads },
    { label: 'Passed verification', value: approved },
    { label: 'Blocked by anti-abuse', value: blocked },
  ]

  const report = useMemo(() => {
    const byPet = state.pets.map((p) => ({
      pet: p.name,
      species: p.species,
      received: Math.round(p.needs.reduce((s, n) => s + n.funded, 0) * 100) / 100,
      items: p.needs.map((n) => ({ item: n.label, funded: n.funded, target: n.target })),
    }))
    return {
      title: 'FurPledge simulated ESG impact report',
      disclaimer: 'Synthetic Demo Data / Simulated Transactions. Competition prototype, not an official PetFinder.my service.',
      generatedAt: new Date().toISOString(),
      sponsor: cfg,
      sponsorSpent: spent,
      budgetRemaining: Math.round((cfg.campaignBudget - spent) * 100) / 100,
      uploadsThisBrowser: uploads,
      approvedCheckins: approved,
      blockedCheckins: blocked,
      costPerApprovedCheckin: approved > 0 ? Math.round((checks.filter((c) => c.status === 'approved').reduce((s, c) => s + c.amount, 0) / approved) * 100) / 100 : cfg.amountPerCheckin,
      beneficiaryPets: beneficiaries,
      ledgerEntries: state.ledger.length,
      ledgerHead: state.ledger[state.ledger.length - 1]?.hash ?? null,
      pets: byPet,
    }
  }, [state, cfg, spent, uploads, approved, blocked, beneficiaries, checks])

  const markdown = () => {
    const lines = [
      `# ${report.title}`,
      '',
      `> ${report.disclaimer}`,
      '',
      `- Generated: ${report.generatedAt}`,
      `- Sponsor: ${cfg.brandName}`,
      `- Campaign budget: ${rm(cfg.campaignBudget)}`,
      `- Sponsor spent: ${rm(report.sponsorSpent)} (remaining ${rm(report.budgetRemaining)})`,
      `- Contribution per verified check-in: ${rm(cfg.amountPerCheckin)}`,
      `- Photos submitted in this browser: ${uploads}; approved: ${approved}; blocked: ${blocked}`,
      `- Beneficiary pets: ${beneficiaries}`,
      `- Ledger entries: ${report.ledgerEntries}; chain head: \`${report.ledgerHead}\``,
      '',
      '## Funds by pet',
      '',
      '| Pet | Species | Received | Items |',
      '|---|---|---:|---|',
      ...report.pets.map((p) => `| ${p.pet} | ${p.species} | ${rm(p.received)} | ${p.items.map((i) => `${i.item}: ${rm(i.funded)}/${rm(i.target)}`).join('; ')} |`),
      '',
    ]
    return lines.join('\n')
  }

  return (
    <div>
      <SectionTitle
        eyebrow="Brand sponsor portal · Premium feature"
        title="Brands fund verified engagement and see exactly where it went."
        desc="An optional paid tier for brands: configure the campaign, watch the verification funnel, and export an impact report. Pet owners use FurPledge for free. All amounts are simulated."
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <SyntheticBadge />
        <Badge tone="violet">Optional upgrade for brands</Badge>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Sponsor spent" value={rm(spent)} sub={`of ${rm(cfg.campaignBudget)} budget`} />
        <Stat label="Approved check-ins" value={approved} sub={`${blocked} blocked in this browser`} />
        <Stat label="Cost per approved check-in" value={rm(cfg.amountPerCheckin)} sub="Set by the sponsor" />
        <Stat label="Beneficiary pets" value={beneficiaries} sub={`of ${state.pets.length} in the pool`} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="font-bold">Campaign settings</h3>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="label">Sponsor name</span>
              <input className="input" value={cfg.brandName} onChange={(e) => set({ brandName: e.target.value })} />
            </label>
            <Slider label="Campaign budget cap" value={cfg.campaignBudget} min={10} max={5000} step={10} format={rm} onChange={(v) => set({ campaignBudget: v })} />
            <Slider label="Contribution per verified check-in" value={cfg.amountPerCheckin} min={0.5} max={10} step={0.5} format={rm} onChange={(v) => set({ amountPerCheckin: v })} />
            <Slider label="Daily approved check-ins per device" value={cfg.dailyCapPerUser} min={1} max={10} step={1} format={(v) => String(v)} onChange={(v) => set({ dailyCapPerUser: v })} />
            <Slider label="Minimum quality score" value={cfg.minQuality} min={30} max={85} step={1} format={(v) => `${v}/100`} onChange={(v) => set({ minQuality: v })} />
            <Slider label="Duplicate threshold (dHash bits)" value={cfg.duplicateDistance} min={0} max={16} step={1} format={(v) => `≤ ${v}`} onChange={(v) => set({ duplicateDistance: v })} />
          </div>
          <div className="mt-4">
            <div className="mb-1 flex justify-between text-xs text-stone-500">
              <span>Budget used</span>
              <span>
                {rm(spent)} / {rm(cfg.campaignBudget)}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-stone-100">
              <div className="h-full bg-sky-500" style={{ width: `${Math.min(100, (spent / Math.max(1, cfg.campaignBudget)) * 100)}%` }} />
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="card p-5">
            <h3 className="font-bold">Verification funnel</h3>
            <ul className="mt-3 space-y-2">
              {funnel.map((f) => (
                <li key={f.label}>
                  <div className="flex justify-between text-sm">
                    <span>{f.label}</span>
                    <span className="font-semibold tabular-nums">{f.value}</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-stone-100">
                    <div className="h-full bg-teal-600" style={{ width: `${uploads ? (f.value / uploads) * 100 : 0}%` }} />
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-stone-500">Approval rate: {uploads ? Math.round((approved / uploads) * 100) : 0}%. Seeded ledger history is not counted as browser uploads.</p>
          </div>
          <div className="card p-5">
            <h3 className="font-bold">Export ESG impact report</h3>
            <p className="mt-1 text-xs text-stone-500">Includes budget, funnel, beneficiaries, per-pet itemized funding and the ledger chain head.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" onClick={() => download('furpledge-esg-report.json', JSON.stringify(report, null, 2))}>
                Download JSON
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => download('furpledge-esg-report.md', markdown(), 'text/markdown')}>
                Download Markdown
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <LongStayCard />
        <PhotoCard />
        <DuplicateCard />
      </div>

      <CostCalculator amountPerCheckin={cfg.amountPerCheckin} />
    </div>
  )
}

function Slider({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <div className="flex justify-between text-sm">
        <span className="font-medium text-stone-700">{label}</span>
        <span className="font-semibold tabular-nums">{format(value)}</span>
      </div>
      <input type="range" className="mt-1 w-full accent-teal-700" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

function CostCalculator({ amountPerCheckin }: { amountPerCheckin: number }) {
  const [mau, setMau] = useState(1000)
  const [participation, setParticipation] = useState(25)
  const [checkins, setCheckins] = useState(8)
  const [microPerMau, setMicroPerMau] = useState(0.4)
  const [hosting, setHosting] = useState<'free' | 'paid'>('free')
  const [fx, setFx] = useState(4.4)

  const participants = (mau * participation) / 100
  const verified = participants * checkins
  const sponsorFunds = verified * amountPerCheckin
  const micro = mau * microPerMau
  const raised = sponsorFunds + micro
  // Static hosting: Cloudflare Pages / GitHub Pages free tier. Browser inference: no server compute.
  // Paid fallback assumption: USD 5/month static hosting if free limits are exceeded, plus ~1.5 MB per visit.
  // Participants also download the photo model + WASM runtime once (~10 MB compressed), then cache it.
  const bandwidthGb = (mau * 6 * 1.5 + participants * 10) / 1024
  const hostingUsd = hosting === 'free' ? 0 : 5 + Math.max(0, bandwidthGb - 100) * 0.08
  const inferenceUsd = 0
  const costRm = (hostingUsd + inferenceUsd) * fx
  const costPer1000 = mau > 0 ? (costRm / mau) * 1000 : 0
  const net = raised - costRm
  const retention = raised > 0 ? (net / raised) * 100 : 0

  return (
    <div className="card mt-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-teal-700">Operating cost & margin</p>
          <h3 className="text-lg font-bold">Cost per 1,000 monthly active users vs. funds raised</h3>
        </div>
        <Badge tone="amber">Assumptions are editable estimates</Badge>
      </div>
      <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-4">
          <div>
            <span className="label">Monthly active users</span>
            <div className="flex flex-wrap gap-2">
              {[1000, 10000, 50000].map((v) => (
                <button key={v} type="button" className={`btn px-3 py-1.5 text-xs ${mau === v ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setMau(v)}>
                  {v.toLocaleString()} MAU
                </button>
              ))}
            </div>
            <input type="range" className="mt-2 w-full accent-teal-700" min={100} max={100000} step={100} value={mau} onChange={(e) => setMau(Number(e.target.value))} />
            <p className="text-xs text-stone-500">{mau.toLocaleString()} MAU</p>
          </div>
          <Slider label="Share of MAU who join challenges" value={participation} min={1} max={80} step={1} format={(v) => `${v}%`} onChange={setParticipation} />
          <Slider label="Verified check-ins per participant / month" value={checkins} min={1} max={30} step={1} format={(v) => String(v)} onChange={setCheckins} />
          <Slider label="Micro-donations per MAU / month" value={microPerMau} min={0} max={5} step={0.1} format={rm} onChange={setMicroPerMau} />
          <Slider label="MYR per USD (assumption)" value={fx} min={3.5} max={5} step={0.05} format={(v) => v.toFixed(2)} onChange={setFx} />
          <div>
            <span className="label">Hosting scenario</span>
            <div className="flex gap-2">
              <button type="button" className={`btn px-3 py-1.5 text-xs ${hosting === 'free' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setHosting('free')}>
                Free static hosting
              </button>
              <button type="button" className={`btn px-3 py-1.5 text-xs ${hosting === 'paid' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setHosting('paid')}>
                Paid fallback
              </button>
            </div>
          </div>
        </div>
        <div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-stone-100">
                <Row k="Participants" v={Math.round(participants).toLocaleString()} />
                <Row k="Verified check-ins / month" v={Math.round(verified).toLocaleString()} />
                <Row k={`Brand sponsorship (${rm(amountPerCheckin)} each)`} v={rm(sponsorFunds)} />
                <Row k="Directed micro-donations" v={rm(micro)} />
                <Row k="Total raised (simulated)" v={rm(raised)} strong />
                <Row k="Estimated bandwidth" v={`${bandwidthGb.toFixed(1)} GB`} />
                <Row k="Hosting cost" v={`USD ${hostingUsd.toFixed(2)}`} />
                <Row k="Server inference cost (runs in browser)" v="USD 0.00" />
                <Row k="Operating cost per 1,000 MAU" v={rm(costPer1000)} strong />
                <Row k="Net funds after operating cost" v={rm(net)} strong />
                <Row k="Net retention" v={`${retention.toFixed(2)}%`} strong />
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-stone-500">
            Static hosting on Cloudflare Pages or GitHub Pages and in-browser analysis keep server cost at zero within free-tier limits. Bandwidth includes a one-time ~10 MB model and runtime download per participant. The paid fallback assumes USD 5/month plus bandwidth beyond 100 GB. Payment processing fees, domain and human moderation are excluded and should be stated in the writeup. Participation and donation rates are planning assumptions, not measured results.
          </p>
        </div>
      </div>
    </div>
  )
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <tr>
      <td className="py-2 pr-3 text-stone-600">{k}</td>
      <td className={`py-2 text-right tabular-nums ${strong ? 'font-bold text-stone-900' : 'text-stone-700'}`}>{v}</td>
    </tr>
  )
}
