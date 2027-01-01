import { Download, Eye, FileText, KeyRound, LogOut, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../components/Logo'
import { RecordDetail } from '../components/RecordDetail'
import { useToast } from '../components/useToast'
import { Badge, Button, Card, FormError, SectionTitle, TextField } from '../components/ui'
import { api, errorMessage } from '../services/api'
import type { SharedView } from '../types'
import { RECORD_LABELS, formatBytes, splitList, timeLeft } from '../utils/format'

/**
 * For a doctor outside the hospital, using a code the patient gave them. No account.
 * The code lives only in memory (never in the URL), so it doesn't end up in history, logs or referrers.
 */
export function SharedRecord() {
  const toast = useToast()
  const [code, setCode] = useState('')
  const [view, setView] = useState<SharedView | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const open = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null)
    try { setView(await api.openShare(code.trim())) } catch (err) { setError(errorMessage(err)) } finally { setBusy(false) }
  }
  const close = () => { setView(null); setCode('') }

  // A download, not a new tab: blob: tabs inherit this page's strict CSP, which can stop the browser's PDF viewer.
  const downloadFile = async (id: number, filename: string) => {
    try {
      const url = URL.createObjectURL(await api.sharedDocument(code.trim(), id))
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) { toast.error(errorMessage(e)) }
  }

  if (!view) {
    return (
      <div className="flex min-h-dvh flex-col items-center px-4 py-8 sm:justify-center">
        <div className="w-full max-w-md animate-fade-up">
          <Link to="/" className="mb-8 inline-block rounded-lg" aria-label="MEDORY home"><Logo /></Link>
          <h1 className="text-[28px] font-bold text-slate-900">Shared health record</h1>
          <p className="mt-1 text-[16px] text-slate-600">For doctors a patient has shared their record with.</p>
          <Card className="mt-6">
            <form onSubmit={open} className="space-y-4">
              <TextField label="Share code" required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX-XXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus
                className="[&_input]:font-mono [&_input]:text-lg [&_input]:tracking-widest" />
              <FormError message={error} />
              <Button type="submit" block loading={busy}><KeyRound className="size-4" aria-hidden />Open record</Button>
            </form>
          </Card>
          <p className="mt-6 flex items-start gap-2 text-[14px] text-slate-600">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-mint-700" aria-hidden />
            Every time a code is used is logged, and the patient sees it. Use the information only for this patient’s care.
          </p>
        </div>
      </div>
    )
  }

  const p = view.patient
  return (
    <div className="mx-auto w-full max-w-4xl px-4 pb-12 pt-5 sm:px-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Logo />
        <Button variant="secondary" className="min-h-11" onClick={close}><LogOut className="size-4" aria-hidden />Close record</Button>
      </header>
      <div role="status" className="mb-5 flex items-start gap-2 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 text-[15px] text-brand-900">
        <Eye className="mt-0.5 size-5 shrink-0" aria-hidden />
        <span>Shared by the patient: {view.record_types.map((t) => RECORD_LABELS[t]).join(', ')}. Access ends {timeLeft(view.expires_at)}. This view is logged.</span>
      </div>

      <Card className="mb-6">
        <h1 className="text-[26px] font-bold text-slate-900">{p.full_name}</h1>
        <p className="text-[16px] text-slate-700">{p.age} years · {p.gender}{p.blood_group ? ` · Blood group ${p.blood_group}` : ''}</p>
        <dl className="mt-4 grid gap-4 sm:grid-cols-3">
          <div><dt className="text-sm font-semibold uppercase tracking-wide text-red-700">Allergies</dt><dd className="mt-0.5 font-semibold text-slate-900">{p.allergies || 'None recorded'}</dd></div>
          <div><dt className="text-sm font-semibold uppercase tracking-wide text-slate-500">Conditions</dt><dd className="mt-0.5 text-slate-900">{p.conditions || 'None recorded'}</dd></div>
          <div><dt className="text-sm font-semibold uppercase tracking-wide text-slate-500">Current medicines</dt>
            <dd className="mt-0.5 text-slate-900">{splitList(p.current_medications).join(', ') || 'None recorded'}</dd></div>
        </dl>
      </Card>

      <SectionTitle>Records <Badge tone="slate">{view.records.length}</Badge></SectionTitle>
      {view.records.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-slate-600">No records of the shared kinds yet.</p>
      ) : (
        <div className="space-y-8">
          {view.records.map((r) => (
            <RecordDetail key={r.id} record={r} renderFiles={(docs) => (
              <ul className="space-y-2">
                {docs.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2">
                    <span className="flex min-w-0 items-center gap-2"><FileText className="size-4 shrink-0 text-slate-500" aria-hidden />
                      <span className="truncate font-medium">{d.document_name}</span><span className="shrink-0 text-[13px] text-slate-500">{formatBytes(d.file_size)}</span></span>
                    <Button variant="secondary" className="min-h-10 px-3" onClick={() => downloadFile(d.id, d.original_filename)}>
                      <Download className="size-4" aria-hidden />Download
                    </Button>
                  </li>
                ))}
              </ul>
            )} />
          ))}
        </div>
      )}
    </div>
  )
}
