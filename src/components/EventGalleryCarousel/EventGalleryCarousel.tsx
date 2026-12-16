import { useCallback, useEffect, useRef, useState } from 'react'
import type { GalleryPhoto } from '../../admin/eventGallery'
import './EventGalleryCarousel.css'

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" strokeLinecap="round" />
    </svg>
  )
}

function ChevronIcon({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d={direction === 'left' ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function SwipeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M9 11V6.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a5 5 0 0 1-4-2l-2.6-3.4a1.5 1.5 0 0 1 2.3-1.9L9 15" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 5h4M3 5l1.5-1.5M3 5l1.5 1.5M21 5h-4m4 0-1.5-1.5M21 5l-1.5 1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

interface EventGalleryCarouselProps {
  title: string
  subtitle: string
  photos: GalleryPhoto[]
  onClose: () => void
}

export default function EventGalleryCarousel({ title, subtitle, photos, onClose }: EventGalleryCarouselProps) {
  const [index, setIndex] = useState(0)
  const [showHint, setShowHint] = useState(true)
  const trackRef = useRef<HTMLDivElement>(null)
  const thumbsRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  const goTo = useCallback(
    (next: number) => {
      const track = trackRef.current
      if (!track) return
      const clamped = Math.max(0, Math.min(photos.length - 1, next))
      track.scrollTo({ left: clamped * track.clientWidth, behavior: 'smooth' })
    },
    [photos.length],
  )

  useEffect(() => {
    const timer = window.setTimeout(() => setShowHint(false), 4000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    closeRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') goTo(index + 1)
      if (e.key === 'ArrowLeft') goTo(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTo, index, onClose])

  useEffect(() => {
    const thumb = thumbsRef.current?.children[index] as HTMLElement | undefined
    thumb?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [index])

  function onScroll() {
    const track = trackRef.current
    if (!track) return
    const next = Math.round(track.scrollLeft / track.clientWidth)
    if (next !== index) setShowHint(false)
    setIndex(next)
  }

  return (
    <div className="gallery-carousel" role="dialog" aria-modal="true" aria-label={`Galería — ${title}`}>
      <header className="gallery-carousel__header">
        <div className="gallery-carousel__heading">
          <p className="gallery-carousel__subtitle">{subtitle}</p>
          <h2 className="gallery-carousel__title">{title}</h2>
        </div>
        <button ref={closeRef} type="button" className="gallery-carousel__close" onClick={onClose} aria-label="Cerrar galería">
          <CloseIcon />
        </button>
      </header>

      <div className="gallery-carousel__stage">
        <button
          type="button"
          className="gallery-carousel__arrow gallery-carousel__arrow--prev"
          onClick={() => goTo(index - 1)}
          disabled={index === 0}
          aria-label="Foto anterior"
        >
          <ChevronIcon direction="left" />
        </button>

        <div className="gallery-carousel__track" ref={trackRef} onScroll={onScroll}>
          {photos.map((photo, i) => (
            <figure className="gallery-carousel__slide" key={photo.id} aria-hidden={i !== index}>
              <img
                src={photo.url}
                alt={`${title} — foto ${i + 1} de ${photos.length}`}
                loading={Math.abs(i - index) <= 1 ? 'eager' : 'lazy'}
                draggable={false}
              />
            </figure>
          ))}
        </div>

        {showHint && photos.length > 1 && (
          <p className="gallery-carousel__hint" aria-hidden="true">
            <SwipeIcon />
            Desliza para ver más fotos
          </p>
        )}

        <button
          type="button"
          className="gallery-carousel__arrow gallery-carousel__arrow--next"
          onClick={() => goTo(index + 1)}
          disabled={index === photos.length - 1}
          aria-label="Foto siguiente"
        >
          <ChevronIcon direction="right" />
        </button>
      </div>

      <footer className="gallery-carousel__footer">
        <p className="gallery-carousel__counter" aria-live="polite">
          Foto {index + 1} de {photos.length}
        </p>
        <div className="gallery-carousel__nav">
          <button
            type="button"
            className="gallery-carousel__nav-btn"
            onClick={() => goTo(index - 1)}
            disabled={index === 0}
            aria-label="Foto anterior"
          >
            <ChevronIcon direction="left" />
          </button>
          <div className="gallery-carousel__dots">
            {photos.map((photo, i) => (
              <button
                type="button"
                key={photo.id}
                className={`gallery-carousel__dot${i === index ? ' gallery-carousel__dot--active' : ''}`}
                onClick={() => goTo(i)}
                aria-label={`Ver foto ${i + 1}`}
                aria-current={i === index}
              />
            ))}
          </div>
          <button
            type="button"
            className="gallery-carousel__nav-btn"
            onClick={() => goTo(index + 1)}
            disabled={index === photos.length - 1}
            aria-label="Foto siguiente"
          >
            <ChevronIcon direction="right" />
          </button>
        </div>
        <div className="gallery-carousel__thumbs" ref={thumbsRef}>
          {photos.map((photo, i) => (
            <button
              type="button"
              key={photo.id}
              className={`gallery-carousel__thumb${i === index ? ' gallery-carousel__thumb--active' : ''}`}
              onClick={() => goTo(i)}
              aria-label={`Ver foto ${i + 1}`}
              aria-current={i === index}
            >
              <img src={photo.url} alt="" loading="lazy" draggable={false} />
            </button>
          ))}
        </div>
      </footer>
    </div>
  )
}
