import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogoThumb } from './LogoThumb'
import { hexToRgb } from '../lib/color'
import { createProject, putLogo, updateProject } from '../lib/db'
import { renderThumbnail } from '../lib/export'
import {
  ACCEPTED_TYPES,
  isAcceptedFile,
  logoPalettes,
  lowContrastShare,
  NEUTRAL_PALETTES,
  prepareLogo,
  themeForLogo,
  type PreparedLogo,
} from '../lib/logo'
import { loadSampleLogo, SAMPLE_LOGOS } from '../lib/samples'
import { type Palette, type Settings } from '../lib/types'
import { Modal } from './Modal'

export type TemplateEffects = Pick<Settings, 'style' | 'shape' | 'introWhen' | 'wallMotion'>

export function NewProjectDialog({
  onClose,
  template = null,
}: {
  onClose: () => void
  template?: TemplateEffects | null
}) {
  const [name, setName] = useState('')
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [uploadedName, setUploadedName] = useState<string | null>(null)
  const [preview, setPreview] = useState<PreparedLogo | null>(null)
  const [sampleName, setSampleName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const previewRequest = useRef(0)
  const navigate = useNavigate()

  async function chooseFile(file: File) {
    if (!isAcceptedFile(file)) {
      setError('Please choose an SVG or PNG file.')
      return
    }
    const request = ++previewRequest.current
    setError(null)
    setLogoFile(file)
    setUploadedName(file.name)
    setSampleName('')
    setPreview(null)
    try {
      const prepared = await prepareLogo(file)
      if (request !== previewRequest.current) return
      setPreview(prepared)
      setReplacing(false)
    } catch (e) {
      if (request !== previewRequest.current) return
      setLogoFile(null)
      setUploadedName(null)
      setPreview(null)
      setError((e as Error).message)
    }
  }

  async function chooseSample(fileName: string) {
    if (!fileName) {
      setSampleName('')
      if (!uploadedName) setLogoFile(null)
      return
    }
    const sample = SAMPLE_LOGOS.find((s) => s.fileName === fileName)
    if (!sample) return
    try {
      const file = await loadSampleLogo(sample)
      const prepared = await prepareLogo(file)
      previewRequest.current += 1
      setError(null)
      setLogoFile(file)
      setUploadedName(file.name)
      setPreview(prepared)
      setSampleName(fileName)
      setReplacing(false)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const prepared = logoFile ? (preview ?? (await prepareLogo(logoFile))) : null
      const project = await createProject(name)
      let settings = template ? { ...project.settings, ...template } : project.settings
      settings = {
        ...settings,
        captionText:
          settings.style === 'pen' ? 'New SDK customer' : settings.style === 'wall' ? 'Welcome on board' : '',
        ...(settings.style === 'pen' ? { captionFont: 'draw' as const, introWhen: 'after' as const } : {}),
      }
      if (logoFile && prepared) {
        await putLogo(project.id, logoFile)
        settings = withLogoColors(settings, prepared)
        const thumbnail = await renderThumbnail(settings, prepared)
        await updateProject(project.id, { settings, logoName: logoFile.name, thumbnail })
      } else if (template) {
        await updateProject(project.id, { settings })
      }
      navigate(`/p/${project.id}`, { state: { lightLogoNote: settings.theme === 'dark' } })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal title={template ? 'New from template' : 'New video'} onClose={onClose}>
      <form onSubmit={submit}>
        <label className="field">
          <span className="field-label">Customer name</span>
          <input
            className="input"
            autoFocus
            placeholder="Enter customer name"
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="field logo-field">
          <span className="field-label">Logo</span>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED_TYPES}
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) chooseFile(file)
              e.target.value = ''
            }}
          />
          {uploadedName && (
            <button
              type="button"
              className={`logo-file${replacing ? ' replacing' : ''}`}
              aria-expanded={replacing}
              onClick={() => setReplacing((open) => !open)}
            >
              <span className="logo-file-thumb">{preview && <LogoThumb logo={preview} />}</span>
              <span className="logo-file-name" title={uploadedName}>
                {uploadedName}
              </span>
              <span className="logo-file-edit" aria-hidden>
                <PencilIcon />
              </span>
            </button>
          )}
          {(!uploadedName || replacing) && (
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
                  if (file) chooseFile(file)
                }}
              >
                <UploadIcon />
                <strong>Upload logo</strong>
                <span>SVG or transparent PNG are best</span>
                <span>Drop it here</span>
              </button>
              {SAMPLE_LOGOS.length > 0 && (
                <>
                  <span className="logo-or">or</span>
                  <select className="input" aria-label="Try sample" value={sampleName} onChange={(e) => chooseSample(e.target.value)}>
                    <option value="">Try sample</option>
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
          {error && <p className="error small">{error}</p>}
        </div>
        <div className="modal-actions">
          <button type="button" className="button pill" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary pill icon-end" disabled={!name.trim() || busy}>
            Create
            <ChevronRightIcon />
          </button>
        </div>
      </form>
    </Modal>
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

function UploadIcon() {
  return (
    <svg className="logo-drop-icon" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M7.75 6.25L12 1.75L16.25 6.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 2.75V13.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7.75 9.75H6.75C5.64543 9.75 4.75 10.6454 4.75 11.75V18.25C4.75 19.3546 5.64543 20.25 6.75 20.25H17.25C18.3546 20.25 19.25 19.3546 19.25 18.25V11.75C19.25 10.6454 18.3546 9.75 17.25 9.75H16.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ChevronRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M14 5.75L20.25 12L14 18.25" stroke="currentColor" strokeWidth={(1.5 * 24) / 14} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M19.5 12H3.75" stroke="currentColor" strokeWidth={(1.5 * 24) / 14} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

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
