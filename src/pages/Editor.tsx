import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ColorPalette, DirectionIcon, Field, Section, Segmented, ShapeIcon, Slider } from '../components/controls'
import { TldrawLogo } from '../components/TldrawLogo'
import { ExportDialog } from '../components/ExportDialog'
import { Stage } from '../components/Stage'
import { hexToRgb } from '../lib/color'
import { getLogo, getProject, putLogo, updateProject } from '../lib/db'
import { canExportVideo, renderThumbnail } from '../lib/export'
import { ACCEPTED_TYPES, isAcceptedFile, logoPalettes, NEUTRAL_PALETTES, lowContrastShare, prepareLogo, themeForLogo, type PreparedLogo } from '../lib/logo'
import { penFontFamily } from '../lib/penFonts'
import { loadSampleLogo, SAMPLE_LOGOS } from '../lib/samples'
import {
  ARROW_COUNT_MAX,
  ARROW_COUNT_MIN,
  FORMATS,
  arrowCountOf,
  captionFontOf,
  getFormat,
  shapeColorOf,
  shapeOf,
  introWhenOf,
  rollWallSeed,
  wallMotionOf,
  isPenPreset,
  PEN_CAPTION_LIMIT,
  PEN_CAPTIONS,
  type Format,
  type Palette,
  themeOf,
  type ProjectRecord,
  type Settings,
  type ThemeId,
} from '../lib/types'

const DEFAULT_FORMAT_IDS = ['square', 'vertical', 'landscape']
const DEFAULT_FORMATS = DEFAULT_FORMAT_IDS.map((id) => FORMATS.find((f) => f.id === id)!)
const MORE_FORMATS = FORMATS.filter((f) => !DEFAULT_FORMAT_IDS.includes(f.id))

type SaveState = 'saved' | 'saving' | 'error'

type EditorLocationState = { lightLogoNote?: boolean }

export function Editor() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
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
  const [arrange, setArrange] = useState(0)
  const [lightNote, setLightNote] = useState(
    () => (location.state as EditorLocationState | null)?.lightLogoNote === true,
  )
  const [lightWarning, setLightWarning] = useState(false)
  // Which export size the stage is showing. Preview-only — not part of the saved project.
  const [previewId, setPreviewId] = useState<string | null>(null)
  const customInputRef = useRef<HTMLInputElement>(null)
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
      setPreviewId(p.settings.previewFormat)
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
        setLightNote(themeForLogo(prepared.image) === 'dark')
        setLightWarning(false)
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
  const hasLandscapePreview = selectedFormats.some((f) => f.id === 'landscape')
  const previewFormats = selectedFormats.filter((f) => f.id !== 'landscape-hd' || !hasLandscapePreview)
  const previewFormat =
    previewFormats.find((f) => f.id === previewId) ??
    (previewId === 'landscape-hd' ? previewFormats.find((f) => f.id === 'landscape') : undefined) ??
    previewFormats[0] ??
    getFormat('square')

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
            {lightNote && (
              <p className="theme-note">
                <span>Light logo detected, so we switched to dark mode.</span>
                <button type="button" aria-label="Dismiss" onClick={() => setLightNote(false)}>
                  ×
                </button>
              </p>
            )}
          </Section>

          <Section title="Background">
            <Segmented
              label="Background"
              value={themeOf(settings.theme)}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              onChange={(theme: ThemeId) => {
                setLightNote(false)
                setLightWarning(theme === 'light' && !!logo && themeForLogo(logo.image) === 'dark')
                update('theme', theme)
              }}
            />
            {lightWarning && (
              <p className="notice" role="status">
                This logo is white, so dark is a better background.
              </p>
            )}
          </Section>

          <Section title="Effect">
            <Segmented
              value={settings.style}
              options={[
                { value: 'pen', label: 'Draw' },
                { value: 'arrows', label: 'Shapes' },
                { value: 'wall', label: 'Frames' },
              ]}
              onChange={(style) => update('style', style)}
            />
            {settings.style === 'wall' && (
              <>
                <button
                  type="button"
                  className="button shuffle icon-end"
                  onClick={() => {
                    const current = settings.wallSeed
                    let next = rollWallSeed()
                    if (next === current) next = current === 1 ? 2 : current - 1
                    update('wallSeed', next)
                  }}
                >
                  Shuffle
                  <ShuffleIcon />
                </button>
                <Field label="Direction">
                  <Segmented
                    label="Direction"
                    tooltips
                    value={wallMotionOf(settings.wallMotion)}
                    options={[
                      { value: 'centre', label: 'Centre', icon: <DirectionIcon direction="centre" /> },
                      { value: 'diagonal', label: 'Diagonal', icon: <DirectionIcon direction="diagonal" /> },
                      { value: 'horizontal', label: 'Horizontal', icon: <DirectionIcon direction="horizontal" /> },
                    ]}
                    onChange={(wallMotion) => update('wallMotion', wallMotion)}
                  />
                </Field>
              </>
            )}
            {settings.style === 'arrows' && (
              <>
                <Segmented
                  label="Shape"
                  value={shapeOf(settings.shape)}
                  options={[
                    { value: 'arrow', label: 'Arrows', icon: <ShapeIcon shape="arrow" /> },
                    { value: 'heart', label: 'Hearts', icon: <ShapeIcon shape="heart" /> },
                    { value: 'star', label: 'Stars', icon: <ShapeIcon shape="star" /> },
                  ]}
                  onChange={(shape) => update('shape', shape)}
                />
                <Field label="Colour">
                  <ColorPalette
                    value={shapeColorOf(shapeOf(settings.shape), settings.shapeColors).id}
                    onChange={(color) => {
                      const shape = shapeOf(settings.shape)
                      update('shapeColors', { ...settings.shapeColors, [shape]: color })
                    }}
                  />
                </Field>
                <Field label="Amount">
                  <Slider
                    min={ARROW_COUNT_MIN}
                    max={ARROW_COUNT_MAX}
                    step={1}
                    value={arrowCountOf(settings.arrowCount)}
                    onChange={(arrowCount) => update('arrowCount', arrowCount)}
                    label="Number of shapes"
                  />
                </Field>
                <button type="button" className="button shuffle icon-end" onClick={() => setArrange((n) => n + 1)}>
                  Shuffle
                  <ShuffleIcon />
                </button>
              </>
            )}
          </Section>

          {(settings.style === 'pen' || settings.style === 'wall') && <Section title="Intro">
              {settings.style === 'pen' && (
                <Field label="Appear">
                  <Segmented
                    label="When the intro is shown"
                    value={introWhenOf(settings.introWhen)}
                    options={[
                      { value: 'before', label: 'Before' },
                      { value: 'after', label: 'After' },
                    ]}
                    onChange={(introWhen) => update('introWhen', introWhen)}
                  />
                </Field>
              )}
              {settings.style === 'pen' && (
                <Field label="Font">
                  <Segmented
                    label="Font"
                    value={captionFontOf(settings.captionFont)}
                    options={(
                      [
                        ['draw', 'Draw'],
                        ['sans', 'Sans'],
                        ['serif', 'Serif'],
                        ['mono', 'Mono'],
                      ] as const
                    ).map(([value, label]) => ({
                      value,
                      label,
                      style: { fontFamily: penFontFamily(value), fontWeight: 400 },
                    }))}
                    onChange={(captionFont) => update('captionFont', captionFont)}
                  />
                </Field>
              )}
              <Field
                label="Text"
                hint={`${Math.min(settings.captionText.length, PEN_CAPTION_LIMIT)}/${PEN_CAPTION_LIMIT}`}
              >
                <div className="presets">
                  {PEN_CAPTIONS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={settings.captionText.trim() === preset ? 'active' : ''}
                      aria-pressed={settings.captionText.trim() === preset}
                      onClick={() => update('captionText', preset)}
                    >
                      {preset}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={!isPenPreset(settings.captionText) ? 'active' : ''}
                    aria-pressed={!isPenPreset(settings.captionText)}
                    onClick={() => {
                      if (isPenPreset(settings.captionText)) update('captionText', '')
                      customInputRef.current?.focus()
                    }}
                  >
                    Custom
                  </button>
                </div>
                <input
                  ref={customInputRef}
                  className="input"
                  aria-label="Intro text"
                  placeholder="Type your own"
                  value={settings.captionText.slice(0, PEN_CAPTION_LIMIT)}
                  maxLength={PEN_CAPTION_LIMIT}
                  onChange={(e) => update('captionText', e.target.value.slice(0, PEN_CAPTION_LIMIT))}
                />
              </Field>
            </Section>}

          </div>
          <div className="sidebar-footer">
            {selectedFormats.length > 0 && (
              <button
                type="button"
                className={`selected-formats-clip${sizesOpen ? '' : ' open'}`}
                aria-expanded={sizesOpen}
                aria-controls="export-sizes"
                aria-label="Show export sizes"
                inert={sizesOpen}
                aria-hidden={sizesOpen}
                onClick={() => setSizesOpen((open) => !open)}
              >
                <span className="selected-formats">
                  <SelectedFormatRows formats={selectedFormats} />
                </span>
              </button>
            )}
            <div className={`sizes-tray-clip${sizesOpen ? ' open' : ''}`}>
              <div className="sizes-tray" inert={!sizesOpen} aria-hidden={!sizesOpen}>
                <div className="sizes-tray-body" id="export-sizes">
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
              </div>
            </div>
            <div className="sidebar-footer-actions">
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
          </div>
        </aside>

        <main className="editor-main">
          <Stage settings={settings} logo={logo} format={previewFormat} arrange={arrange} onDropFile={handleFile}>
            <div className="format-switcher">
              <div className="format-tabs" role="tablist">
                {previewFormats.length === 0 ? (
                  <span className="muted small">Select an export size to preview it</span>
                ) : (
                  previewFormats.map((f) => (
                    <button
                      key={f.id}
                      role="tab"
                      aria-selected={f.id === previewFormat.id}
                      className={f.id === previewFormat.id ? 'active' : ''}
                      onClick={() => setPreviewId(f.id)}
                    >
                      <RatioIcon w={f.width} h={f.height} />
                      {f.ratio}
                    </button>
                  ))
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

function ShuffleIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M2.75 18.1875H3.97748C4.50771 18.1875 5.01623 17.977 5.39127 17.6021L15.6643 7.33536C16.0393 6.96055 16.5478 6.75 17.0781 6.75H20.5M2.75 5.75H3.92157C4.45201 5.75 4.96071 5.96071 5.33579 6.33579L8.5 9.5M20.5 17.1562H16.9496C16.4132 17.1562 15.8993 16.9408 15.5233 16.5583L13.5 14.5M18.25 3.75L21.25 6.75L18.25 9.75M18.1667 14.0625L21.25 17.1562L18.1667 20.25"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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

function SelectedFormatRows({ formats }: { formats: Format[] }) {
  const full = formats.find((f) => f.id === 'landscape')
  const small = formats.find((f) => f.id === 'landscape-hd')
  let landscapeShown = false

  return formats.map((f) => {
    if (f.id !== 'landscape' && f.id !== 'landscape-hd') {
      return <SelectedFormatRow key={f.id} format={f} />
    }
    if (landscapeShown) return null
    landscapeShown = true
    if (full && small) {
      return (
        <span key="landscape" className="selected-format-group">
          <SelectedFormatRow format={full} />
          <span className="selected-format-sub">small</span>
        </span>
      )
    }
    if (small) {
      return <SelectedFormatRow key={small.id} format={small} label={getFormat('landscape').label} detail="small" />
    }
    return <SelectedFormatRow key={full!.id} format={full!} />
  })
}

function SelectedFormatRow({ format, label = format.label, detail }: { format: Format; label?: string; detail?: string }) {
  return (
    <span className="selected-format">
      <RatioIcon w={format.width} h={format.height} />
      <span className="selected-format-label">
        {format.ratio}
        {detail && <span className="selected-format-detail">{detail}</span>}
      </span>
      <span className="muted">{label}</span>
    </span>
  )
}

function FormatOption({ format, checked, onChange }: { format: Format; checked: boolean; onChange: () => void }) {
  return (
    <label className={`format ${checked ? 'checked' : ''}`}>
      <RatioIcon w={format.width} h={format.height} />
      <span className="format-text">
        <span className="format-title">
          {format.label} <span className="muted">{format.ratio}</span>
        </span>
        <span className="format-use">
          {format.width}×{format.height}
        </span>
      </span>
      <input type="checkbox" checked={checked} onChange={onChange} />
    </label>
  )
}

function RatioIcon({ w, h }: { w: number; h: number }) {
  const max = 16
  const s = max / Math.max(w, h)
  return (
    <span className="ratio-icon" aria-hidden>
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
  return {
    ...settings,
    bgColor: palette.bgColor,
    bgColor2: palette.bgColor2,
    accentColor: palette.accentColor,
    theme: themeForLogo(logo.image),
  }
}
