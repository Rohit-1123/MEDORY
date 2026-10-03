import { AlertTriangle, Check, Copy, Droplet, HeartPulse, Pill } from 'lucide-react'
import { useState } from 'react'
import type { PatientDetail } from '../types'
import { longDate, splitList } from '../utils/format'
import { Card } from './ui'

function CopyId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(id)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        } catch {
          /* clipboard blocked: the ID is still visible and selectable */
        }
      }}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 font-mono text-[15px] font-semibold text-brand-700 hover:bg-brand-50"
      aria-label={`Patient ID ${id}. Copy`}
    >
      {id}
      {copied ? <Check className="size-4 text-green-700" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span className="sr-only">{copied ? 'Copied' : 'Copy'}</span>
    </button>
  )
}

export function PatientOverview({ patient, variant = 'staff', showClinical = true }: { patient: PatientDetail; variant?: 'staff' | 'patient'; showClinical?: boolean }) {
  const meds = splitList(patient.current_medications)
  const allergies = patient.allergies?.trim()
  const conditions = patient.conditions?.trim()

  return (
    <div className="grid gap-4 md:grid-cols-2 md:items-start xl:grid-cols-1">
      <Card>
        <h1 className="text-[26px] font-bold leading-tight text-slate-900">{patient.full_name}</h1>
        <div className="-ml-2 mt-0.5"><CopyId id={patient.patient_id} /></div>
        <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[15px] text-slate-700">
          <div className="flex gap-1.5"><dt className="text-slate-500">Age:</dt><dd className="font-medium">{patient.age}</dd></div>
          <div className="flex gap-1.5"><dt className="text-slate-500">Gender:</dt><dd className="font-medium">{patient.gender}</dd></div>
          <div className="flex items-center gap-1.5">
            <dt className="text-slate-500">Blood Group:</dt>
            <dd className="inline-flex items-center gap-1 font-medium">
              <Droplet className="size-4 text-red-700" aria-hidden />{showClinical ? patient.blood_group ?? 'Not recorded' : 'Restricted'}
            </dd>
          </div>
        </dl>
        {variant === 'staff' && (
          <dl className="mt-3 grid gap-1 border-t border-slate-100 pt-3 text-[14px] text-slate-700">
            <div className="flex gap-1.5"><dt className="text-slate-500">Phone:</dt><dd className="font-medium">{patient.phone}</dd></div>
            <div className="flex gap-1.5"><dt className="text-slate-500">Born:</dt><dd className="font-medium">{longDate(patient.date_of_birth)}</dd></div>
            {patient.abha_number && (
              <div className="flex gap-1.5"><dt className="text-slate-500">ABHA:</dt>
                {/* Masked on screen (shoulder-surfing); the full number is in Edit. */}
                <dd className="font-mono font-medium">XX-XXXX-XXXX-{patient.abha_number.slice(-4)}{patient.abha_address && <span className="font-sans text-slate-500"> · {patient.abha_address}</span>}</dd>
              </div>
            )}
            {patient.address && <div className="flex gap-1.5"><dt className="shrink-0 text-slate-500">Address:</dt><dd className="font-medium">{patient.address}</dd></div>}
            {patient.emergency_contact_name && (
              <div className="flex gap-1.5">
                <dt className="shrink-0 text-slate-500">Emergency:</dt>
                <dd className="font-medium">{patient.emergency_contact_name}{patient.emergency_contact_phone && ` · ${patient.emergency_contact_phone}`}</dd>
              </div>
            )}
          </dl>
        )}
      </Card>

      {showClinical && <Card>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Important Information</h2>
        <div className="space-y-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
              <AlertTriangle className={`size-4 ${allergies ? 'text-red-700' : 'text-slate-400'}`} aria-hidden />
              Allergies
            </h3>
            {allergies ? (
              <p className="mt-1 rounded-lg bg-red-50 px-3 py-2 text-[16px] font-semibold text-red-900">{allergies}</p>
            ) : (
              <p className="mt-1 text-[16px] text-slate-700">None recorded</p>
            )}
          </div>
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
              <HeartPulse className="size-4 text-slate-400" aria-hidden />Current Conditions
            </h3>
            <p className="mt-1 whitespace-pre-line text-[16px] font-medium text-slate-900">{conditions || <span className="font-normal text-slate-700">None recorded</span>}</p>
          </div>
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
              <Pill className="size-4 text-slate-400" aria-hidden />Current Medication
            </h3>
            {meds.length ? (
              <>
                <p className="mt-1 text-[16px] font-medium text-slate-900">
                  {meds.length} active {meds.length === 1 ? 'medication' : 'medications'}
                </p>
                <ul className="mt-1 list-inside list-disc text-[15px] text-slate-700">
                  {meds.map((m) => <li key={m}>{m}</li>)}
                </ul>
              </>
            ) : (
              <p className="mt-1 text-[16px] text-slate-700">None recorded</p>
            )}
          </div>
        </div>
      </Card>}
    </div>
  )
}
