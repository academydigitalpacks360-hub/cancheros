-- Convocatorias: "nos faltan jugadores" (la abre el capitán desde su reserva) y
-- "partido abierto" (la abre el dueño en una hora libre para llenar la cancha).

create table if not exists convocatorias (
  id          uuid primary key default gen_random_uuid(),
  tipo        text not null check (tipo in ('equipo', 'complejo')),
  reserva_id  uuid not null references reservas(id) on delete cascade,
  creador_id  uuid not null references usuarios(id),
  cupos       smallint not null check (cupos between 1 and 30),
  posicion    text check (posicion in ('arquero', 'defensa', 'mediocampista', 'delantero')),
  aporte      int not null default 0 check (aporte >= 0),   -- lo que pone cada jugador, se paga en efectivo o Nequi
  mensaje     text check (char_length(mensaje) <= 200),
  estado      text not null default 'abierta' check (estado in ('abierta', 'completa', 'cerrada')),
  creado_en   timestamptz not null default now()
);
-- Una sola convocatoria viva por reserva.
create unique index if not exists convocatorias_viva_por_reserva on convocatorias (reserva_id) where estado <> 'cerrada';
create index if not exists convocatorias_abiertas on convocatorias (estado) where estado = 'abierta';

create table if not exists convocatoria_jugadores (
  convocatoria_id uuid not null references convocatorias(id) on delete cascade,
  jugador_id      uuid not null references usuarios(id) on delete cascade,
  estado          text not null default 'pendiente' check (estado in ('pendiente', 'aceptado', 'rechazado', 'retirado')),
  asistio         boolean,     -- null = no se marcó (cuenta como que sí fue)
  calificacion    smallint check (calificacion between 1 and 5),  -- fair play que le da quien convocó
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  primary key (convocatoria_id, jugador_id)
);
create index if not exists convocatoria_jugadores_por_jugador on convocatoria_jugadores (jugador_id);
