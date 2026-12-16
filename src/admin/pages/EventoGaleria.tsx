import { useEffect, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import { useParams } from 'react-router-dom'
import AdminLayout from '../components/AdminLayout'
import BackLink from '../components/BackLink'
import ConfirmDialog from '../components/ConfirmDialog'
import Toast from '../components/Toast'
import { useAdminEvents } from '../AdminEventsContext'
import { getEventStatus } from '../adminEventsTypes'
import type { EventGallery, GalleryPhoto, PhotoCheck } from '../eventGallery'
import {
  GALLERY_ACCEPT,
  GALLERY_MAX_PHOTOS,
  GALLERY_MIN_HEIGHT,
  GALLERY_MIN_WIDTH,
  checkPhoto,
  formatBytes,
  optimizePhoto,
  readImageSize,
} from '../eventGallery'
import {
  deleteGalleryPhoto,
  fetchGallery,
  saveGalleryOrder,
  setGalleryPublished,
  uploadGalleryPhoto,
} from '../eventGalleryApi'
import '../AdminAuth.css'
import '../AdminShared.css'
import './EventoGaleria.css'

interface PendingPhoto {
  id: string
  name: string
  bytes: number
  width: number
  height: number
  url: string
  check: PhotoCheck
}

function UploadIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" strokeLinecap="round" />
    </svg>
  )
}

function ArrowIcon({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d={direction === 'left' ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function StarIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M8 1.6l1.9 3.9 4.2.6-3 3 .7 4.2L8 11.3l-3.8 2 .7-4.2-3-3 4.2-.6L8 1.6Z" strokeLinejoin="round" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M2.5 4.5h11M6 4.5v-1a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1M3.5 4.5l.6 8.2a1.5 1.5 0 0 0 1.5 1.3h4.8a1.5 1.5 0 0 0 1.5-1.3l.6-8.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" strokeLinecap="round" />
    </svg>
  )
}

const VERDICT_META: Record<PhotoCheck['verdict'], { chip: string; className: string }> = {
  ok: { chip: 'Lista', className: 'galeria-check--ok' },
  recorte: { chip: 'Se recortará', className: 'galeria-check--warn' },
  pequena: { chip: 'No se subirá', className: 'galeria-check--error' },
  pesada: { chip: 'No se subirá', className: 'galeria-check--error' },
  formato: { chip: 'No se subirá', className: 'galeria-check--error' },
}

function formatLongDate(date: string | null): string {
  if (!date) return 'Fecha por confirmar'
  return new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(`${date}T00:00:00`),
  )
}

export default function EventoGaleria() {
  const { id = '' } = useParams()
  const { events, loading } = useAdminEvents()
  const event = events.find((e) => e.id === id)

  const [gallery, setGallery] = useState<EventGallery | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [pending, setPending] = useState<PendingPhoto[]>([])
  const [consent, setConsent] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropActive, setDropActive] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<GalleryPhoto | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchGallery(id)
      .then((next) => {
        if (cancelled) return
        setGallery(next)
        setConsent(next.consentAt !== null)
      })
      .catch((error) => {
        console.error(error)
        if (!cancelled) setLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (!event) {
    return (
      <AdminLayout>
        <BackLink to="/admin/eventos" label="Volver a eventos" />
        <p className="galeria-status">{loading ? 'Cargando evento…' : 'Evento no encontrado.'}</p>
      </AdminLayout>
    )
  }

  const finished = getEventStatus(event) === 'finalizado'
  const photos = gallery?.photos ?? []
  const remaining = GALLERY_MAX_PHOTOS - photos.length
  const uploadable = pending.filter((p) => !p.check.blocking)
  const willUpload = uploadable.slice(0, remaining)
  const leftOut = uploadable.length - willUpload.length

  async function addFiles(files: FileList | File[]) {
    const list = Array.from(files)
    const reviewed = await Promise.all(
      list.map(async (file, i) => {
        try {
          const { width, height, url } = await readImageSize(file)
          return {
            id: `${Date.now()}-${i}`,
            name: file.name,
            bytes: file.size,
            width,
            height,
            url,
            check: checkPhoto(file.type, file.size, width, height),
          }
        } catch {
          return null
        }
      }),
    )
    setPending((prev) => [...prev, ...reviewed.filter((p): p is PendingPhoto => p !== null)])
  }

  function onInputChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files) void addFiles(e.target.files)
    e.target.value = ''
  }

  function onDropFiles(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault()
    setDropActive(false)
    if (e.dataTransfer.files.length) void addFiles(e.dataTransfer.files)
  }

  function clearPending() {
    pending.forEach((p) => URL.revokeObjectURL(p.url))
    setPending([])
  }

  async function confirmUpload() {
    const queue = willUpload
    let uploaded = 0
    try {
      for (const p of queue) {
        setBusy(`Optimizando y subiendo ${uploaded + 1} de ${queue.length}…`)
        const blob = await optimizePhoto(p.url)
        const photo = await uploadGalleryPhoto(id, blob, photos.length + uploaded)
        uploaded += 1
        setGallery((g) => (g ? { ...g, photos: [...g.photos, photo] } : g))
      }
      setToast(uploaded === 1 ? 'Se subió 1 foto.' : `Se subieron ${uploaded} fotos.`)
      clearPending()
    } catch (error) {
      console.error(error)
      const done = new Set(queue.slice(0, uploaded).map((p) => p.id))
      setPending((prev) => prev.filter((p) => !done.has(p.id)))
      setToast(`No se pudo subir “${queue[uploaded]?.name ?? 'la foto'}”. Revisa tu conexión e intenta de nuevo.`)
    } finally {
      setBusy(null)
    }
  }

  async function move(photoId: string, to: number) {
    const next = [...photos]
    const from = next.findIndex((p) => p.id === photoId)
    if (from < 0 || to < 0 || to >= next.length || from === to) return
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    const previous = photos
    setGallery((g) => (g ? { ...g, photos: next } : g))
    try {
      await saveGalleryOrder(next)
    } catch (error) {
      console.error(error)
      setGallery((g) => (g ? { ...g, photos: previous } : g))
      setToast('No se pudo guardar el nuevo orden. Intenta de nuevo.')
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || !gallery) return
    setBusy('Eliminando foto…')
    try {
      await deleteGalleryPhoto(pendingDelete)
      const next = photos.filter((p) => p.id !== pendingDelete.id)
      let published = gallery.published
      if (next.length === 0 && published) {
        await setGalleryPublished(id, false)
        published = false
      }
      setGallery({ ...gallery, published, photos: next })
      if (next.length > 0) await saveGalleryOrder(next)
      setToast(next.length === 0 && gallery.published ? 'Foto eliminada. La galería quedó oculta porque no tiene fotos.' : 'Foto eliminada.')
    } catch (error) {
      console.error(error)
      setToast('No se pudo eliminar la foto. Intenta de nuevo.')
    } finally {
      setPendingDelete(null)
      setBusy(null)
    }
  }

  async function togglePublished(published: boolean) {
    if (!gallery) return
    setBusy(published ? 'Publicando…' : 'Ocultando…')
    try {
      const consentAt = await setGalleryPublished(id, published)
      setGallery({ ...gallery, published, consentAt: consentAt ?? gallery.consentAt })
      setToast(published ? 'La galería ya se ve en “Lo que vivimos”.' : 'La galería ya no se muestra en el sitio.')
    } catch (error) {
      console.error(error)
      setToast('No se pudo actualizar la galería. Intenta de nuevo.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <AdminLayout>
      <div className="galeria-page">
        <BackLink to="/admin/eventos" label="Volver a eventos" />

        <header className="galeria-header">
          <div>
            <p className="galeria-header__eyebrow">Lo que vivimos · Galería del evento</p>
            <h1 className="event-form__title">{event.title}</h1>
            <p className="galeria-header__meta">
              {formatLongDate(event.date)} · {event.place}
            </p>
          </div>
          {finished && gallery && (
            <span className={`status-pill ${gallery.published ? 'status-pill--publicado' : 'status-pill--borrador'}`}>
              {gallery.published ? 'Publicada en el sitio' : 'Sin publicar'}
            </span>
          )}
        </header>

        {!finished ? (
          <div className="galeria-locked">
            <span className="galeria-locked__icon">
              <LockIcon />
            </span>
            <h2>La galería aún no está disponible</h2>
            <p>
              Podrás subir las fotos de “Lo que vivimos” cuando el evento finalice ({formatLongDate(event.date)}).
            </p>
          </div>
        ) : loadFailed ? (
          <p className="galeria-status galeria-status--error">
            No pudimos cargar la galería. Recarga la página para intentarlo de nuevo.
          </p>
        ) : !gallery ? (
          <p className="galeria-status">Cargando galería…</p>
        ) : (
          <>
            <section className="galeria-card galeria-upload">
              <label
                className={`galeria-dropzone${dropActive ? ' galeria-dropzone--active' : ''}${remaining === 0 ? ' galeria-dropzone--full' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDropActive(true)
                }}
                onDragLeave={() => setDropActive(false)}
                onDrop={onDropFiles}
              >
                <input
                  type="file"
                  accept={GALLERY_ACCEPT}
                  multiple
                  disabled={remaining === 0 || busy !== null}
                  onChange={onInputChange}
                  className="galeria-dropzone__input"
                />
                <span className="galeria-dropzone__icon">
                  <UploadIcon />
                </span>
                <strong>
                  {remaining === 0 ? `Llegaste al máximo de ${GALLERY_MAX_PHOTOS} fotos` : 'Arrastra tus fotos aquí o selecciónalas'}
                </strong>
                <span className="galeria-dropzone__hint">
                  Vertical 4:5 · mínimo {GALLERY_MIN_WIDTH} × {GALLERY_MIN_HEIGHT} px · JPG, PNG o WebP · Máx. 15 MB
                </span>
                <span className="galeria-dropzone__hint">Las optimizamos automáticamente antes de publicarlas.</span>
                {remaining > 0 && <span className="btn btn--secondary galeria-dropzone__btn">Seleccionar fotos</span>}
              </label>

              <div className="galeria-quota">
                <div className="galeria-quota__row">
                  <span>
                    <strong>{photos.length}</strong> de {GALLERY_MAX_PHOTOS} fotos
                  </span>
                  <span className="galeria-quota__left">
                    {remaining === 0 ? 'Sin espacios disponibles' : remaining === 1 ? 'Queda 1 espacio' : `Quedan ${remaining} espacios`}
                  </span>
                </div>
                <div className="galeria-quota__bar">
                  <span style={{ width: `${(photos.length / GALLERY_MAX_PHOTOS) * 100}%` }} />
                </div>
              </div>
            </section>

            {pending.length > 0 && (
              <section className="galeria-card galeria-review" aria-labelledby="galeria-review-title">
                <div className="galeria-section-head">
                  <h2 id="galeria-review-title">Revisa antes de subir ({pending.length})</h2>
                  <p>Comprobamos el tamaño y las dimensiones de cada foto.</p>
                </div>

                <ul className="galeria-review__list">
                  {pending.map((p) => {
                    const meta = VERDICT_META[p.check.verdict]
                    return (
                      <li key={p.id} className="galeria-review__item">
                        <img src={p.url} alt="" className="galeria-review__thumb" />
                        <div className="galeria-review__info">
                          <span className="galeria-review__name">{p.name}</span>
                          <span className="galeria-review__dims">
                            {p.width} × {p.height} px · {formatBytes(p.bytes)}
                          </span>
                          <span className={`galeria-check ${meta.className}`}>
                            <b>{meta.chip}</b> {p.check.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="galeria-review__remove"
                          disabled={busy !== null}
                          onClick={() => {
                            URL.revokeObjectURL(p.url)
                            setPending((prev) => prev.filter((x) => x.id !== p.id))
                          }}
                          aria-label={`Quitar ${p.name}`}
                        >
                          Quitar
                        </button>
                      </li>
                    )
                  })}
                </ul>

                {leftOut > 0 && (
                  <p className="galeria-review__note">
                    {remaining === 1 ? 'Solo queda 1 espacio' : `Solo quedan ${remaining} espacios`}: {leftOut}{' '}
                    {leftOut === 1 ? 'foto quedará' : 'fotos quedarán'} por fuera. Quita las que no quieras subir.
                  </p>
                )}

                <div className="galeria-review__actions">
                  <button type="button" className="btn btn--secondary" onClick={clearPending} disabled={busy !== null}>
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={willUpload.length === 0 || busy !== null}
                    onClick={() => void confirmUpload()}
                  >
                    {busy ?? (willUpload.length === 1 ? 'Subir 1 foto' : `Subir ${willUpload.length} fotos`)}
                  </button>
                </div>
              </section>
            )}

            <section className="galeria-card" aria-labelledby="galeria-grid-title">
              <div className="galeria-section-head">
                <h2 id="galeria-grid-title">Fotos de la galería</h2>
                <p>Arrastra para cambiar el orden. La primera foto es la portada.</p>
              </div>

              {photos.length === 0 ? (
                <p className="galeria-empty">Todavía no hay fotos. Súbelas para armar la galería del evento.</p>
              ) : (
                <ol className="galeria-grid">
                  {photos.map((photo, i) => (
                    <li
                      key={photo.id}
                      className={`galeria-photo${dragId === photo.id ? ' galeria-photo--dragging' : ''}`}
                      draggable={busy === null}
                      onDragStart={() => setDragId(photo.id)}
                      onDragEnd={() => setDragId(null)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault()
                        if (dragId) void move(dragId, i)
                      }}
                    >
                      <img src={photo.url} alt={`Foto ${i + 1}`} draggable={false} />
                      <span className="galeria-photo__index">{i + 1}</span>
                      {i === 0 && <span className="galeria-photo__cover">Portada</span>}
                      <span className="galeria-photo__dims">
                        {photo.width} × {photo.height}
                      </span>
                      <div className="galeria-photo__actions">
                        <button type="button" onClick={() => void move(photo.id, i - 1)} disabled={i === 0 || busy !== null} aria-label="Mover a la izquierda">
                          <ArrowIcon direction="left" />
                        </button>
                        <button type="button" onClick={() => void move(photo.id, 0)} disabled={i === 0 || busy !== null} aria-label="Usar como portada">
                          <StarIcon />
                        </button>
                        <button
                          type="button"
                          onClick={() => void move(photo.id, i + 1)}
                          disabled={i === photos.length - 1 || busy !== null}
                          aria-label="Mover a la derecha"
                        >
                          <ArrowIcon direction="right" />
                        </button>
                        <button
                          type="button"
                          className="galeria-photo__delete"
                          onClick={() => setPendingDelete(photo)}
                          disabled={busy !== null}
                          aria-label="Eliminar foto"
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="galeria-card galeria-publish">
              <label className="galeria-consent">
                <input
                  type="checkbox"
                  checked={consent}
                  disabled={gallery.published}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                <span>
                  Confirmo que contamos con la autorización de uso de imagen de las personas que aparecen en las fotos y,
                  en el caso de niñas, niños y adolescentes, la de sus padres o representantes legales.
                </span>
              </label>

              <div className="galeria-publish__actions">
                {gallery.published ? (
                  <button type="button" className="btn btn--secondary" disabled={busy !== null} onClick={() => void togglePublished(false)}>
                    Ocultar del sitio
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={!consent || photos.length === 0 || busy !== null}
                    onClick={() => void togglePublished(true)}
                  >
                    Publicar en “Lo que vivimos”
                  </button>
                )}
              </div>
            </section>
          </>
        )}
      </div>

      {pendingDelete && (
        <ConfirmDialog
          tone="danger"
          title="¿Eliminar esta foto?"
          description={
            gallery?.published && photos.length === 1
              ? 'Es la única foto de la galería: al eliminarla, la galería dejará de mostrarse en el sitio.'
              : 'La foto se eliminará de la galería y del sitio. Esta acción no se puede deshacer.'
          }
          confirmLabel="Eliminar"
          loading={busy !== null}
          onConfirm={() => void confirmDelete()}
          onClose={() => setPendingDelete(null)}
        />
      )}

      {toast && <Toast message={toast} onDismiss={() => setToast(null)} />}
    </AdminLayout>
  )
}
