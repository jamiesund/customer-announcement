import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Modal } from '../components/Modal'
import { NewProjectDialog } from '../components/NewProjectDialog'
import { TldrawMark } from '../components/TldrawLogo'
import { deleteProject, duplicateProject, getLogo, listProjects, updateProject } from '../lib/db'
import { prepareLogo, type PreparedLogo } from '../lib/logo'
import { renderFrame, rollArrowSeed } from '../lib/render'
import { LOOP_SECONDS, type ProjectRecord } from '../lib/types'

export function Dashboard() {
  const [projects, setProjects] = useState<ProjectRecord[] | null>(null)
  const [creating, setCreating] = useState(false)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  const refresh = useCallback(() => {
    listProjects().then(setProjects)
  }, [])

  useEffect(refresh, [refresh])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!projects || !q) return projects
    return projects.filter((p) => p.name.toLowerCase().includes(q))
  }, [projects, query])

  return (
    <div className="dashboard">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="topbar-left">
            <TldrawMark />
            <div className="brand">Logo Loops</div>
          </div>
          <div className="topbar-actions">
            {projects && projects.length > 0 && (
              <div className={`search ${searchOpen || query ? 'open' : ''}`}>
                <button
                  type="button"
                  className="search-icon"
                  onClick={() => {
                    setSearchOpen(true)
                    searchRef.current?.focus()
                  }}
                >
                  <SearchIcon />
                  <span className="search-label">Search</span>
                </button>
                <input
                  ref={searchRef}
                  type="search"
                  placeholder="Search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => {
                    if (!query) setSearchOpen(false)
                  }}
                />
              </div>
            )}
            <button className="button primary" onClick={() => setCreating(true)}>
              New
              <PlusIcon />
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard-main">
        {projects === null ? null : projects.length === 0 ? (
          <div className="empty">
            <h2>No videos yet</h2>
            <p>Upload a customer's logo and turn it into an 8-second looping video for social.</p>
            <button className="button primary" onClick={() => setCreating(true)}>
              Create your first video
            </button>
          </div>
        ) : (
          <div className="grid">
            <button className="card new-card" aria-label="New video" onClick={() => setCreating(true)}>
              <span className="new-card-plus" aria-hidden>
                +
              </span>
            </button>
            {filtered!.map((p) => (
              <ProjectCard key={p.id} project={p} onChange={refresh} />
            ))}
          </div>
        )}
      </main>

      {creating && <NewProjectDialog onClose={() => setCreating(false)} />}
    </div>
  )
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M7 2.5v9M2.5 7h9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <circle cx="6" cy="6" r="4.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M9.2 9.2L12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function ProjectCard({ project, onChange }: { project: ProjectRecord; onChange: () => void }) {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [playing, setPlaying] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const progressRef = useRef<HTMLSpanElement>(null)
  const logoRef = useRef<PreparedLogo | null | undefined>(undefined)

  useEffect(() => {
    if (!project.thumbnail) return
    const url = URL.createObjectURL(project.thumbnail)
    setThumbUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [project.thumbnail])

  useEffect(() => {
    if (!menuOpen) return
    const close = () => setMenuOpen(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menuOpen])

  useEffect(() => {
    if (!playing || !thumbUrl) return
    let cancelled = false
    let raf = 0
    const start = async () => {
      if (logoRef.current === undefined) {
        try {
          const blob = await getLogo(project.id)
          logoRef.current = blob ? await prepareLogo(blob) : null
        } catch {
          logoRef.current = null
        }
      }
      if (cancelled) return
      const canvas = canvasRef.current
      if (!canvas) return
      const width = 640
      const height = 360
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      let last = performance.now()
      let time = 0
      let seed = rollArrowSeed()
      const tick = (now: number) => {
        if (cancelled) return
        const dt = Math.min((now - last) / 1000, 0.1)
        last = now
        const prev = time
        time = (time + dt) % LOOP_SECONDS
        if (progressRef.current) progressRef.current.style.transform = `scaleX(${time / LOOP_SECONDS})`
        if (project.settings.style === 'arrows' && time < prev) seed = rollArrowSeed()
        ctx.setTransform(width / 1920, 0, 0, height / 1080, 0, 0)
        renderFrame(ctx, 1920, 1080, time / LOOP_SECONDS, project.settings, logoRef.current ?? null, seed)
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
    }
    start()
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      if (progressRef.current) progressRef.current.style.transform = 'scaleX(0)'
    }
  }, [playing, thumbUrl, project.id, project.settings])

  return (
    <div
      className="card project-card"
      onMouseEnter={() => setPlaying(true)}
      onMouseLeave={() => setPlaying(false)}
    >
      <Link to={`/p/${project.id}`} className="card-link">
        <div className="thumb" style={{ background: project.settings.bgColor }}>
          {thumbUrl ? <img src={thumbUrl} alt="" /> : <span className="thumb-empty">No logo yet</span>}
          {thumbUrl && <canvas ref={canvasRef} className={`thumb-live ${playing ? 'playing' : ''}`} />}
        </div>
        <div className="card-meta">
          <div className="card-progress" aria-hidden>
            <span ref={progressRef} />
          </div>
          <div className="card-title" title={project.name}>
            {project.name}
          </div>
          <div className="card-sub">{formatDate(project.updatedAt)}</div>
        </div>
      </Link>
      <div className="card-menu">
        <button
          className="icon-button"
          aria-label="More actions"
          onClick={(e) => {
            e.stopPropagation()
            setMenuOpen((v) => !v)
          }}
        >
          ⋯
        </button>
        {menuOpen && (
          <div className="menu" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => {
                setMenuOpen(false)
                setRenaming(true)
              }}
            >
              Rename
            </button>
            <button
              onClick={async () => {
                setMenuOpen(false)
                await duplicateProject(project.id)
                onChange()
              }}
            >
              Duplicate
            </button>
            <button
              className="danger"
              onClick={() => {
                setMenuOpen(false)
                setConfirmingDelete(true)
              }}
            >
              Delete
            </button>
          </div>
        )}
      </div>
      {renaming && (
        <RenameDialog
          initialName={project.name}
          onClose={() => setRenaming(false)}
          onSave={async (name) => {
            await updateProject(project.id, { name: name.trim() || 'Untitled' })
            setRenaming(false)
            onChange()
          }}
        />
      )}
      {confirmingDelete && (
        <DeleteDialog
          name={project.name}
          onClose={() => setConfirmingDelete(false)}
          onConfirm={async () => {
            await deleteProject(project.id)
            setConfirmingDelete(false)
            onChange()
          }}
        />
      )}
    </div>
  )
}

function RenameDialog({
  initialName,
  onClose,
  onSave,
}: {
  initialName: string
  onClose: () => void
  onSave: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(initialName)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.select()
  }, [])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await onSave(name)
    } catch {
      setBusy(false)
    }
  }

  return (
    <Modal title="Rename video" onClose={onClose} width={360}>
      <form onSubmit={submit}>
        <label className="field">
          <span className="field-label">Name</span>
          <input
            ref={inputRef}
            className="input"
            autoFocus
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  )
}

function DeleteDialog({
  name,
  onClose,
  onConfirm,
}: {
  name: string
  onClose: () => void
  onConfirm: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)

  async function confirm() {
    if (busy) return
    setBusy(true)
    try {
      await onConfirm()
    } catch {
      setBusy(false)
    }
  }

  return (
    <Modal title="Delete video" onClose={onClose} width={360}>
      <p>Delete “{name}”? This can't be undone.</p>
      <div className="modal-actions">
        <button type="button" className="button" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="button danger" onClick={confirm} disabled={busy} autoFocus>
          Delete
        </button>
      </div>
    </Modal>
  )
}

function formatDate(ts: number): string {
  const diff = Date.now() - ts
  const minute = 60_000
  if (diff < minute) return 'just now'
  if (diff < 60 * minute) return `${Math.floor(diff / minute)}m ago`
  if (diff < 24 * 60 * minute) return `${Math.floor(diff / (60 * minute))}h ago`
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}
