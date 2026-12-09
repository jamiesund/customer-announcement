import { useEffect, useState } from 'react'
import { archiveName, downloadBlob, exportVideo, fileNameFor, saveVideoFile, zipStoredFiles, type ExportPick, type ExportWriter } from '../lib/export'
import type { PreparedLogo } from '../lib/logo'
import type { Format, Settings } from '../lib/types'
import { Modal } from './Modal'

type JobState =
  | { status: 'queued' }
  | { status: 'rendering'; progress: number }
  | { status: 'done'; blob: Blob }
  | { status: 'skipped' }
  | { status: 'error'; message: string }

export function ExportDialog({
  projectName,
  settings,
  logo,
  formats,
  plan,
  signal,
  onClose,
}: {
  projectName: string
  settings: Settings
  logo: PreparedLogo | null
  formats: Format[]
  /** undefined while save prompts are still open. 'download' when this browser has no save picker. */
  plan: ExportPick | 'download' | undefined
  signal?: AbortSignal
  onClose: () => void
}) {
  const [jobs, setJobs] = useState<Record<string, JobState>>(() =>
    Object.fromEntries(formats.map((f) => [f.id, { status: 'queued' } as JobState])),
  )
  const [files, setFiles] = useState<{ blob: Blob; name: string }[]>([])
  const [archive, setArchive] = useState<Blob | null>(null)

  useEffect(() => {
    if (plan === undefined) return
    let cancelled = false
    const snapshot = structuredClone(settings)
    const writers = plan === 'download' ? null : plan.writers
    const queue =
      writers === null
        ? formats.map((format) => ({ format, write: null as ExportWriter['write'] | null }))
        : writers.map((writer) => ({ format: writer.format, write: writer.write }))
    if (writers) {
      const chosen = new Set(writers.map((writer) => writer.format.id))
      const blocked = plan !== 'download' ? plan.blocked : null
      setJobs((current) => {
        const next = { ...current }
        for (const format of formats) {
          if (chosen.has(format.id)) continue
          next[format.id] = blocked ? { status: 'error', message: blocked } : { status: 'skipped' }
        }
        return next
      })
    }

    ;(async () => {
      // Let a strict-mode remount cancel this run before the first encode.
      await Promise.resolve()
      if (cancelled || signal?.aborted) return
      const downloads: { blob: Blob; name: string }[] = []
      for (const item of queue) {
        if (cancelled || signal?.aborted) return
        try {
          setJobs((j) => ({ ...j, [item.format.id]: { status: 'rendering', progress: 0 } }))
          const blob = await exportVideo(
            snapshot,
            logo,
            item.format,
            (progress) => setJobs((j) => ({ ...j, [item.format.id]: { status: 'rendering', progress } })),
            signal,
          )
          if (cancelled || signal?.aborted) return
          if (item.write) await item.write(blob)
          else downloads.push({ blob, name: fileNameFor(projectName, item.format) })
          if (cancelled || signal?.aborted) return
          setJobs((j) => ({ ...j, [item.format.id]: { status: 'done', blob } }))
        } catch (e) {
          if (cancelled || signal?.aborted) return
          setJobs((j) => ({ ...j, [item.format.id]: { status: 'error', message: (e as Error).message || 'Export failed' } }))
        }
      }
      if (cancelled || signal?.aborted || downloads.length === 0) return
      setFiles(downloads)
      // This browser keeps one download. A zip is that one file, with every size inside.
      if (downloads.length === 1) {
        setArchive(null)
        downloadBlob(downloads[0].blob, downloads[0].name)
        return
      }
      const zip = await zipStoredFiles(downloads)
      if (cancelled || signal?.aborted) return
      setArchive(zip)
      downloadBlob(zip, archiveName(projectName))
    })()

    return () => {
      cancelled = true
    }
    // Prompts resolve once, then one video is exported at a time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan])

  const states = Object.values(jobs)
  const finished = states.every((j) => j.status === 'done' || j.status === 'error' || j.status === 'skipped')

  return (
    <Modal
      title="Export videos"
      onClose={onClose}
      width={480}
      footer={
        <>
          {plan === 'download' && formats.length > 1 && !finished && (
            <p className="muted small export-note">Multiple videos will download as a zip file, once completed</p>
          )}
          <div className="export-footer-actions">
            <button className={`button ${finished && files.length <= 1 ? 'primary' : ''}`} onClick={onClose}>
              {finished ? 'Done' : 'Cancel'}
            </button>
            {files.length > 1 && (
              <button
                type="button"
                className="button primary icon-end"
                onClick={() => {
                  if (archive) downloadBlob(archive, archiveName(projectName))
                  else if (files[0]) downloadBlob(files[0].blob, files[0].name)
                }}
              >
                Download all
                <DownloadIcon />
              </button>
            )}
          </div>
        </>
      }
    >
      <ul className="export-list">
        {formats.map((f) => {
          const job = jobs[f.id]
          const ready = job.status === 'done'
          return (
            <li key={f.id} className="export-item">
              <button
                type="button"
                className="export-row"
                disabled={!ready}
                aria-label={ready ? `Download ${f.label}` : undefined}
                onClick={() => {
                  if (job.status !== 'done') return
                  void saveVideoFile(job.blob, fileNameFor(projectName, f)).catch((e: unknown) => {
                    if ((e as DOMException).name === 'AbortError') return
                    setJobs((current) => ({
                      ...current,
                      [f.id]: { status: 'error', message: (e as Error).message || 'Could not save' },
                    }))
                  })
                }}
              >
                <span className="export-mark">
                  {(job.status === 'queued' || job.status === 'rendering') && (
                    <ProgressRing progress={job.status === 'rendering' ? job.progress : 0} />
                  )}
                  {job.status === 'done' && <CheckIcon />}
                </span>
                <div className="export-info">
                  <div className="export-title">{f.label}</div>
                  <div className="muted small">
                    {f.ratio} · {f.width} × {f.height}
                  </div>
                </div>
                {job.status === 'done' && (
                  <span className="export-download-slot">
                    <DownloadIcon />
                  </span>
                )}
                {(job.status === 'skipped' || job.status === 'error') && (
                  <div className="export-status">
                    {job.status === 'skipped' && <span className="muted small">Skipped</span>}
                    {job.status === 'error' && <span className="error small">{job.message}</span>}
                  </div>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </Modal>
  )
}

const RING = 16
const RING_STROKE = 1.5
const RING_R = (RING - RING_STROKE) / 2
const RING_C = 2 * Math.PI * RING_R

function ProgressRing({ progress }: { progress: number }) {
  const amount = Math.min(1, Math.max(0, progress))
  return (
    <svg className="export-ring" viewBox={`0 0 ${RING} ${RING}`} aria-hidden>
      <circle className="export-ring-track" cx={RING / 2} cy={RING / 2} r={RING_R} />
      {amount > 0 && (
        <circle
          className="export-ring-fill"
          cx={RING / 2}
          cy={RING / 2}
          r={RING_R}
          strokeDasharray={RING_C}
          strokeDashoffset={RING_C * (1 - amount)}
        />
      )}
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg className="export-check" viewBox="4.25 6.25 15.5 12.5" fill="none" aria-hidden>
      <path d="M5 13.875L9.2 18L19 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg className="export-download" width="14" height="14" viewBox="2.25 2.25 19.5 19.5" fill="none" aria-hidden>
      <path
        d="M20.25 14.75V18.25C20.25 19.3546 19.3546 20.25 18.25 20.25H5.75C4.64543 20.25 3.75 19.3546 3.75 18.25V14.75M12 15V3.75M12 15L8.5 11.5M12 15L15.5 11.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
