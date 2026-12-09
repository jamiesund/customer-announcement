import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ColorPalette, DirectionIcon, Field, Section, Segmented, SegmentedTrack, ShapeIcon, Slider } from '../components/controls'
import { TldrawMark } from '../components/TldrawLogo'
import { ExportDialog } from '../components/ExportDialog'
import { LogoThumb } from '../components/LogoThumb'
import { Modal } from '../components/Modal'
import { Stage } from '../components/Stage'
import { hexToRgb } from '../lib/color'
import { deleteProject, duplicateProject, getLogo, getProject, putLogo, updateProject } from '../lib/db'
import { canExportVideo, collectExportWriters, renderThumbnail, type ExportPick } from '../lib/export'
import { ACCEPTED_TYPES, isAcceptedFile, logoPalettes, NEUTRAL_PALETTES, lowContrastShare, prepareLogo, themeForLogo, type PreparedLogo } from '../lib/logo'
import { penFontFamily } from '../lib/penFonts'
import { loadSampleLogo, SAMPLE_LOGOS } from '../lib/samples'
import {
  ARROW_COUNT_MAX,
  ARROW_COUNT_MIN,
  FORMATS,
  arrowCountOf,
  captionFontOf,
  shapeColorOf,
  shapeOf,
  introWhenOf,
  rollWallSeed,
  wallMotionOf,
  isPenPreset,
  withStyleDefaults,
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
/** Preview tabs. The small 16:9 is an export size only. */
const STAGE_FORMATS = FORMATS.filter((f) => f.id !== 'landscape-hd')

type SaveState = 'saved' | 'saving' | 'error'

type EditorLocationState = { lightLogoNote?: boolean }

export function Editor() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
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
  const [exportPlan, setExportPlan] = useState<ExportPick | 'download' | undefined>(undefined)
  const exportGen = useRef(0)
  const exportAbort = useRef<AbortController | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const exportRef = useRef<HTMLDivElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const moreSelected = MORE_FORMATS.some((f) => settings?.formats.includes(f.id))

  useEffect(() => {
    if (moreSelected) setMoreOpen(true)
  }, [moreSelected])

  useEffect(() => {
    if (!exportOpen && !moreSelected) setMoreOpen(false)
  }, [exportOpen, moreSelected])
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

  useEffect(() => {
    if (!exportOpen) return
    const onPointer = (e: PointerEvent) => {
      if (!exportRef.current?.contains(e.target as Node)) setExportOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportOpen(false)
    }
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [exportOpen])

  useEffect(() => {
    if (!actionsOpen) return
    const onPointer = (e: PointerEvent) => {
      if (!actionsRef.current?.contains(e.target as Node)) setActionsOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActionsOpen(false)
    }
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [actionsOpen])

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
  const exportCount = selectedFormats.length
  const exportLabel = `Export ${exportCount} ${exportCount === 1 ? 'video' : 'videos'}`
  const stagePreviewId = previewId === 'landscape-hd' ? 'landscape' : previewId
  const previewFormat = STAGE_FORMATS.find((f) => f.id === stagePreviewId) ?? STAGE_FORMATS[0]

  const formats = settings.formats
  function toggleFormat(id: string) {
    update('formats', formats.includes(id) ? formats.filter((x) => x !== id) : [...formats, id])
  }

  const exportSupported = canExportVideo()

  return (
    <div className="editor">
      <div className="editor-body">
        <aside className="sidebar">
          <div className="editor-bar">
            <Link to="/" className="editor-brand" aria-label="All videos">
              <span className="editor-brand-icon">
                <TldrawMark />
                <BackArrow />
              </span>
            </Link>
            <input
              className="title-input"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              aria-label="Video name"
            />
            <div className="editor-bar-end">
              <span className={`save-state ${saveState}`}>
                <span className={saveState === 'saving' ? undefined : 'is-hidden'}>Saving…</span>
                <span className={saveState === 'error' ? undefined : 'is-hidden'}>Not saved</span>
                <span className={saveState === 'saved' ? undefined : 'is-hidden'}>Saved</span>
              </span>
              <div className="editor-menu" ref={actionsRef}>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="More actions"
                  aria-haspopup="menu"
                  aria-expanded={actionsOpen}
                  onClick={() => setActionsOpen((open) => !open)}
                >
                  ⋯
                </button>
                {actionsOpen && (
                  <div className="menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={async () => {
                        if (!id) return
                        setActionsOpen(false)
                        const copy = await duplicateProject(id)
                        if (copy) navigate(`/p/${copy.id}`)
                      }}
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="danger"
                      onClick={() => {
                        setActionsOpen(false)
                        setConfirmingDelete(true)
                      }}
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          <div className="sidebar-scroll">
          <Section title="Logo">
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
              <button
                type="button"
                className={`logo-file${replacing ? ' replacing' : ''}`}
                aria-expanded={replacing}
                onClick={() => setReplacing((open) => !open)}
              >
                <span className="logo-file-thumb">
                  <LogoThumb logo={logo} />
                </span>
                <span className="logo-file-name" title={logoName ?? ''}>
                  {logoName ?? 'Logo'}
                </span>
                <span className="logo-file-edit" aria-hidden>
                  <PencilIcon />
                </span>
              </button>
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
                  <span>SVG or transparent PNG are best</span>
                  <span>Drop it here</span>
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
              onChange={(style) => setSettings((current) => (current ? withStyleDefaults(current, style) : current))}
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
                  Shuffle logos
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
                  Shuffle positions
                  <ShuffleIcon />
                </button>
              </>
            )}
          </Section>

          {(settings.style === 'pen' || settings.style === 'wall') && <Section title="Text">
              <Field hint={`${Math.min(settings.captionText.length, PEN_CAPTION_LIMIT)}/${PEN_CAPTION_LIMIT}`}>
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
                    className={!isPenPreset(settings.captionText) ? 'active preset-add' : 'preset-add'}
                    aria-pressed={!isPenPreset(settings.captionText)}
                    onClick={() => {
                      if (isPenPreset(settings.captionText)) update('captionText', '')
                      customInputRef.current?.focus()
                    }}
                  >
                    Custom
                    <PlusIcon />
                  </button>
                </div>
                <input
                  ref={customInputRef}
                  className="input intro-text"
                  aria-label="Intro text"
                  placeholder="Type your own"
                  value={settings.captionText.slice(0, PEN_CAPTION_LIMIT)}
                  maxLength={PEN_CAPTION_LIMIT}
                  onChange={(e) => update('captionText', e.target.value.slice(0, PEN_CAPTION_LIMIT))}
                />
              </Field>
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
            </Section>}

          </div>
        </aside>

        <main className="editor-main">
          <Stage
            settings={settings}
            logo={logo}
            format={previewFormat}
            arrange={arrange}
            onDropFile={handleFile}
            corner={
              <div className="export-anchor" ref={exportRef}>
                <button
                  type="button"
                  className="button primary export-toggle"
                  aria-expanded={exportOpen}
                  aria-haspopup="true"
                  aria-controls="export-sizes"
                  onClick={() => setExportOpen((open) => !open)}
                >
                  Export
                  <ChevronIcon />
                </button>
                {exportOpen && (
                  <div className="export-menu" id="export-sizes">
                    <div className="formats">
                      <div className="most-used">
                        <p className="format-group field-label">Most used</p>
                        {DEFAULT_FORMATS.map((f) => (
                          <FormatOption
                            key={f.id}
                            format={f}
                            checked={settings.formats.includes(f.id)}
                            onChange={() => toggleFormat(f.id)}
                          />
                        ))}
                      </div>
                      <div className="more-accordion">
                        <button
                          type="button"
                          className="format-group field-label more-toggle"
                          aria-expanded={moreOpen}
                          aria-controls="export-more"
                          onClick={() => setMoreOpen((open) => !open)}
                        >
                          More sizes
                          <ChevronIcon />
                        </button>
                        {moreOpen && (
                          <div id="export-more">
                            {MORE_FORMATS.map((f) => (
                              <FormatOption
                                key={f.id}
                                format={f}
                                checked={settings.formats.includes(f.id)}
                                onChange={() => toggleFormat(f.id)}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    {!exportSupported && (
                      <p className="notice">Video export needs a recent version of Chrome, Edge or Safari.</p>
                    )}
                    <button
                      type="button"
                      className="button primary"
                      disabled={!logo || exportCount === 0 || !exportSupported}
                      title={!exportSupported ? 'Video export needs a recent version of Chrome, Edge or Safari' : undefined}
                      onClick={() => {
                        const generation = ++exportGen.current
                        exportAbort.current?.abort()
                        const controller = new AbortController()
                        exportAbort.current = controller
                        const formats = selectedFormats
                        // Ask for the files before opening the list. Updating the page while a
                        // save prompt is open makes the browser cancel it, and every video is skipped.
                        void collectExportWriters(name, formats, () => exportGen.current === generation && !controller.signal.aborted)
                          .then((plan) => {
                            if (exportGen.current !== generation) {
                              if (plan !== 'download') void Promise.all(plan.writers.map((writer) => writer.cancel()))
                              return
                            }
                            setExportOpen(false)
                            setExportPlan(plan)
                            setExporting(true)
                          })
                          .catch(() => {
                            if (exportGen.current === generation) setExportPlan('download')
                          })
                      }}
                    >
                      {exportLabel}
                    </button>
                  </div>
                )}
              </div>
            }
          >
            <SegmentedTrack className="segmented format-tabs" role="tablist" label="Preview size" active={previewFormat.id}>
              {STAGE_FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="tab"
                  aria-selected={f.id === previewFormat.id}
                  className={f.id === previewFormat.id ? 'active' : ''}
                  onClick={() => setPreviewId(f.id)}
                >
                  {f.ratio}
                </button>
              ))}
            </SegmentedTrack>
          </Stage>
        </main>
      </div>

      {exporting && (
        <ExportDialog
          projectName={name}
          settings={settings}
          logo={logo}
          formats={selectedFormats}
          plan={exportPlan}
          signal={exportAbort.current?.signal}
          onClose={() => {
            exportGen.current += 1
            exportAbort.current?.abort()
            const plan = exportPlan
            setExporting(false)
            setExportPlan(undefined)
            if (plan && plan !== 'download') void Promise.all(plan.writers.map((writer) => writer.cancel()))
          }}
        />
      )}
      {confirmingDelete && (
        <Modal title="Delete video" onClose={() => setConfirmingDelete(false)} width={360}>
          <p>Delete “{name}”? This can't be undone.</p>
          <div className="modal-actions">
            <button type="button" className="button" onClick={() => setConfirmingDelete(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="button danger"
              autoFocus
              onClick={async () => {
                if (!id) return
                await deleteProject(id)
                navigate('/')
              }}
            >
              Delete
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function BackArrow() {
  return (
    <svg className="editor-brand-back" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M10 5.75L3.75 12L10 18.25" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4.5 12H20.25" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M15.0294 3.82353L4.73262 14.1203C4.43786 14.4151 4.24257 14.7946 4.17404 15.2057L3.25 20.75L8.79426 19.826C9.20544 19.7574 9.58492 19.5621 9.87968 19.2674L20.1765 8.97059C21.5978 7.54927 21.5978 5.24485 20.1765 3.82353C18.7552 2.40221 16.4507 2.40221 15.0294 3.82353Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 5L19 10" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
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
      <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function FormatOption({ format, checked, onChange }: { format: Format; checked: boolean; onChange: () => void }) {
  return (
    <label className={`format ${checked ? 'checked' : ''}`}>
      <span className="format-text">
        <span className="format-title">{format.label}</span>
        <span className="format-use field-label">
          {format.ratio} · {format.width} × {format.height}
        </span>
      </span>
      <input type="checkbox" checked={checked} onChange={onChange} />
    </label>
  )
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
