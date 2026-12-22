-- Datos de ejemplo (inventados). Coordenadas en el norte de Bogotá.
begin;
insert into usuarios (id, nombre, telefono, es_admin) values
  ('00000000-0000-0000-0000-000000000001', 'Admin Cancheros', '+573000000001', true),
  ('00000000-0000-0000-0000-000000000002', 'Dueño de ejemplo', '+573000000002', false),
  ('00000000-0000-0000-0000-000000000003', 'Jugador de ejemplo', '+573000000003', false)
on conflict do nothing;

update usuarios set ubicacion = st_setsrid(st_makepoint(-74.055, 4.690), 4326)::geography
 where id = '00000000-0000-0000-0000-000000000003';

insert into complejos (id, dueno_id, nombre, direccion, ciudad, ubicacion, aprobado) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'El Potrero',  'Calle 100 # 15-20', 'Bogotá', st_setsrid(st_makepoint(-74.050, 4.685), 4326)::geography, true),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002', 'Arena Norte', 'Calle 127 # 45-10', 'Bogotá', st_setsrid(st_makepoint(-74.060, 4.705), 4326)::geography, true),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002', 'Gol Center',  'Av. Suba # 95-30',  'Bogotá', st_setsrid(st_makepoint(-74.075, 4.700), 4326)::geography, true)
on conflict do nothing;

insert into canchas (id, complejo_id, nombre, tipo, techada, precio_hora) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Cancha 1', 'F5', true,   90000),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Cancha 2', 'F7', false, 150000),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'Cancha A', 'F5', true,  100000),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000002', 'Cancha B', 'F8', false, 220000),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000003', 'Cancha 1', 'F5', false,  85000),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000003', 'Cancha 2', 'F7', true,  140000)
on conflict do nothing;

-- Todas abren de 8:00 a medianoche, todos los días.
insert into horarios_apertura (cancha_id, dia_semana, abre, cierra)
select ca.id, d, '08:00', '00:00' from canchas ca, generate_series(0, 6) d
on conflict do nothing;

-- Noches de viernes y sábado, 20 % más caras en El Potrero Cancha 1.
insert into tarifas (cancha_id, dias, desde, hasta, precio_hora)
select '20000000-0000-0000-0000-000000000001', '{5,6}', '19:00', '23:59', 108000
where not exists (select 1 from tarifas where cancha_id = '20000000-0000-0000-0000-000000000001');
commit;
