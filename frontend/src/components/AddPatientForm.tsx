import { useState } from 'react'
import type { FormEvent } from 'react'
import { errorMessage } from '../services/api'
import type { Gender, Patient, PatientInput } from '../types'
import { BLOOD_GROUPS, todayISO } from '../utils/format'
import { SaveButton } from './SaveButton'
import type { SavePhase } from './SaveButton'
import { Card, FormError, SelectField, TextArea, TextField } from './ui'

interface Props {
  initial?: Patient
  submitLabel: string
  onSubmit: (values: PatientInput, consent: boolean) => Promise<void>
  /** False when the viewer can't see this patient's clinical data: those fields are hidden (the server ignores them). */
  clinical?: boolean
}

const PHONE = /^\+?\d{7,15}$/
const cleanPhone = (v: string) => v.replace(/[\s\-().]/g, '')
const nullable = (v: string) => v.trim() || null

/** Used for both "New Patient" and editing an existing profile. */
export function AddPatientForm({ initial, submitLabel, onSubmit, clinical = true }: Props) {
  const [v, setV] = useState({
    full_name: initial?.full_name ?? '',
    date_of_birth: initial?.date_of_birth ?? '',
    gender: (initial?.gender ?? '') as Gender | '',
    phone: initial?.phone ?? '',
    blood_group: initial?.blood_group ?? '',
    allergies: initial?.allergies ?? '',
    conditions: initial?.conditions ?? '',
    current_medications: initial?.current_medications ?? '',
    address: initial?.address ?? '',
    emergency_contact_name: initial?.emergency_contact_name ?? '',
    emergency_contact_phone: initial?.emergency_contact_phone ?? '',
    abha_number: initial?.abha_number ?? '',
    abha_address: initial?.abha_address ?? '',
  })
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [phase, setPhase] = useState<SavePhase>('idle')

  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((cur) => ({ ...cur, [k]: e.target.value }))

  const validate = () => {
    const e: Record<string, string> = {}
    if (v.full_name.trim().length < 2) e.full_name = 'Enter the patient’s full name.'
    if (!v.date_of_birth) e.date_of_birth = 'Enter the date of birth.'
    else if (v.date_of_birth > todayISO()) e.date_of_birth = 'Date of birth cannot be in the future.'
    if (!v.gender) e.gender = 'Select a gender.'
    if (!PHONE.test(cleanPhone(v.phone))) e.phone = 'Enter a valid phone number (7–15 digits).'
    if (v.emergency_contact_phone.trim() && !PHONE.test(cleanPhone(v.emergency_contact_phone)))
      e.emergency_contact_phone = 'Enter a valid phone number (7–15 digits).'
    if (v.abha_number.trim() && !/^\d{14}$/.test(v.abha_number.replace(/[\s-]/g, '')))
      e.abha_number = 'ABHA number has 14 digits (XX-XXXX-XXXX-XXXX).'
    if (v.abha_address.trim() && !/^[a-z0-9][a-z0-9._]{2,31}@[a-z]{2,10}$/i.test(v.abha_address.trim()))
      e.abha_address = 'ABHA address looks like name@abdm.'
    if (!initial && !consent) e.consent = 'Confirm the patient has been informed and agrees.'
    setErrors(e)
    return Object.keys(e).length === 0
  }

  const submit = async (ev: FormEvent) => {
    ev.preventDefault()
    setFormError(null)
    if (!validate()) {
      setFormError('Please fix the highlighted fields.')
      return
    }
    setPhase('saving')
    try {
      await onSubmit({
        full_name: v.full_name.trim(),
        date_of_birth: v.date_of_birth,
        gender: v.gender as Gender,
        phone: cleanPhone(v.phone),
        blood_group: v.blood_group || null,
        address: nullable(v.address),
        emergency_contact_name: nullable(v.emergency_contact_name),
        emergency_contact_phone: v.emergency_contact_phone.trim() ? cleanPhone(v.emergency_contact_phone) : null,
        allergies: nullable(v.allergies),
        conditions: nullable(v.conditions),
        current_medications: nullable(v.current_medications),
        abha_number: nullable(v.abha_number),
        abha_address: nullable(v.abha_address),
      }, consent)
      setPhase('saved')
    } catch (err) {
      setFormError(errorMessage(err))
      setPhase('idle')
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5 pb-24 lg:pb-0">
      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Personal Information</h2>
        <TextField label="Full Name" required value={v.full_name} onChange={set('full_name')} error={errors.full_name} autoComplete="off" autoFocus={!initial} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Date of Birth" type="date" required max={todayISO()} value={v.date_of_birth} onChange={set('date_of_birth')} error={errors.date_of_birth} />
          <SelectField label="Gender" required value={v.gender} onChange={set('gender')} error={errors.gender}>
            <option value="">Select…</option>
            <option>Male</option><option>Female</option><option>Other</option>
          </SelectField>
        </div>
        <TextField label="Phone Number" type="tel" inputMode="tel" required value={v.phone} onChange={set('phone')} error={errors.phone} hint="Used to find this patient later." autoComplete="off" />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="ABHA number" inputMode="numeric" value={v.abha_number} onChange={set('abha_number')} error={errors.abha_number}
            placeholder="XX-XXXX-XXXX-XXXX" autoComplete="off" hint="Ayushman Bharat Health Account (optional)." className="[&_input]:font-mono" />
          <TextField label="ABHA address" value={v.abha_address} onChange={set('abha_address')} error={errors.abha_address}
            placeholder="name@abdm" autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </div>
      </Card>

      {clinical && <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Medical Information</h2>
        <SelectField label="Blood Group" value={v.blood_group} onChange={set('blood_group')}>
          <option value="">Not recorded</option>
          {BLOOD_GROUPS.map((g) => <option key={g}>{g}</option>)}
        </SelectField>
        <TextArea label="Allergies" value={v.allergies} onChange={set('allergies')} hint="Leave blank if none known." rows={2} />
        <TextArea label="Existing Conditions" value={v.conditions} onChange={set('conditions')} rows={2} />
        <TextArea label="Current Medications" value={v.current_medications} onChange={set('current_medications')} hint="One per line." rows={3} />
      </Card>}

      <Card className="space-y-4">
        <h2 className="text-lg font-semibold">Contact</h2>
        <TextArea label="Address" value={v.address} onChange={set('address')} rows={2} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Emergency Contact Name" value={v.emergency_contact_name} onChange={set('emergency_contact_name')} autoComplete="off" />
          <TextField label="Emergency Contact Number" type="tel" inputMode="tel" value={v.emergency_contact_phone} onChange={set('emergency_contact_phone')} error={errors.emergency_contact_phone} autoComplete="off" />
        </div>
      </Card>

      {!initial && (
        <Card className={errors.consent ? 'border-red-600' : ''}>
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 shrink-0" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-invalid={!!errors.consent} />
            <span className="text-[15px] text-slate-800">
              <strong>Consent recorded.</strong> The patient has been told what information is kept, who can see it and how to ask for a copy or correction (<a href="/privacy" target="_blank" rel="noopener" className="font-semibold text-brand-700 underline">privacy policy</a>), and agrees to their record being kept.
            </span>
          </label>
          {errors.consent && <p role="alert" className="mt-2 text-[13px] font-medium text-red-700">{errors.consent}</p>}
        </Card>
      )}
      <FormError message={formError} />
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
        <div className="mx-auto max-w-2xl lg:max-w-none">
          <SaveButton phase={phase} label={submitLabel} />
        </div>
      </div>
    </form>
  )
}
