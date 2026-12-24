-- Código de llegada: cada jugador aceptado tiene uno de 4 números en su app. Quien convocó
-- (el dueño en un partido abierto, el capitán en uno de equipo) lo escribe al recibirlo y
-- cobrarle; así queda verificado que jugó. Solo los partidos verificados suben de nivel.
alter table convocatoria_jugadores add column if not exists codigo char(4);
alter table convocatoria_jugadores add column if not exists llego_en timestamptz;
update convocatoria_jugadores set codigo = lpad((floor(random() * 10000))::int::text, 4, '0') where codigo is null;
comment on column convocatoria_jugadores.asistio is 'true = llegada verificada (código), false = no llegó, null = sin verificar';

-- Comisión de Cancheros por cada partido abierto: un % de lo que pagaron los jugadores que
-- llegaron. El dueño la paga por Nequi y un administrador la confirma; mientras deba, no puede
-- abrir otro partido abierto.
create table if not exists cobros_partido (
  id              uuid primary key default gen_random_uuid(),
  convocatoria_id uuid not null unique references convocatorias(id) on delete cascade,
  complejo_id     uuid not null references complejos(id),
  asistentes      int not null,
  aporte          int not null,
  recaudado       int not null,
  comision_pct    numeric(5,2) not null,
  valor           int not null check (valor >= 0),
  estado          text not null default 'pendiente' check (estado in ('pendiente', 'pagado', 'exonerado')),
  referencia      text check (char_length(referencia) <= 120),
  creado_en       timestamptz not null default now(),
  pagado_en       timestamptz
);
create index if not exists cobros_partido_pendientes on cobros_partido (complejo_id) where estado = 'pendiente';
