-- "Lo que vivimos": galería de fotos de un evento ya finalizado.
-- Máximo de fotos por evento: ver 012 (hoy 3); las fotos llegan ya optimizadas (WebP
-- 1080×1350) desde el admin. Pega este script en Supabase → SQL Editor →
-- New query → Run. Seguro de ejecutar más de una vez.

alter table public.events add column if not exists gallery_published boolean not null default false;
-- Cuándo el admin confirmó la autorización de uso de imagen al publicar.
alter table public.events add column if not exists gallery_consent_at timestamptz;

create table if not exists public.event_photos (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  storage_path text not null,
  url text not null,
  width integer not null,
  height integer not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists event_photos_event_id_idx on public.event_photos (event_id, position);

-- Límite duro de 7 fotos por evento, aunque el admin ya lo valida.
create or replace function public.event_photos_enforce_limit()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from public.event_photos where event_id = new.event_id) >= 7 then
    raise exception 'Cada evento admite máximo 7 fotos en su galería.';
  end if;
  return new;
end;
$$;

drop trigger if exists event_photos_limit on public.event_photos;
create trigger event_photos_limit
  before insert on public.event_photos
  for each row execute function public.event_photos_enforce_limit();

alter table public.event_photos enable row level security;

-- El público solo ve fotos de galerías publicadas de eventos publicados;
-- el admin autenticado ve y gestiona todo.
drop policy if exists "event_photos_select" on public.event_photos;
create policy "event_photos_select" on public.event_photos
  for select
  using (
    auth.role() = 'authenticated'
    or exists (
      select 1 from public.events e
      where e.id = event_photos.event_id and e.published and e.gallery_published
    )
  );

drop policy if exists "event_photos_write_admin" on public.event_photos;
create policy "event_photos_write_admin" on public.event_photos
  for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

-- Storage: bucket público, imágenes ya optimizadas de hasta 2 MB (WebP, o
-- JPEG en navegadores que no generan WebP).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-gallery', 'event-gallery', true, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = true, file_size_limit = 2097152, allowed_mime_types = array['image/webp', 'image/jpeg'];

drop policy if exists "event_gallery_public_read" on storage.objects;
create policy "event_gallery_public_read" on storage.objects
  for select
  using (bucket_id = 'event-gallery');

drop policy if exists "event_gallery_admin_insert" on storage.objects;
create policy "event_gallery_admin_insert" on storage.objects
  for insert
  with check (bucket_id = 'event-gallery' and auth.role() = 'authenticated');

drop policy if exists "event_gallery_admin_delete" on storage.objects;
create policy "event_gallery_admin_delete" on storage.objects
  for delete
  using (bucket_id = 'event-gallery' and auth.role() = 'authenticated');
