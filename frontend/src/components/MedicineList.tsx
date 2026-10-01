import type { Medicine } from '../types'

export function MedicineList({ medicines }: { medicines: Medicine[] }) {
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
      {medicines.map((m, i) => (
        <li key={m.id ?? i} className="p-4">
          <p className="text-[17px] font-semibold text-slate-900">{m.name}</p>
          <p className="mt-0.5 text-[16px] font-medium text-brand-800">{m.dosage}</p>
          <dl className="mt-1.5 flex flex-wrap gap-x-5 gap-y-0.5 text-[15px] text-slate-700">
            {m.frequency && <div className="flex gap-1.5"><dt className="sr-only">Frequency</dt><dd>{m.frequency}</dd></div>}
            {m.duration && <div className="flex gap-1.5"><dt className="sr-only">Duration</dt><dd>{m.duration}</dd></div>}
            {m.instructions && <div className="flex gap-1.5"><dt className="sr-only">Instructions</dt><dd>{m.instructions}</dd></div>}
          </dl>
        </li>
      ))}
    </ul>
  )
}
