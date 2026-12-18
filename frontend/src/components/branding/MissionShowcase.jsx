import { useState } from 'react'
import {
  Building2,
  Flame,
  HandHeart,
  Heart,
  ShieldCheck,
  Snowflake,
  Truck,
} from 'lucide-react'
import reliefHeroImg from '../../assets/relief-hero.jpg'
import { SnowWallOverlay } from '../effects/SnowWallOverlay'

const JOURNEY_STAGES = [
  {
    step: '01',
    role: 'DONOR',
    description: 'Gives winter essentials.',
    icon: HandHeart,
    iconStyle: 'bg-[#F5B85B]/15 text-[#F5B85B] border-[#F5B85B]/30',
  },
  {
    step: '02',
    role: 'NGO / SHELTER',
    description: 'Connects donations with urgent needs.',
    icon: Building2,
    iconStyle: 'bg-[#8057D6]/25 text-[#D8B4FE] border-[#8057D6]/40',
  },
  {
    step: '03',
    role: 'VOLUNTEER',
    description: 'Delivers essentials to people who need them.',
    icon: Truck,
    iconStyle: 'bg-sky-400/15 text-sky-300 border-sky-400/30',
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

export function BrandMark({ size = 'md', dark = false }) {
  const iconBox = size === 'sm' ? 'h-9 w-9 rounded-xl' : 'h-10 w-10 rounded-xl'

  return (
    <div className="flex items-center gap-3">
      <div
        className={`${iconBox} relative flex items-center justify-center bg-gradient-to-br from-[#8057D6] via-indigo-600 to-[#101827] text-white shadow-lg shadow-[#8057D6]/30`}
      >
        <Snowflake className="h-5 w-5 text-[#F8F9FC]" />
        <span className="absolute -right-1 -bottom-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#F5B85B] text-[9px] font-bold text-[#101827] ring-2 ring-[#101827]">
          +
        </span>
      </div>
      <div className="leading-tight">
        <div
          className={`text-lg font-bold tracking-tight ${
            dark ? 'text-[#F8F9FC]' : 'text-[#101827]'
          }`}
        >
          Blanket Run
        </div>
        <div
          className={`text-[10px] font-semibold tracking-[0.2em] uppercase ${
            dark ? 'text-[#F5B85B]' : 'text-slate-500'
          }`}
        >
          Winter Relief Network
        </div>
      </div>
    </div>
  )
}

export function MissionShowcase() {
  const [snowEnabled, setSnowEnabled] = useState(true)

  const handleToggleSnow = () => {
    setSnowEnabled((prev) => {
      const next = !prev
      window.dispatchEvent(
        new CustomEvent('blanketrun:snow-toggle', { detail: { enabled: next } }),
      )
      return next
    })
  }

  return (
    <div
      className="relative flex h-full w-full flex-col justify-between overflow-hidden p-6 text-[#F8F9FC] xl:p-8"
      style={{
        background:
          'radial-gradient(circle at 18% 18%, rgba(128, 87, 214, 0.42) 0%, rgba(16, 24, 39, 0) 52%), radial-gradient(circle at 88% 82%, rgba(245, 184, 91, 0.16) 0%, rgba(16, 24, 39, 0) 48%), linear-gradient(145deg, #101827 0%, #1B153B 55%, #2D1854 100%)',
      }}
    >
      {/* Subtle decorative winter & sky accents */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="animate-float-slow absolute top-14 right-12 text-white/10">
          <Snowflake className="h-7 w-7" />
        </div>
        <div className="animate-float-delayed absolute bottom-24 left-10 text-[#F5B85B]/15">
          <Snowflake className="h-5 w-5" />
        </div>
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, #F8F9FC 1px, transparent 0)',
            backgroundSize: '28px 28px',
          }}
        />
      </div>

      {/* Top Brand Header */}
      <div className="relative z-10 flex items-center justify-between">
        <BrandMark dark />
        <span className="hidden items-center gap-1.5 rounded-full border border-[#8057D6]/40 bg-[#8057D6]/15 px-3 py-1 text-[11px] font-medium text-[#E9D8FD] backdrop-blur-sm xl:inline-flex">
          <Snowflake className="h-3.5 w-3.5 text-[#F5B85B]" />
          Winter Relief Network
        </span>
      </div>

      {/* Center Hero Headline + Split Artwork & Impact Panel + Stages */}
      <div className="relative z-10 flex flex-1 flex-col justify-center py-3">
        <h1 className="max-w-xl text-2xl font-bold tracking-tight text-[#F8F9FC] lg:text-[1.85rem] lg:leading-[1.15] xl:text-[2.15rem]">
          One act of kindness.
          <span className="block text-[#F5B85B]">A warmer tomorrow.</span>
        </h1>

        <p className="mt-2 max-w-xl text-xs leading-relaxed text-slate-300 xl:text-sm">
          From a donor&apos;s hands to a shelter&apos;s doorstep, every
          contribution travels with a purpose.
        </p>

        {/* Illustration on Far Left + Impact Panel on Right (covered by interactive snow layer) */}
        <div className="relative mt-4 grid grid-cols-1 items-center gap-4 rounded-2xl md:grid-cols-12">
          <SnowWallOverlay
            snowEnabled={snowEnabled}
            onToggleSnow={handleToggleSnow}
          />
          {/* Far-left Illustration (frameless, object-contain) */}
          <div className="relative flex items-center justify-start md:col-span-6">
            <div className="pointer-events-none absolute -inset-3 rounded-full bg-gradient-to-tr from-[#8057D6]/30 via-fuchsia-500/15 to-[#F5B85B]/20 blur-2xl" />
            <img
              src={reliefHeroImg}
              alt="Winter relief coordination illustration showing volunteers loading a relief truck and delivering essentials to families"
              className="relative h-auto max-h-[225px] w-full rounded-2xl object-contain object-left xl:max-h-[250px]"
            />
          </div>

          {/* Right-side Stylish Impact Panel */}
          <div className="rounded-2xl border border-white/12 bg-[#101827]/70 p-4 shadow-xl shadow-black/25 backdrop-blur-md md:col-span-6 xl:p-5">
            <h2 className="text-base font-bold tracking-tight text-[#F8F9FC] xl:text-lg">
              More than just a blanket.
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              &ldquo;It&apos;s a little comfort when someone needs it
              most.&rdquo;
            </p>

            <div className="mt-3.5 space-y-2.5">
              {IMPACT_PILLARS.map((pillar) => {
                const Icon = pillar.icon
                return (
                  <div
                    key={pillar.title}
                    className="flex items-center gap-3 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 transition-colors hover:border-[#F5B85B]/35"
                  >
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#F5B85B]/30 bg-[#F5B85B]/15 text-[#F5B85B]">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 text-xs leading-snug">
                      <span className="font-semibold text-[#F5B85B]">
                        {pillar.title}
                      </span>
                      <span className="text-slate-300">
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
        <div className="mt-4 grid w-full grid-cols-3 gap-2">
          {JOURNEY_STAGES.map((stage) => {
            const Icon = stage.icon
            return (
              <div
                key={stage.step}
                className="rounded-xl border border-white/10 bg-[#101827]/65 p-2.5 backdrop-blur-md transition-colors hover:border-[#8057D6]/45"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-lg border ${stage.iconStyle}`}
                  >
                    <Icon className="h-3 w-3" />
                  </span>
                  <span className="text-[10px] font-bold tracking-wider text-[#F5B85B]">
                    {stage.step}
                  </span>
                </div>
                <div className="mt-1.5 text-[10.5px] font-bold tracking-wide text-[#F8F9FC]">
                  {stage.step} – {stage.role}
                </div>
                <p className="mt-0.5 text-[10.5px] leading-snug text-slate-300">
                  {stage.description}
                </p>
              </div>
            )
          })}
        </div>
      </div>

      {/* Bottom Subtle Message */}
      <div className="relative z-10 border-t border-white/10 pt-3 text-center text-[11px] font-medium tracking-wide text-slate-300">
        &ldquo;Every blanket carries a little warmth. Every delivery carries a
        little hope.&rdquo;
      </div>
    </div>
  )
}
