-- Algunas pasarelas no devuelven ciertos pagos por API (por ejemplo, Wompi con PSE o Nequi).
-- Esos reembolsos quedan "pendientes" hasta que un administrador los hace desde el panel
-- de la pasarela y los marca como hechos.
alter type estado_pago add value if not exists 'reembolso_pendiente';

alter table pagos add column if not exists nota text;
