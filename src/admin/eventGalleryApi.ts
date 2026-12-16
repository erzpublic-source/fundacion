import { supabase } from '../lib/supabaseClient'
import type { EventGallery, GalleryPhoto } from './eventGallery'
import { EMPTY_GALLERY, GALLERY_MIN_HEIGHT, GALLERY_MIN_WIDTH } from './eventGallery'

const BUCKET = 'event-gallery'

interface PhotoRow {
  id: string
  event_id: string
  storage_path: string
  url: string
  width: number
  height: number
  position: number
}

interface GalleryEventRow {
  id: string
  gallery_published: boolean | null
  gallery_consent_at: string | null
}

function toPhoto(row: PhotoRow): GalleryPhoto {
  return { id: row.id, url: row.url, storagePath: row.storage_path, width: row.width, height: row.height }
}

/**
 * Every gallery the current viewer may see (RLS: the public only gets
 * published galleries of published events). Resolves to {} instead of
 * throwing, so a missing migration or a network blip never breaks the
 * page around it.
 */
export async function fetchGalleries(): Promise<Record<string, EventGallery>> {
  const [eventsResult, photosResult] = await Promise.all([
    supabase.from('events').select('id, gallery_published, gallery_consent_at'),
    supabase.from('event_photos').select('*').order('position', { ascending: true }),
  ])
  if (eventsResult.error || photosResult.error) {
    console.error(eventsResult.error ?? photosResult.error)
    return {}
  }

  const galleries: Record<string, EventGallery> = {}
  for (const row of eventsResult.data as GalleryEventRow[]) {
    galleries[row.id] = { published: Boolean(row.gallery_published), consentAt: row.gallery_consent_at, photos: [] }
  }
  for (const row of photosResult.data as PhotoRow[]) {
    galleries[row.event_id] ??= { ...EMPTY_GALLERY, photos: [] }
    galleries[row.event_id].photos.push(toPhoto(row))
  }
  return galleries
}

export async function fetchGallery(eventId: string): Promise<EventGallery> {
  const [eventResult, photosResult] = await Promise.all([
    supabase.from('events').select('id, gallery_published, gallery_consent_at').eq('id', eventId).single(),
    supabase.from('event_photos').select('*').eq('event_id', eventId).order('position', { ascending: true }),
  ])
  if (eventResult.error) throw eventResult.error
  if (photosResult.error) throw photosResult.error
  const event = eventResult.data as GalleryEventRow
  return {
    published: Boolean(event.gallery_published),
    consentAt: event.gallery_consent_at,
    photos: (photosResult.data as PhotoRow[]).map(toPhoto),
  }
}

export async function uploadGalleryPhoto(eventId: string, blob: Blob, position: number): Promise<GalleryPhoto> {
  const extension = blob.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${eventId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type })
  if (uploadError) throw uploadError
  const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(path)

  const { data, error } = await supabase
    .from('event_photos')
    .insert({
      event_id: eventId,
      storage_path: path,
      url: urlData.publicUrl,
      width: GALLERY_MIN_WIDTH,
      height: GALLERY_MIN_HEIGHT,
      position,
    })
    .select()
    .single()
  if (error) {
    void supabase.storage.from(BUCKET).remove([path])
    throw error
  }
  return toPhoto(data as PhotoRow)
}

export async function deleteGalleryPhoto(photo: GalleryPhoto): Promise<void> {
  const { error } = await supabase.from('event_photos').delete().eq('id', photo.id)
  if (error) throw error
  void supabase.storage.from(BUCKET).remove([photo.storagePath])
}

export async function saveGalleryOrder(photos: GalleryPhoto[]): Promise<void> {
  const results = await Promise.all(
    photos.map((photo, position) => supabase.from('event_photos').update({ position }).eq('id', photo.id)),
  )
  const failed = results.find((r) => r.error)
  if (failed?.error) throw failed.error
}

export async function setGalleryPublished(eventId: string, published: boolean): Promise<string | null> {
  const patch: Record<string, unknown> = { gallery_published: published }
  const consentAt = published ? new Date().toISOString() : undefined
  if (consentAt) patch.gallery_consent_at = consentAt
  const { error } = await supabase.from('events').update(patch).eq('id', eventId)
  if (error) throw error
  return consentAt ?? null
}

/** Photo rows cascade-delete with their event; this clears the files left in Storage. */
export async function removeGalleryFiles(eventId: string): Promise<void> {
  const { data } = await supabase.storage.from(BUCKET).list(eventId)
  const paths = (data ?? []).map((file) => `${eventId}/${file.name}`)
  if (paths.length > 0) await supabase.storage.from(BUCKET).remove(paths)
}
