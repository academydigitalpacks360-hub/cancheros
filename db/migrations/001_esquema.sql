-- Cancha Ya: esquema inicial
-- PostgreSQL 15+ con PostGIS. Montos en pesos enteros (COP). Horas en timestamptz;
-- cada complejo guarda su zona horaria para armar las franjas en hora local.

create extension if not exists postgis;
create extension if not exists btree_gist;   -- para la regla "dos reservas no se cruzan"
create extension if not exists citext;

create type tipo_cancha    as enum ('F5','F6','F7','F8','F9','F11');
create type origen_reserva as enum ('app','manual','bloqueo');  -- bloqueo = mantenimiento, evento, etc.
create type estado_reserva as enum ('pendiente_pago','confirmada','cancelada','expirada','completada','no_show');
create type tipo_pago      as enum ('anticipo','total','saldo','parte','reembolso');
create type estado_pago    as enum ('pendiente','aprobado','rechazado','reembolsado');

-- ---------------------------------------------------------------- usuarios
create table usuarios (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null default '',
  telefono    text not null unique check (telefono ~ '^\+[0-9]{8,15}$'),
  email       citext unique,
  es_admin    boolean not null default false,
  ubicacion   geography(Point,4326),          -- última ubicación conocida, para avisos de relámpago
  creado_en   timestamptz not null default now()
);
create index usuarios_ubicacion_idx on usuarios using gist (ubicacion);

create table dispositivos (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references usuarios(id) on delete cascade,
  token         text not null unique,
  plataforma    text not null check (plataforma in ('ios','android','web')),
  actualizado_en timestamptz not null default now()
);

create table otp_codigos (
  id          uuid primary key default gen_random_uuid(),
  telefono    text not null,
  codigo_hash text not null,
  intentos    int  not null default 0,
  usado       boolean not null default false,
  expira_en   timestamptz not null,
  creado_en   timestamptz not null default now()
);
create index otp_telefono_idx on otp_codigos (telefono, creado_en desc);

-- ---------------------------------------------------------------- complejos y canchas
create table complejos (
  id                       uuid primary key default gen_random_uuid(),
  dueno_id                 uuid not null references usuarios(id),
  nombre                   text not null,
  direccion                text not null,
  ciudad                   text not null,
  ubicacion                geography(Point,4326) not null,
  telefono                 text,
  zona_horaria             text not null default 'America/Bogota',
  anticipo_pct             int  not null default 30  check (anticipo_pct between 0 and 100),
  cancelacion_gratis_horas int  not null default 3   check (cancelacion_gratis_horas >= 0),
  comision_pct             numeric(5,2) not null default 10 check (comision_pct between 0 and 100),
  aprobado                 boolean not null default false,  -- lo aprueba un admin antes de salir en la app
  activo                   boolean not null default true,
  creado_en                timestamptz not null default now()
);
create index complejos_ubicacion_idx on complejos using gist (ubicacion);
create index complejos_dueno_idx on complejos (dueno_id);

create table canchas (
  id           uuid primary key default gen_random_uuid(),
  complejo_id  uuid not null references complejos(id) on delete cascade,
  nombre       text not null,
  tipo         tipo_cancha not null,
  techada      boolean not null default false,
  superficie   text not null default 'sintetica',
  precio_hora  int  not null check (precio_hora > 0),
  duracion_min int  not null default 60 check (duracion_min between 30 and 180 and duracion_min % 30 = 0),
  fotos        text[] not null default '{}',
  activa       boolean not null default true,
  creado_en    timestamptz not null default now(),
  unique (complejo_id, nombre)
);

-- Horario de apertura por día (0 = domingo). cierra <= abre significa que cierra pasada la medianoche.
create table horarios_apertura (
  cancha_id  uuid not null references canchas(id) on delete cascade,
  dia_semana smallint not null check (dia_semana between 0 and 6),
  abre       time not null,
  cierra     time not null,
  primary key (cancha_id, dia_semana)
);

-- Precios distintos por franja (p. ej. noches y fines de semana más caros).
create table tarifas (
  id          uuid primary key default gen_random_uuid(),
  cancha_id   uuid not null references canchas(id) on delete cascade,
  dias        smallint[] not null,
  desde       time not null,
  hasta       time not null,
  precio_hora int  not null check (precio_hora > 0),
  check (hasta > desde)
);

-- ---------------------------------------------------------------- ofertas relámpago
create table ofertas_relampago (
  id            uuid primary key default gen_random_uuid(),
  cancha_id     uuid not null references canchas(id) on delete cascade,
  horario       tstzrange not null,
  descuento_pct int  not null check (descuento_pct between 5 and 90),
  creada_por    uuid references usuarios(id),
  activa        boolean not null default true,
  creado_en     timestamptz not null default now(),
  exclude using gist (cancha_id with =, horario with &&) where (activa)
);

-- ---------------------------------------------------------------- reservas
create table reservas (
  id                 uuid primary key default gen_random_uuid(),
  codigo             text not null unique default ('CY-' || upper(substr(md5(gen_random_uuid()::text), 1, 6))),
  cancha_id          uuid not null references canchas(id),
  jugador_id         uuid references usuarios(id),
  nombre_contacto    text,
  telefono_contacto  text,
  origen             origen_reserva not null,
  estado             estado_reserva not null default 'pendiente_pago',
  horario            tstzrange not null check (not isempty(horario)),
  precio_lista       int not null default 0 check (precio_lista >= 0),
  descuento          int not null default 0 check (descuento >= 0),
  precio_total       int not null default 0 check (precio_total >= 0),
  anticipo           int not null default 0 check (anticipo >= 0),
  pagado             int not null default 0 check (pagado >= 0),
  oferta_id          uuid references ofertas_relampago(id),
  expira_en          timestamptz,                -- solo para apartados sin pagar
  creado_por         uuid references usuarios(id),
  creado_en          timestamptz not null default now(),
  cancelado_en       timestamptz,
  motivo_cancelacion text,
  check (origen <> 'app' or jugador_id is not null),
  check (estado <> 'pendiente_pago' or expira_en is not null),

  -- La regla central: en una misma cancha, dos reservas vivas nunca se cruzan.
  -- La base de datos lo garantiza aunque lleguen mil pedidos al mismo tiempo.
  exclude using gist (cancha_id with =, horario with &&)
    where (estado in ('pendiente_pago','confirmada','completada','no_show'))
);
create index reservas_jugador_idx on reservas (jugador_id, creado_en desc);
create index reservas_cancha_inicio_idx on reservas (cancha_id, lower(horario));
create index reservas_apartados_idx on reservas (expira_en) where estado = 'pendiente_pago';

-- Para dividir el pago entre el equipo (fase 2).
create table participantes (
  reserva_id  uuid not null references reservas(id) on delete cascade,
  usuario_id  uuid not null references usuarios(id),
  monto_parte int  not null default 0,
  pagado      boolean not null default false,
  unido_en    timestamptz not null default now(),
  primary key (reserva_id, usuario_id)
);

-- ---------------------------------------------------------------- pagos
create table pagos (
  id             uuid primary key default gen_random_uuid(),
  reserva_id     uuid not null references reservas(id),
  usuario_id     uuid references usuarios(id),
  tipo           tipo_pago not null,
  monto          int  not null check (monto > 0),
  metodo         text not null,
  proveedor      text not null,
  proveedor_ref  text,
  estado         estado_pago not null default 'pendiente',
  pago_origen_id uuid references pagos(id),      -- en reembolsos, el pago que se devuelve
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (proveedor, proveedor_ref)
);
create index pagos_reserva_idx on pagos (reserva_id);

-- ---------------------------------------------------------------- reseñas y avisos
create table resenas (
  id          uuid primary key default gen_random_uuid(),
  reserva_id  uuid not null unique references reservas(id),
  complejo_id uuid not null references complejos(id),
  jugador_id  uuid not null references usuarios(id),
  estrellas   smallint not null check (estrellas between 1 and 5),
  comentario  text,
  creado_en   timestamptz not null default now()
);
create index resenas_complejo_idx on resenas (complejo_id);

-- Bandeja de salida: un proceso aparte las envía por push o WhatsApp.
create table notificaciones (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references usuarios(id) on delete cascade,
  tipo        text not null,
  titulo      text not null,
  cuerpo      text not null,
  datos       jsonb not null default '{}',
  enviada_en  timestamptz,
  creado_en   timestamptz not null default now()
);
create index notificaciones_pendientes_idx on notificaciones (creado_en) where enviada_en is null;

-- ---------------------------------------------------------------- funciones
-- Precio de una franja que empieza en p_inicio (aplica tarifas especiales si hay).
create function precio_franja(p_cancha uuid, p_inicio timestamptz) returns int
language sql stable as $$
  select (coalesce(
      (select t.precio_hora
         from tarifas t
        where t.cancha_id = ca.id
          and extract(dow from p_inicio at time zone co.zona_horaria)::smallint = any (t.dias)
          and (p_inicio at time zone co.zona_horaria)::time >= t.desde
          and (p_inicio at time zone co.zona_horaria)::time <  t.hasta
        order by t.desde desc limit 1),
      ca.precio_hora) * ca.duracion_min / 60)::int
  from canchas ca join complejos co on co.id = ca.complejo_id
  where ca.id = p_cancha
$$;

-- Franjas de un día (fecha local del complejo) con su estado y precio final.
-- estado: libre | relampago | en_pago | ocupada | pasada
create function disponibilidad(p_cancha uuid, p_fecha date)
returns table (inicio timestamptz, fin timestamptz, estado text, precio_lista int,
               descuento_pct int, precio int, reserva_id uuid, oferta_id uuid)
language sql stable as $$
  with base as (
    select ca.id, ca.duracion_min, co.zona_horaria as tz, h.abre, h.cierra
      from canchas ca
      join complejos co on co.id = ca.complejo_id
      join horarios_apertura h on h.cancha_id = ca.id and h.dia_semana = extract(dow from p_fecha)::int
     where ca.id = p_cancha and ca.activa
  ), franjas as (
    select b.id, s as inicio, s + make_interval(mins => b.duracion_min) as fin
      from base b,
           generate_series(
             (p_fecha + b.abre) at time zone b.tz,
             ((p_fecha + b.cierra + case when b.cierra <= b.abre then interval '1 day' else interval '0' end)
               at time zone b.tz) - make_interval(mins => b.duracion_min),
             make_interval(mins => b.duracion_min)) s
  )
  select f.inicio, f.fin,
         case when r.id is not null then case when r.estado = 'pendiente_pago' then 'en_pago' else 'ocupada' end
              when f.inicio < now() then 'pasada'
              when o.id is not null then 'relampago'
              else 'libre' end,
         p.lista,
         coalesce(o.descuento_pct, 0),
         ((p.lista * (100 - coalesce(o.descuento_pct, 0)) / 100 + 50) / 100 * 100)::int,
         r.id,
         o.id
    from franjas f
    cross join lateral (select precio_franja(f.id, f.inicio) as lista) p
    left join lateral (
      select r.id, r.estado from reservas r
       where r.cancha_id = f.id and r.horario && tstzrange(f.inicio, f.fin)
         and (r.estado in ('confirmada','completada','no_show')
              or (r.estado = 'pendiente_pago' and r.expira_en > now()))
       limit 1) r on true
    left join lateral (
      select o.id, o.descuento_pct from ofertas_relampago o
       where o.cancha_id = f.id and o.activa and o.horario && tstzrange(f.inicio, f.fin)
       limit 1) o on true
   order by f.inicio
$$;
