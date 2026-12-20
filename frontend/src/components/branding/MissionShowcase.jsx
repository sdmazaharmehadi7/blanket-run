import {
  Building2,
  Flame,
  HandHeart,
  Heart,
  ShieldCheck,
  Truck,
} from 'lucide-react'
import reliefHeroImg from '../../assets/relief-hero.jpg'

const JOURNEY_STAGES = [
  {
    step: '01',
    role: 'DONOR',
    description: 'Gives winter essentials.',
    icon: HandHeart,
  },
  {
    step: '02',
    role: 'NGO / SHELTER',
    description: 'Connects donations with urgent needs.',
    icon: Building2,
  },
  {
    step: '03',
    role: 'VOLUNTEER',
    description: 'Delivers essentials to people who need them.',
    icon: Truck,
  },
]

const IMPACT_PILLARS = [
  {
    title: 'Dignity',
    description: 'Care with respect.',
    icon: ShieldCheck,
  },
  {
    title: 'Warmth',
    description: 'Comfort through winter.',
    icon: Flame,
  },
  {
    title: 'Hope',
    description: 'Kindness in action.',
    icon: Heart,
  },
]

export function BrandMark({ size = 'md' }) {
  const iconBox = size === 'sm' ? 'h-9 w-9 rounded-xl' : 'h-10 w-10 rounded-xl'

  return (
    <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
      <div
        data-snow
        className={`${iconBox} wh-btn-primary relative flex shrink-0 items-center justify-center`}
      >
        <HandHeart className="h-5 w-5 text-white" />
      </div>
      <div className="min-w-0 leading-tight">
        <div className="font-winter-display whitespace-nowrap text-sm font-extrabold text-[var(--wh-ink-primary)] sm:text-lg">
          Blanket Run
        </div>
        <div className="font-winter-mono truncate text-[9px] font-medium tracking-[0.14em] text-[var(--wh-ink-muted)] uppercase sm:text-[10px] sm:tracking-[0.18em]">
          Winter Relief Network
        </div>
      </div>
    </div>
  )
}

export function MissionShowcase() {
  return (
    <section className="flex flex-col justify-center space-y-4">
      {/* Mono Eyebrow Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span
          data-snow
          className="wh-glass-card font-winter-mono inline-flex items-center gap-2 rounded-full px-3 py-1 text-[10.5px] font-medium tracking-wider text-[var(--wh-ink-primary)] uppercase"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#1d4ed8]" />
          Winter Relief Network
        </span>
        <span
          data-snow
          className="wh-glass-card font-winter-mono inline-flex items-center rounded-full px-3 py-1 text-[10.5px] font-medium tracking-wider text-[var(--wh-ink-secondary)] uppercase"
        >
          3 Roles · 1 Mission
        </span>
      </div>

      {/* Huge Ultra-Bold Geometric Headline */}
      <div>
        <h1 className="font-winter-display inline-block text-[1.7rem] leading-[1.08] font-black text-[var(--wh-ink-primary)] sm:text-4xl xl:text-[2.85rem]">
          One act of kindness.
          <span className="mt-1 block text-[#1d4ed8]">
            A warmer tomorrow.
          </span>
        </h1>
        <p className="font-winter-mono mt-2 text-[10.5px] tracking-[0.18em] text-[var(--wh-ink-muted)] uppercase">
          In coordination with donors, shelters &amp; volunteers
        </p>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--wh-ink-secondary)]">
          From a donor&apos;s hands to a shelter&apos;s doorstep, every
          contribution travels with a purpose.
        </p>
      </div>

      {/* Frosted Pale-Blue Card: Illustration + Impact Pillars */}
      <div
        data-snow
        className="wh-glass-card grid grid-cols-1 items-center gap-4 rounded-2xl p-3.5 sm:p-4 md:grid-cols-12"
      >
        <div className="flex items-center justify-center md:col-span-6">
          <img
            src={reliefHeroImg}
            alt="Winter relief coordination illustration showing volunteers loading a relief truck and delivering essentials to families"
            className="h-auto max-h-[180px] w-full rounded-xl object-contain xl:max-h-[195px]"
          />
        </div>

        <div className="space-y-3 md:col-span-6">
          <div>
            <h2 className="font-winter-display text-lg font-extrabold text-[var(--wh-ink-primary)]">
              More than just a blanket.
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--wh-ink-secondary)]">
              &ldquo;It&apos;s a little comfort when someone needs it
              most.&rdquo;
            </p>
          </div>

          <div className="space-y-2">
            {IMPACT_PILLARS.map((pillar) => {
              const Icon = pillar.icon
              return (
                <div
                  key={pillar.title}
                  className="flex items-center gap-3 rounded-xl border border-[var(--wh-border-ice)] bg-white/65 px-3 py-2 shadow-2xs"
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#eff6ff] text-[#1d4ed8]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="text-xs leading-snug">
                    <span className="font-semibold text-[var(--wh-ink-primary)]">
                      {pillar.title}
                    </span>
                    <span className="text-[var(--wh-ink-secondary)]">
                      {' '}
                      – {pillar.description}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Three Platform Stages */}
      <div id="how-it-works" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {JOURNEY_STAGES.map((stage) => {
          const Icon = stage.icon
          return (
            <div
              key={stage.step}
              data-snow
              className="wh-glass-card rounded-2xl p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#eff6ff] text-[#1d4ed8]">
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <span className="font-winter-mono text-[11px] font-semibold text-[#1d4ed8]">
                  {stage.step}
                </span>
              </div>
              <div className="font-winter-mono mt-2.5 text-[11px] font-semibold tracking-wide text-[var(--wh-ink-primary)] uppercase">
                {stage.step} · {stage.role}
              </div>
              <p className="mt-1 text-xs leading-snug text-[var(--wh-ink-secondary)]">
                {stage.description}
              </p>
            </div>
          )
        })}
      </div>

      {/* Subtle Bottom Message */}
      <p className="font-winter-mono text-xs tracking-wide text-[var(--wh-ink-muted)]">
        &ldquo;Every blanket carries a little warmth. Every delivery carries a
        little hope.&rdquo;
      </p>
    </section>
  )
}
