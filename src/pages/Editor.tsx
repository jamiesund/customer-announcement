import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Field, Section, Segmented } from '../components/controls'
import { TldrawLogo } from '../components/TldrawLogo'
import { ExportDialog } from '../components/ExportDialog'
import { Stage } from '../components/Stage'
import { hexToRgb } from '../lib/color'
import { getLogo, getProject, putLogo, updateProject } from '../lib/db'
import { canExportVideo, renderThumbnail } from '../lib/export'
import { ACCEPTED_TYPES, isAcceptedFile, logoPalettes, NEUTRAL_PALETTES, lowContrastShare, prepareLogo, type PreparedLogo } from '../lib/logo'
import { loadSampleLogo, SAMPLE_LOGOS } from '../lib/samples'
import {
  FORMATS,
  getFormat,
  type CaptionSize,
  type Format,
  type Palette,
  type ProjectRecord,
  type Settings,
} from '../lib/types'

const DEFAULT_FORMAT_IDS = ['square', 'vertical', 'landscape']
const DEFAULT_FORMATS = DEFAULT_FORMAT_IDS.map((id) => FORMATS.find((f) => f.id === id)!)
const MORE_FORMATS = FORMATS.filter((f) => !DEFAULT_FORMAT_IDS.includes(f.id))

type SaveState = 'saved' | 'saving' | 'error'

export function Editor() {
  const { id } = useParams<{ id: string }>()
  const [project, setProject] = useState<ProjectRecord | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [settings, setSettings] = useState<Settings | null>(null)
  const [name, setName] = useState('')
  const [logo, setLogo] = useState<PreparedLogo | null>(null)
  const [logoName, setLogoName] = useState<string | null>(null)
  const [logoError, setLogoError] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [exporting, setExporting] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [sizesOpen, setSizesOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const addRef = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // ── Load ──
  useEffect(() => {
    if (!id) return
    let cancelled = false
    ;(async () => {
      const p = await getProject(id)
      if (cancelled) return
      if (!p) {
        setNotFound(true)
        return
      }
      // Prepare the logo before showing anything, so colours are derived in one pass.
      let prepared: PreparedLogo | null = null
      const blob = await getLogo(id)
      if (blob) {
        try {
          prepared = await prepareLogo(blob)
        } catch (e) {
          setLogoError((e as Error).message)
        }
      }
      if (cancelled) return
      setProject(p)
      setLogo(prepared)
      setSettings(prepared ? withLogoColors(p.settings, prepared) : p.settings)
      setName(p.name)
      setLogoName(p.logoName)
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  // ── Autosave ──
  // Only save after a real change, so opening a video doesn't bump its "edited" time.
  const [logoVersion, setLogoVersion] = useState(0)
  const lastSaved = useRef<string | null>(null)
  useEffect(() => {
    if (!id || !settings) return
    const key = JSON.stringify([settings, name, logoName, logoVersion])
    if (lastSaved.current === null) lastSaved.current = key
    if (lastSaved.current === key) return
    lastSaved.current = key
    setSaveState('saving')
    const save = async () => {
      pendingSave.current = null
      try {
        const thumbnail = await renderThumbnail(settings, logo)
        await updateProject(id, { settings, name: name.trim() || 'Untitled', logoName, thumbnail })
        setSaveState('saved')
      } catch {
        setSaveState('error')
      }
    }
    pendingSave.current = save
    const t = setTimeout(save, 600)
    return () => clearTimeout(t)
  }, [id, settings, name, logo, logoName, logoVersion])

  // Flush an unsaved change when leaving the editor.
  const pendingSave = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (!addOpen) return
    const onPointer = (e: PointerEvent) => {
      if (!addRef.current?.contains(e.target as Node)) setAddOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddOpen(false)
    }
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [addOpen])
  useEffect(() => () => pendingSave.current?.(), [])

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((s) => (s ? { ...s, [key]: value } : s))
  }, [])

  const handleFile = useCallback(
    async (file: File) => {
      if (!id) return
      if (!isAcceptedFile(file)) {
        setLogoError('Please choose an SVG or PNG file.')
        return
      }
      setLogoError(null)
      try {
        const prepared = await prepareLogo(file)
        await putLogo(id, file)
        setLogo(prepared)
        setLogoName(file.name)
        setLogoVersion((v) => v + 1)
        setReplacing(false)
        setSettings((s) => (s ? withLogoColors(s, prepared) : s))
      } catch (e) {
        setLogoError((e as Error).message)
      }
    },
    [id],
  )

  const handleSample = useCallback(
    async (fileName: string) => {
      if (!fileName) return
      const sample = SAMPLE_LOGOS.find((s) => s.fileName === fileName)
      if (!sample) return
      try {
        await handleFile(await loadSampleLogo(sample))
      } catch (e) {
        setLogoError((e as Error).message)
      }
    },
    [handleFile],
  )

  if (notFound) {
    return (
      <div className="centered">
        <p>This video doesn't exist.</p>
        <Link to="/" className="button">
          Back to all videos
        </Link>
      </div>
    )
  }
  if (!project || !settings) return null

  const selectedFormats = FORMATS.filter((f) => settings.formats.includes(f.id))
  const previewFormat = selectedFormats.find((f) => f.id === settings.previewFormat) ?? selectedFormats[0] ?? getFormat('square')

  const exportSupported = canExportVideo()

  return (
    <div className="editor">
      <div className="editor-body">
        <aside className="sidebar">
          <div className="sidebar-scroll">
          <Section
            title="Logo"
            lead={
              <>
                <TldrawLogo />
                <div className="project-bar">
                  <Link to="/" className="back-link">
                    ← Videos
                  </Link>
                  <span className={`save-state ${saveState}`}>
                    {saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Not saved' : 'Saved'}
                  </span>
                </div>
                <input
                  className="title-input"
                  value={name}
                  maxLength={80}
                  onChange={(e) => setName(e.target.value)}
                  aria-label="Video name"
                />
              </>
            }
          >
            <input
              ref={fileInput}
              type="file"
              accept={ACCEPTED_TYPES}
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) handleFile(file)
                e.target.value = ''
              }}
            />
            {logo && (
              <div className={`logo-file${replacing ? ' replacing' : ''}`}>
                <div className="logo-file-thumb">
                  <LogoThumb logo={logo} />
                </div>
                <div className="logo-file-name" title={logoName ?? ''}>
                  {logoName ?? 'Logo'}
                </div>
                <button type="button" className="button small" aria-expanded={replacing} onClick={() => setReplacing((open) => !open)}>
                  Replace
                </button>
              </div>
            )}
            {(!logo || replacing) && (
              <div className="logo-picker">
                <button
                  type="button"
                  className={`logo-drop${dragOver ? ' drag-over' : ''}`}
                  onClick={() => fileInput.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragOver(true)
                  }}
                  onDragLeave={(e) => {
                    if (e.currentTarget.contains(e.relatedTarget as Node)) return
                    setDragOver(false)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    setDragOver(false)
                    const file = e.dataTransfer.files[0]
                    if (file) handleFile(file)
                  }}
                >
                  <strong>Upload logo</strong>
                  <span>SVG or PNG</span>
                  <span>or drop it here</span>
                </button>
                {SAMPLE_LOGOS.length > 0 && (
                  <>
                    <span className="logo-or">or</span>
                    <select
                      className="input"
                      aria-label="Use a sample logo"
                      value={SAMPLE_LOGOS.some((s) => s.fileName === logoName) ? logoName ?? '' : ''}
                      onChange={(e) => handleSample(e.target.value)}
                    >
                      <option value="">Use a sample logo…</option>
                      {SAMPLE_LOGOS.map((s) => (
                        <option key={s.fileName} value={s.fileName}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>
            )}
            {logoError && <p className="error small">{logoError}</p>}
            {logo?.isOpaque && (
              <p className="notice">
                This image has a solid background. A transparent PNG or SVG will look much better.
              </p>
            )}
          </Section>

          <Section title="Caption">
            <input
              className="input"
              aria-label="Caption"
              placeholder="e.g. Welcome, Acme!"
              value={settings.captionText}
              maxLength={48}
              onChange={(e) => update('captionText', e.target.value)}
            />
            {settings.captionText.trim() && (
              <Field label="Size">
                <Segmented<CaptionSize>
                  value={settings.captionSize}
                  onChange={(v) => update('captionSize', v)}
                  options={[
                    { value: 'small', label: 'Small' },
                    { value: 'medium', label: 'Medium' },
                    { value: 'large', label: 'Large' },
                  ]}
                />
              </Field>
            )}
          </Section>

          </div>
          <div className="sidebar-footer">
            {sizesOpen && (
              <div className="sizes-tray" id="export-sizes">
                <Section title="Export sizes">
                  <div className="formats">
                    <p className="format-group">Defaults</p>
                    {DEFAULT_FORMATS.map((f) => (
                      <FormatOption
                        key={f.id}
                        format={f}
                        checked={settings.formats.includes(f.id)}
                        onChange={() =>
                          update(
                            'formats',
                            settings.formats.includes(f.id) ? settings.formats.filter((x) => x !== f.id) : [...settings.formats, f.id],
                          )
                        }
                      />
                    ))}
                    <p className="format-group">More</p>
                    {MORE_FORMATS.map((f) => (
                      <FormatOption
                        key={f.id}
                        format={f}
                        checked={settings.formats.includes(f.id)}
                        onChange={() =>
                          update(
                            'formats',
                            settings.formats.includes(f.id) ? settings.formats.filter((x) => x !== f.id) : [...settings.formats, f.id],
                          )
                        }
                      />
                    ))}
                  </div>
                  {!exportSupported && (
                    <p className="notice">Video export needs a recent version of Chrome, Edge or Safari.</p>
                  )}
                </Section>
              </div>
            )}
            <button
              className="button primary"
              disabled={!logo || selectedFormats.length === 0 || !exportSupported}
              title={!exportSupported ? 'Video export needs a recent version of Chrome, Edge or Safari' : undefined}
              onClick={() => setExporting(true)}
            >
              Export {selectedFormats.length > 1 ? `${selectedFormats.length} videos` : 'video'}
            </button>
            <button
              className="button sizes-toggle"
              aria-expanded={sizesOpen}
              aria-controls="export-sizes"
              aria-label={sizesOpen ? 'Hide export sizes' : 'Show export sizes'}
              onClick={() => setSizesOpen((open) => !open)}
            >
              <ChevronIcon />
            </button>
          </div>
        </aside>

        <main className="editor-main">
          <Stage settings={settings} logo={logo} format={previewFormat} onDropFile={handleFile}>
            <div className="format-switcher">
              <div className="format-tabs" role="tablist">
                {selectedFormats.length === 0 ? (
                  <span className="muted small">Select an export size to preview it</span>
                ) : (
                  selectedFormats.map((f) => (
                    <button
                      key={f.id}
                      role="tab"
                      aria-selected={f.id === previewFormat.id}
                      className={f.id === previewFormat.id ? 'active' : ''}
                      onClick={() => update('previewFormat', f.id)}
                    >
                      <RatioIcon w={f.width} h={f.height} />
                      {f.ratio}
                      {f.id === 'landscape-hd' ? ' (small)' : ''}
                    </button>
                  ))
                )}
              </div>
              <div className="format-add" ref={addRef}>
                <button
                  className="format-add-button"
                  aria-expanded={addOpen}
                  aria-haspopup="menu"
                  aria-label="Add size"
                  onClick={() => setAddOpen((open) => !open)}
                >
                  <PlusIcon />
                </button>
                {addOpen && (
                  <div className="format-add-menu" role="menu">
                    {MORE_FORMATS.map((f) => {
                      const checked = settings.formats.includes(f.id)
                      return (
                        <button
                          key={f.id}
                          role="menuitemcheckbox"
                          aria-checked={checked}
                          className={checked ? 'checked' : ''}
                          onClick={() =>
                            update('formats', checked ? settings.formats.filter((x) => x !== f.id) : [...settings.formats, f.id])
                          }
                        >
                          <RatioIcon w={f.width} h={f.height} filled />
                          <span>
                            {f.label} <span className="muted">{f.ratio}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </Stage>
        </main>
      </div>

      {exporting && (
        <ExportDialog
          projectName={name}
          settings={settings}
          logo={logo}
          formats={selectedFormats}
          onClose={() => setExporting(false)}
        />
      )}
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

function ChevronIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <path d="M3 9l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function FormatOption({ format, checked, onChange }: { format: Format; checked: boolean; onChange: () => void }) {
  return (
    <label className={`format ${checked ? 'checked' : ''}`}>
      <RatioIcon w={format.width} h={format.height} filled />
      <span className="format-text">
        <span className="format-title">
          {format.label} <span className="muted">{format.ratio}</span>
        </span>
        <span className="format-use">
          {format.width}×{format.height} · {format.use}
        </span>
      </span>
      <input type="checkbox" checked={checked} onChange={onChange} />
    </label>
  )
}

function RatioIcon({ w, h, filled }: { w: number; h: number; filled?: boolean }) {
  const max = 16
  const s = max / Math.max(w, h)
  return (
    <span className={`ratio-icon ${filled ? 'filled' : ''}`} aria-hidden>
      <span style={{ width: Math.round(w * s), height: Math.round(h * s) }} />
    </span>
  )
}

function LogoThumb({ logo }: { logo: PreparedLogo }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    const size = 80
    c.width = size
    c.height = size
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, size, size)
    const k = Math.min((size * 0.8) / logo.width, (size * 0.8) / logo.height)
    const w = logo.width * k
    const h = logo.height * k
    ctx.drawImage(logo.image, (size - w) / 2, (size - h) / 2, w, h)
  }, [logo])
  return <canvas ref={ref} />
}

/**
 * Background colours always come from the logo. Takes the first logo-derived palette
 * the logo stays clearly visible on (e.g. a white logo gets a dark background).
 */
function withLogoColors(settings: Settings, logo: PreparedLogo): Settings {
  const candidates = [...logoPalettes(logo), ...NEUTRAL_PALETTES]
  const readable = (p: Palette) =>
    Math.max(lowContrastShare(logo, hexToRgb(p.bgColor)), lowContrastShare(logo, hexToRgb(p.bgColor2))) < 0.2
  const palette = candidates.find(readable) ?? candidates[0]
  return { ...settings, bgColor: palette.bgColor, bgColor2: palette.bgColor2, accentColor: palette.accentColor }
}
