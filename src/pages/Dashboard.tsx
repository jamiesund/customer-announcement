import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Modal } from '../components/Modal'
import { NewProjectDialog, type TemplateEffects } from '../components/NewProjectDialog'
import { TldrawMark } from '../components/TldrawLogo'
import { hexToRgb } from '../lib/color'
import { deleteProject, duplicateProject, getLogo, listProjects, updateProject } from '../lib/db'
import { renderThumbnail } from '../lib/export'
import { logoPalettes, lowContrastShare, NEUTRAL_PALETTES, prepareLogo, themeForLogo, type PreparedLogo } from '../lib/logo'
import { renderFrame, rollArrowSeed } from '../lib/render'
import { loadSampleLogo, SAMPLE_LOGOS, type SampleLogo } from '../lib/samples'
import {
  DEFAULT_SETTINGS,
  themeOf,
  LOOP_SECONDS,
  rollWallSeed,
  type AnimationStyle,
  type IntroWhen,
  type Palette,
  type ProjectRecord,
  type Settings,
  type ShapeKind,
  type WallMotion,
} from '../lib/types'
import { themes } from '../lib/tokens'

export function Dashboard() {
  const [projects, setProjects] = useState<ProjectRecord[] | null>(null)
  const [creating, setCreating] = useState(false)
  const [template, setTemplate] = useState<TemplateEffects | null>(null)
  const [query, setQuery] = useState('')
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

  function openNew(effects: TemplateEffects | null = null) {
    setTemplate(effects)
    setCreating(true)
  }

  function closeNew() {
    setCreating(false)
    setTemplate(null)
  }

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
              <div className="search" onClick={() => searchRef.current?.focus()}>
                <SearchIcon />
                <input
                  ref={searchRef}
                  type="search"
                  placeholder="Search"
                  aria-label="Search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setQuery('')
                      e.currentTarget.blur()
                    }
                  }}
                />
                {query && (
                  <button
                    type="button"
                    className="search-clear"
                    aria-label="Clear search"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => {
                      e.stopPropagation()
                      setQuery('')
                      searchRef.current?.blur()
                    }}
                  >
                    <ClearIcon />
                  </button>
                )}
              </div>
            )}
            <button className="button primary pill icon-end" onClick={() => openNew()}>
              New
              <PlusIcon />
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard-main">
        {projects === null ? null : projects.length === 0 ? (
          <div className="empty">
            <svg className="empty-mark" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M4.75 3.75H19.25M4.75 20.25H19.25C20.3546 20.25 21.25 19.3546 21.25 18.25V8.25C21.25 7.14543 20.3546 6.25 19.25 6.25H4.75C3.64543 6.25 2.75 7.14543 2.75 8.25V18.25C2.75 19.3546 3.64543 20.25 4.75 20.25ZM10.75 10.75V15.75L14 13.25L10.75 10.75Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <h2>Turn customer logos into short videos</h2>
            <p>Choose a template below or get started here.</p>
            <button className="button primary pill icon-end" onClick={() => openNew()}>
              Get started
              <ChevronRightIcon />
            </button>
          </div>
        ) : (
          <>
            {query.trim() && filtered!.length === 0 ? (
              <p className="search-empty">No results for "{query.trim()}"</p>
            ) : (
              <div className="grid">
                {!query.trim() && (
                  <button className="card new-card" aria-label="New video" onClick={() => openNew()}>
                    <NewVideoIcon />
                  </button>
                )}
                {filtered!.map((project) => (
                  <ProjectCard key={project.id} project={project} onChange={refresh} />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      <Examples
        onUse={(spec) =>
          openNew({ style: spec.style, shape: spec.shape, introWhen: spec.introWhen, wallMotion: spec.wallMotion })
        }
      />

      {creating && <NewProjectDialog template={template} onClose={closeNew} />}
    </div>
  )
}

interface ExampleSpec {
  title: string
  file: string
  style: AnimationStyle
  shape: ShapeKind
  introWhen: IntroWhen
  wallMotion: WallMotion
}

const EXAMPLES: ExampleSpec[] = [
  { title: 'Draw', file: 'canary', style: 'pen', shape: 'arrow', introWhen: 'after', wallMotion: 'centre' },
  { title: 'Arrows', file: 'baidu', style: 'arrows', shape: 'arrow', introWhen: 'before', wallMotion: 'centre' },
  { title: 'Centre, frames', file: 'blackrock', style: 'wall', shape: 'arrow', introWhen: 'before', wallMotion: 'centre' },
  { title: 'Hearts', file: 'google', style: 'arrows', shape: 'heart', introWhen: 'before', wallMotion: 'centre' },
  { title: 'Diagonal, frames', file: 'lovart', style: 'wall', shape: 'arrow', introWhen: 'before', wallMotion: 'diagonal' },
  { title: 'Stars', file: 'luma-ai', style: 'arrows', shape: 'star', introWhen: 'before', wallMotion: 'centre' },
  { title: 'Horizontal, frames', file: 'honeycomb', style: 'wall', shape: 'arrow', introWhen: 'before', wallMotion: 'horizontal' },
]

function sampleNamed(file: string): SampleLogo | undefined {
  return SAMPLE_LOGOS.find((sample) => sample.fileName.startsWith(`${file}.`))
}

/** Smallest card before the row shows one fewer and lets the rest fill the width. */
const LIBRARY_CARD_MIN = 240

/** Same curve as the show and hide: cubic-bezier(0.22, 1, 0.36, 1). */
const easeOut = (() => {
  const x1 = 0.22
  const y1 = 1
  const x2 = 0.36
  const y2 = 1
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  return (x: number) => {
    let t = x
    for (let i = 0; i < 6; i++) {
      const dx = slopeX(t)
      if (Math.abs(dx) < 1e-6) break
      t = Math.min(1, Math.max(0, t - (sampleX(t) - x) / dx))
    }
    return sampleY(t)
  }
})()

function useFilledRow(count: number) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [canPrev, setCanPrev] = useState(false)
  const [canNext, setCanNext] = useState(false)
  const scrollFrame = useRef(0)
  const seenCount = useRef(count)

  const measure = useCallback(() => {
    const row = rowRef.current
    if (!row) return
    const style = getComputedStyle(row)
    const gap = Number.parseFloat(style.columnGap) || 0
    const pad = (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0)
    const available = row.clientWidth - pad
    const fit = Math.max(1, Math.floor((available + gap) / (LIBRARY_CARD_MIN + gap)))
    const cards = row.children.length
    const cols = Math.max(1, Math.min(cards || 1, fit))
    row.style.setProperty('--fill-cols', String(cols))
    setCanPrev(row.scrollLeft > 1)
    setCanNext(row.scrollLeft + row.clientWidth < row.scrollWidth - 1)
  }, [])

  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return
    if (seenCount.current !== count) {
      row.scrollLeft = 0
      seenCount.current = count
    }
    measure()
    row.addEventListener('scroll', measure, { passive: true })
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    return () => {
      row.removeEventListener('scroll', measure)
      observer.disconnect()
    }
  }, [measure, count])

  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), [])

  const scrollByCard = (direction: -1 | 1) => {
    const row = rowRef.current
    if (!row) return
    const card = row.querySelector<HTMLElement>(':scope > *')
    const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0
    const distance = (card?.offsetWidth ?? row.clientWidth) + gap
    const start = row.scrollLeft
    const max = row.scrollWidth - row.clientWidth
    const target = Math.max(0, Math.min(max, start + direction * distance))
    cancelAnimationFrame(scrollFrame.current)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      row.scrollLeft = target
      return
    }
    row.style.scrollSnapType = 'none'
    const duration = 450
    const t0 = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / duration)
      row.scrollLeft = start + (target - start) * easeOut(t)
      if (t < 1) {
        scrollFrame.current = requestAnimationFrame(step)
      } else {
        row.scrollLeft = target
        row.style.scrollSnapType = ''
      }
    }
    scrollFrame.current = requestAnimationFrame(step)
  }

  return { rowRef, canPrev, canNext, scrollByCard }
}

function Examples({ onUse }: { onUse: (spec: ExampleSpec) => void }) {
  const [open, setOpen] = useState(true)
  const [settled, setSettled] = useState(true)
  const panelRef = useRef<HTMLDivElement>(null)
  const { rowRef, canPrev, canNext, scrollByCard } = useFilledRow(EXAMPLES.length)

  useEffect(() => {
    const panel = panelRef.current
    if (!panel || !open) return
    const finish = (event: TransitionEvent) => {
      if (event.target !== panel || event.propertyName !== 'grid-template-rows') return
      setSettled(true)
    }
    panel.addEventListener('transitionend', finish)
    const timeout = window.setTimeout(() => setSettled(true), 400)
    return () => {
      panel.removeEventListener('transitionend', finish)
      window.clearTimeout(timeout)
    }
  }, [open])

  function setExamplesOpen(next: boolean) {
    setSettled(false)
    setOpen(next)
  }

  return (
    <section
      className={`examples ${open ? 'open' : ''} ${settled ? 'settled' : ''} ${canPrev ? 'can-prev' : ''} ${canNext ? 'can-next' : ''}`}
      aria-label="Templates"
    >
      <div className="examples-inner" onClick={open ? undefined : () => setExamplesOpen(true)}>
        <div className="examples-head">
          <h2>Templates</h2>
          <button
            type="button"
            className="examples-hide icon-end"
            aria-expanded={open}
            aria-controls="examples-panel"
            onClick={(event) => {
              event.stopPropagation()
              setExamplesOpen(!open)
            }}
          >
            {open ? 'Hide' : 'Show'}
            <Chevron direction={open ? 'down' : 'up'} />
          </button>
        </div>
        <div id="examples-panel" className="examples-panel" ref={panelRef} inert={open ? undefined : true}>
          <div className="examples-panel-inner">
            <div className="examples-stage">
              <div className="examples-row fill-row" ref={rowRef}>
                {EXAMPLES.map((spec) => {
                  const sample = sampleNamed(spec.file)
                  return sample ? <ExampleCard key={spec.title} spec={spec} sample={sample} onUse={onUse} /> : null
                })}
              </div>
              {open && canPrev && (
                <button type="button" className="examples-edge examples-edge-prev" aria-label="Previous examples" onClick={() => scrollByCard(-1)}>
                  <span className="examples-chevron">
                    <Chevron direction="left" />
                  </span>
                </button>
              )}
              {open && canNext && (
                <button type="button" className="examples-edge examples-edge-next" aria-label="Next examples" onClick={() => scrollByCard(1)}>
                  <span className="examples-chevron">
                    <Chevron direction="right" />
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function Chevron({ direction }: { direction: 'left' | 'right' | 'up' | 'down' }) {
  if (direction === 'left' || direction === 'right') {
    const path =
      direction === 'right'
        ? 'M9 4L15.5858 10.5858C16.3668 11.3668 16.3668 12.6331 15.5858 13.4142L9 20'
        : 'M15.0002 20L8.4144 13.4142C7.63335 12.6332 7.63335 11.3669 8.4144 10.5858L15.0002 4'
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d={path} stroke="currentColor" strokeWidth={(2 * 24) / 28} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  const path = direction === 'down' ? 'M3.5 5.25L7 8.75l3.5-3.5' : 'M3.5 8.75L7 5.25l3.5 3.5'
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ExampleCard({ spec, sample, onUse }: { spec: ExampleSpec; sample: SampleLogo; onUse: (spec: ExampleSpec) => void }) {
  const [logo, setLogo] = useState<PreparedLogo | null>(null)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [thumbUrl, setThumbUrl] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const progressRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let cancelled = false
    let url: string | undefined
    ;(async () => {
      try {
        const file = await loadSampleLogo(sample)
        const prepared = await prepareLogo(file)
        if (cancelled) return
        const next = exampleSettings(prepared, spec)
        setLogo(prepared)
        setSettings(next)
        const thumb = await renderThumbnail(next, prepared)
        if (cancelled || !thumb) return
        url = URL.createObjectURL(thumb)
        setThumbUrl(url)
      } catch {
        // Leave the card blank if a sample cannot be drawn.
      }
    })()
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [sample, spec])

  useEffect(() => {
    if (!playing || !logo || !settings) return
    const canvas = canvasRef.current
    if (!canvas) return
    const width = 640
    const height = 360
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let cancelled = false
    let raf = 0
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
      if (settings.style === 'arrows' && time < prev) seed = rollArrowSeed()
      ctx.setTransform(width / 1920, 0, 0, height / 1080, 0, 0)
      renderFrame(ctx, 1920, 1080, time / LOOP_SECONDS, settings, logo, seed)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      if (progressRef.current) progressRef.current.style.transform = 'scaleX(0)'
    }
  }, [playing, logo, settings])

  return (
    <button
      type="button"
      className="card project-card example-card"
      onClick={() => onUse(spec)}
      onMouseEnter={() => setPlaying(true)}
      onMouseLeave={() => setPlaying(false)}
    >
      <div className="thumb" style={{ background: themes[themeOf(settings?.theme)].background }}>
        {thumbUrl ? <img src={thumbUrl} alt="" /> : <span className="thumb-empty">Loading</span>}
        {logo && settings && <canvas ref={canvasRef} className={`thumb-live ${playing ? 'playing' : ''}`} />}
      </div>
      <div className="card-meta">
        <div className="card-progress" aria-hidden>
          <span ref={progressRef} />
        </div>
        <div className="card-title" title={spec.title}>
          {spec.title}
        </div>
        <div className="card-sub">
          <span className="example-company">{sample.name}</span>
          <span className="example-start">Start with this effect</span>
        </div>
      </div>
    </button>
  )
}

function exampleSettings(logo: PreparedLogo, spec: ExampleSpec): Settings {
  const candidates = [...logoPalettes(logo), ...NEUTRAL_PALETTES]
  const readable = (palette: Palette) =>
    Math.max(lowContrastShare(logo, hexToRgb(palette.bgColor)), lowContrastShare(logo, hexToRgb(palette.bgColor2))) < 0.2
  const palette = candidates.find(readable) ?? candidates[0]
  return {
    ...DEFAULT_SETTINGS,
    style: spec.style,
    shape: spec.shape,
    introWhen: spec.introWhen,
    wallMotion: spec.wallMotion,
    captionText: spec.style === 'arrows' ? '' : 'Welcome on board',
    wallSeed: rollWallSeed(),
    bgColor: palette.bgColor,
    bgColor2: palette.bgColor2,
    accentColor: palette.accentColor,
    theme: themeForLogo(logo.image),
  }
}

function ChevronRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M14 5.75L20.25 12L14 18.25" stroke="currentColor" strokeWidth={(1.5 * 24) / 14} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19.5 12H3.75" stroke="currentColor" strokeWidth={(1.5 * 24) / 14} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M7 2.5v9M2.5 7h9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function ClearIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

function SearchIcon() {
  return (
    <svg className="search-icon" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M20 20L16.1265 16.1265M16.1265 16.1265C17.4385 14.8145 18.25 13.002 18.25 11C18.25 6.99594 15.0041 3.75 11 3.75C6.99594 3.75 3.75 6.99594 3.75 11C3.75 15.0041 6.99594 18.25 11 18.25C13.002 18.25 14.8145 17.4385 16.1265 16.1265Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function NewVideoIcon() {
  return (
    <svg className="new-card-plus" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3.75V12M12 12V20.25M12 12H3.75M12 12H20.25"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
        <div className="thumb" style={{ background: themes[themeOf(project.settings.theme)].background }}>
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
          aria-expanded={menuOpen}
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
