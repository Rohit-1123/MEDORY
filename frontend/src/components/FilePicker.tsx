import { Camera, FileText, Image as ImageIcon, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { formatBytes } from '../utils/format'
import { Button } from './ui'

export const MAX_UPLOAD_MB = 20
const ALLOWED = ['application/pdf', 'image/jpeg', 'image/png']

/** Returns an error message, or null when the file is acceptable (server re-validates by content). */
export function checkFile(file: File): string | null {
  if (!ALLOWED.includes(file.type)) return 'Only PDF, JPG, JPEG and PNG files are supported.'
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `File is larger than ${MAX_UPLOAD_MB} MB.`
  if (file.size === 0) return 'That file is empty.'
  return null
}

interface Props {
  file: File | null
  onChange: (file: File | null) => void
  error?: string
  required?: boolean
  label?: string
}

export function FilePicker({ file, onChange, error, required, label = 'Upload Report' }: Props) {
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const pick = (f: File | undefined) => {
    if (!f) return
    const problem = checkFile(f)
    setLocalError(problem)
    if (!problem) onChange(f)
  }
  const shownError = localError ?? error

  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-slate-800">
        {label}{required && <span className="text-red-700" aria-hidden> *</span>}
      </legend>
      {file ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-300 bg-slate-50 p-3">
          <FileText className="size-6 shrink-0 text-brand-700" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-slate-900">{file.name}</p>
            <p className="text-[13px] text-slate-600">{formatBytes(file.size)}</p>
          </div>
          <button type="button" onClick={() => { onChange(null); setLocalError(null) }} aria-label="Remove file" className="flex size-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-200">
            <X className="size-5" />
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <Button type="button" variant="secondary" className="flex-col gap-1 px-2 py-3 text-sm" onClick={() => camera.current?.click()}>
            <Camera className="size-5" aria-hidden />Camera
          </Button>
          <Button type="button" variant="secondary" className="flex-col gap-1 px-2 py-3 text-sm" onClick={() => gallery.current?.click()}>
            <ImageIcon className="size-5" aria-hidden />Gallery
          </Button>
          <Button type="button" variant="secondary" className="flex-col gap-1 px-2 py-3 text-sm" onClick={() => files.current?.click()}>
            <FileText className="size-5" aria-hidden />Files
          </Button>
        </div>
      )}
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={gallery} type="file" accept="image/jpeg,image/png" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={files} type="file" accept="application/pdf,image/jpeg,image/png" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <p className="mt-1 text-[13px] text-slate-600">PDF, JPG or PNG · up to {MAX_UPLOAD_MB} MB</p>
      {shownError && <p role="alert" className="mt-1 text-[13px] font-medium text-red-700">{shownError}</p>}
    </fieldset>
  )
}
