-- "Lo que vivimos": baja el tope de la galería de 7 a 3 fotos por evento.
-- Requiere 011. Pega este script en Supabase → SQL Editor → New query → Run.
-- Seguro de ejecutar más de una vez. Las galerías que ya tengan más de 3
-- fotos las conservan; solo se bloquea subir nuevas por encima del tope.

create or replace function public.event_photos_enforce_limit()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from public.event_photos where event_id = new.event_id) >= 3 then
    raise exception 'Cada evento admite máximo 3 fotos en su galería.';
  end if;
  return new;
end;
$$;
