-- Fallas de vehículos: se reportan con el QR del vehículo y se mandan al taller con un informe.
-- No pasan por PC Solution ni cuentan en los tiempos acordados de TI.
ALTER TABLE casos ADD COLUMN ambito TEXT DEFAULT 'ti';
ALTER TABLE casos ADD COLUMN km INTEGER;
ALTER TABLE casos ADD COLUMN taller TEXT;
