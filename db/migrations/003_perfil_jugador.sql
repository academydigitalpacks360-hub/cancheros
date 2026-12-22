-- Perfil de jugador para su cromo: número de camiseta, posición y foto.
alter table usuarios
  add column if not exists numero_camiseta smallint check (numero_camiseta between 0 and 99),
  add column if not exists posicion text check (posicion in ('arquero', 'defensa', 'mediocampista', 'delantero')),
  add column if not exists foto_version int not null default 0;

-- La foto va aparte para no cargarla en cada consulta de usuarios. Se guarda ya reducida
-- por la app (unos 600 px de ancho, ~100 KB).
create table if not exists fotos_perfil (
  usuario_id     uuid primary key references usuarios(id) on delete cascade,
  tipo           text not null check (tipo in ('image/jpeg', 'image/png')),
  imagen         bytea not null,
  actualizado_en timestamptz not null default now()
);
