import { Download, ExternalLink, Eye, FileImage, FileText, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useAsync } from '../hooks/useAsync'
import { api, errorMessage } from '../services/api'
import type { DocumentMeta } from '../types'
import { formatBytes, mediumDate, mimeLabel } from '../utils/format'
import { BottomSheet, ConfirmDialog } from './BottomSheet'
import { ErrorState } from './EmptyState'
import { Skeleton } from './LoadingSkeleton'
import { useToast } from './Toast'
import { Button } from './ui'

/** Fetches a short-lived signed URL, then previews the file. */
function ViewerBody({ documentId }: { documentId: number }) {
  const { data, error, loading, reload } = useAsync(() => api.getDocument(documentId), [documentId])
  if (loading) return <Skeleton className="h-80 w-full" />
  if (error || !data) return <ErrorState error={error} onRetry={reload} title="Couldn't open document" />

  const isImage = data.mime_type.startsWith('image/')
  return (
    <div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
        {isImage ? (
          <img src={data.view_url} alt={data.document_name} className="mx-auto max-h-[65dvh] w-auto object-contain" />
        ) : (
          <iframe src={data.view_url} title={data.document_name} className="h-[65dvh] w-full" />
        )}
      </div>
      <p className="mt-2 text-[13px] text-slate-600">
        {data.original_filename} · {formatBytes(data.file_size)}. This link expires in {Math.round(data.expires_in / 60)} minutes.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <a
          href={data.view_url} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 font-semibold text-brand-800 hover:bg-slate-50"
        >
          <ExternalLink className="size-4" aria-hidden />Open in new tab
        </a>
        <a
          href={data.download_url} download={data.original_filename}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 font-semibold text-white hover:bg-brand-800"
        >
          <Download className="size-4" aria-hidden />Download
        </a>
      </div>
    </div>
  )
}

interface ListProps {
  documents: DocumentMeta[]
  /** Staff can delete attachments. */
  canDelete?: boolean
  onChanged?: () => void
  viewLabel?: string
}

export function DocumentList({ documents, canDelete, onChanged, viewLabel = 'View' }: ListProps) {
  const toast = useToast()
  const [viewing, setViewing] = useState<DocumentMeta | null>(null)
  const [deleting, setDeleting] = useState<DocumentMeta | null>(null)
  const [busy, setBusy] = useState(false)

  const download = async (doc: DocumentMeta) => {
    try {
      const access = await api.getDocument(doc.id)
      const a = document.createElement('a')
      a.href = access.download_url
      a.download = doc.original_filename
      a.rel = 'noopener'
      document.body.appendChild(a)
      a.click()
      a.remove()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      await api.deleteDocument(deleting.id)
      toast.success('Document deleted.')
      setDeleting(null)
      onChanged?.()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <ul className="space-y-2">
        {documents.map((doc) => {
          const Icon = doc.mime_type.startsWith('image/') ? FileImage : FileText
          return (
            <li key={doc.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700" aria-hidden>
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-semibold text-slate-900">{doc.document_name}</p>
                  <p className="text-[13px] text-slate-600">{mediumDate(doc.created_at)} · {mimeLabel(doc.mime_type)} · {formatBytes(doc.file_size)}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="secondary" className="min-h-11 flex-1" onClick={() => setViewing(doc)}>
                  <Eye className="size-4" aria-hidden />{viewLabel}
                </Button>
                <Button variant="secondary" className="min-h-11 flex-1" onClick={() => download(doc)}>
                  <Download className="size-4" aria-hidden />Download
                </Button>
                {canDelete && (
                  <Button variant="ghost" className="min-h-11 text-red-700 hover:bg-red-50" onClick={() => setDeleting(doc)} aria-label={`Delete ${doc.document_name}`}>
                    <Trash2 className="size-4" aria-hidden />Delete
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <BottomSheet open={!!viewing} onClose={() => setViewing(null)} title={viewing?.document_name ?? 'Document'} wide>
        {viewing && <ViewerBody documentId={viewing.id} />}
      </BottomSheet>
      <ConfirmDialog
        open={!!deleting} title="Delete document?" loading={busy}
        message="The file will be permanently removed from this patient's record."
        onCancel={() => setDeleting(null)} onConfirm={remove}
      />
    </>
  )
}
