import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
  const [sampleName, setSampleName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()

  function chooseFile(file: File) {
    if (!isAcceptedFile(file)) {
      setError('Please choose an SVG or PNG file.')
      return
    }
    setError(null)
    setLogoFile(file)
    setUploadedName(file.name)
    setSampleName('')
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
      setError(null)
      setLogoFile(file)
      setUploadedName(null)
      setSampleName(fileName)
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
      let prepared: PreparedLogo | null = null
      if (logoFile) prepared = await prepareLogo(logoFile)
      const project = await createProject(name)
      let settings = template ? { ...project.settings, ...template } : project.settings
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
        <div className="field">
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
          {uploadedName ? (
            <div className="logo-choice">
              <span className="logo-file-name" title={uploadedName}>
                {uploadedName}
              </span>
              <button type="button" className="button small" onClick={() => fileInput.current?.click()}>
                Replace
              </button>
            </div>
          ) : (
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
              <strong>Upload logo</strong>
              <span>SVG or transparent PNG are best</span>
              <span>Drop it here</span>
            </button>
          )}
          {SAMPLE_LOGOS.length > 0 && (
            <>
              <span className="logo-or">or</span>
              <select className="input" aria-label="Use a sample logo" value={sampleName} onChange={(e) => chooseSample(e.target.value)}>
              <option value="">Use a sample logo…</option>
              {SAMPLE_LOGOS.map((s) => (
                <option key={s.fileName} value={s.fileName}>
                  {s.name}
                </option>
              ))}
              </select>
            </>
          )}
          {error && <p className="error small">{error}</p>}
        </div>
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary" disabled={!name.trim() || busy}>
            Create
          </button>
        </div>
      </form>
    </Modal>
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
