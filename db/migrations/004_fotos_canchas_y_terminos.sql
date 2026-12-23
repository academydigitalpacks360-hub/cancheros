-- Fotos de cada cancha (las sube el dueño, hasta 6) y aceptación de términos.

create table if not exists fotos_cancha (
  id         uuid primary key default gen_random_uuid(),
  cancha_id  uuid not null references canchas(id) on delete cascade,
  orden      int  not null default 0,
  tipo       text not null check (tipo in ('image/jpeg', 'image/png')),
  imagen     bytea not null,
  creado_en  timestamptz not null default now()
);
create index if not exists fotos_cancha_por_cancha on fotos_cancha (cancha_id, orden);

-- La columna vieja de URLs nunca se usó: las fotos ahora viven en fotos_cancha.
alter table canchas drop column if exists fotos;

-- Cuándo aceptó el usuario los términos y la política de privacidad (prueba de la autorización, Ley 1581 de 2012).
alter table usuarios add column if not exists acepto_terminos_en timestamptz;
