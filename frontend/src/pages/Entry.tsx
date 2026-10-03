import { ChevronDown, ChevronRight, FileUp, HeartPulse, History, Lock, Search, Smartphone, Zap } from 'lucide-react'
import { Link } from 'react-router-dom'
import { LandingDemo } from '../components/LandingDemo'
import { Logo } from '../components/Logo'
import { Reveal } from '../components/Reveal'

const FEATURES = [
  { icon: Zap, title: 'Find in seconds', text: 'One box for Patient ID, name or phone. Results appear as you type, with enough detail to tell namesakes apart.' },
  { icon: History, title: 'The whole story', text: 'Consultations, prescriptions, lab reports and admissions on a single timeline, newest first, filterable in a tap.' },
  { icon: FileUp, title: 'Reports that stay put', text: 'Photograph or upload a report. Files live in private storage and open through short-lived links.' },
  { icon: Smartphone, title: 'Built for the phone', text: 'Big touch targets, bottom sheets and camera upload. The same app grows into a full desktop workspace.' },
  { icon: HeartPulse, title: 'Patients included', text: 'Patients open their own record with a Patient ID: overview, history, reports and prescriptions.' },
  { icon: Lock, title: 'Ready for what’s next', text: 'Accounts, roles, audit logs and NFC/QR health cards slot in without reshaping the data.' },
]

const STEPS = [
  ['1', 'Find', 'Type an ID, name or phone.'],
  ['2', 'Understand', 'Scan the profile and timeline.'],
  ['3', 'Add', 'Log a visit, prescription or report.'],
]

export function Entry() {
  return (
    <div className="min-h-dvh">
      {/* Hero */}
      <header className="relative overflow-hidden bg-gradient-to-b from-brand-50 via-white to-canvas">
        <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5 pb-10 pt-6 sm:px-8">
          <Logo />
          <div className="my-auto grid items-center gap-10 py-10 lg:grid-cols-[1.1fr_1fr]">
            <div className="animate-fade-up">
              <p className="inline-flex items-center gap-2 rounded-full bg-mint-50 px-3 py-1 text-[13px] font-semibold text-mint-700">
                <span className="size-2 rounded-full bg-mint-500" aria-hidden />Digital medical history
              </p>
              <h1 className="mt-4 text-[38px] font-extrabold leading-[1.1] tracking-tight text-slate-900 sm:text-5xl">
                Your health history, <span className="text-brand-600">remembered.</span>
              </h1>
              <p className="mt-4 max-w-md text-[17px] text-slate-600">
                Enter a Patient ID or name and get the complete medical story: organised, searchable and one tap from the original report.
              </p>
            </div>

            <div className="animate-fade-up space-y-4" style={{ animationDelay: '80ms' }}>
              <Link to="/staff" className="group flex min-h-24 items-center gap-4 rounded-2xl bg-brand-700 p-5 text-white shadow-lg shadow-brand-700/20 transition hover:-translate-y-0.5 hover:bg-brand-800">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/15" aria-hidden><Search className="size-6" /></span>
                <span className="flex-1">
                  <span className="block text-lg font-bold uppercase tracking-wide">Find a Patient</span>
                  <span className="block text-[15px] text-brand-100">Hospital / Staff</span>
                </span>
                <ChevronRight className="size-6 opacity-70 transition-transform group-hover:translate-x-1" aria-hidden />
              </Link>
              <Link to="/patient" className="group flex min-h-24 items-center gap-4 rounded-2xl border-2 border-brand-700 bg-white p-5 text-brand-800 shadow-sm transition hover:-translate-y-0.5 hover:bg-brand-50">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-mint-50 text-mint-700" aria-hidden><HeartPulse className="size-6" /></span>
                <span className="flex-1">
                  <span className="block text-lg font-bold uppercase tracking-wide">My Health Record</span>
                  <span className="block text-[15px] text-slate-600">Patient</span>
                </span>
                <ChevronRight className="size-6 opacity-60 transition-transform group-hover:translate-x-1" aria-hidden />
              </Link>
              <p className="text-center text-[13px] text-slate-500">Staff sign in with their work account (or <Link to="/staff/register" className="underline">request one</Link>). Patients confirm with their Patient ID, date of birth and phone. Doctor with a share code? <Link to="/share" className="underline">Open a shared record</Link>.</p>
            </div>
          </div>
          <a href="#demo" className="mx-auto mt-auto inline-flex min-h-11 items-center gap-1 rounded-full px-4 text-sm font-semibold text-brand-700 hover:bg-brand-50">
            See it in action<ChevronDown className="size-4 motion-safe:animate-bounce" aria-hidden />
          </a>
        </div>
      </header>

      {/* Interactive demo */}
      <section id="demo" className="mx-auto max-w-5xl scroll-mt-4 px-5 py-14 sm:px-8">
        <Reveal>
          <h2 className="text-[28px] font-bold text-slate-900">Try it: no sign-in</h2>
          <p className="mt-1 max-w-xl text-[16px] text-slate-600">
            Search the sample patients, open a profile, filter the timeline and tap any event to expand it. This is the real workflow, on made-up data.
          </p>
        </Reveal>
        <Reveal className="mt-6" delay={80}><LandingDemo /></Reveal>
      </section>

      {/* Features */}
      <section className="bg-white py-14">
        <div className="mx-auto max-w-5xl px-5 sm:px-8">
          <Reveal><h2 className="text-[28px] font-bold text-slate-900">Everything supports one loop</h2>
            <p className="mt-1 text-[16px] text-slate-600">Patient ID → Patient → Complete history → Timeline → Record.</p></Reveal>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }, i) => (
              <li key={title}>
                <Reveal delay={i * 60} className="h-full">
                  <div className="h-full rounded-2xl border border-slate-200 bg-canvas p-5 transition hover:-translate-y-0.5 hover:border-brand-200 hover:bg-white hover:shadow-md">
                    <span className="flex size-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700" aria-hidden><Icon className="size-5" /></span>
                    <h3 className="mt-3 text-[17px] font-semibold text-slate-900">{title}</h3>
                    <p className="mt-1 text-[15px] text-slate-600">{text}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Steps + CTA */}
      <section className="mx-auto max-w-5xl px-5 py-14 sm:px-8">
        <ol className="grid gap-4 sm:grid-cols-3">
          {STEPS.map(([n, t, d], i) => (
            <li key={n}>
              <Reveal delay={i * 80}>
                <div className="flex items-start gap-4 rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-700 text-lg font-bold text-white">{n}</span>
                  <div><h3 className="text-[17px] font-semibold text-slate-900">{t}</h3><p className="text-[15px] text-slate-600">{d}</p></div>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
        <Reveal className="mt-10 text-center">
          <Link to="/staff" className="inline-flex min-h-14 items-center gap-2 rounded-xl bg-brand-700 px-8 text-lg font-semibold text-white shadow-lg shadow-brand-700/20 transition hover:-translate-y-0.5 hover:bg-brand-800">
            Staff sign in<ChevronRight className="size-5" aria-hidden />
          </Link>
        </Reveal>
      </section>

      <footer className="border-t border-slate-200 py-8 text-center text-[13px] text-slate-500">
        MEDORY · Your health history, remembered. · <Link to="/privacy" className="underline">Privacy</Link> · <Link to="/terms" className="underline">Terms</Link>
      </footer>
    </div>
  )
}
