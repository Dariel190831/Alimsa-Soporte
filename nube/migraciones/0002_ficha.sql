-- Ficha técnica por categoría (JSON con los campos propios de cada tipo de equipo)
ALTER TABLE equipos ADD COLUMN ficha TEXT DEFAULT '{}';
UPDATE equipos SET ficha='{}' WHERE ficha IS NULL;
-- Datos básicos de los equipos de ejemplo, sacados de su nombre (se pueden completar desde la app)
UPDATE equipos SET ficha='{"subtipo":"Laptop","marca":"HP","modelo":"ProBook"}' WHERE id='PC-01' AND ficha='{}' AND nombre='Laptop HP ProBook';
UPDATE equipos SET ficha='{"subtipo":"Laptop","marca":"Dell","modelo":"Latitude"}' WHERE id='PC-02' AND ficha='{}' AND nombre='Laptop Dell Latitude';
UPDATE equipos SET ficha='{"subtipo":"Escritorio","marca":"Lenovo","modelo":"ThinkCentre"}' WHERE id='PC-03' AND ficha='{}' AND nombre='Desktop Lenovo ThinkCentre';
UPDATE equipos SET ficha='{"subtipo":"Laptop","marca":"Acer","modelo":"Aspire"}' WHERE id='PC-04' AND ficha='{}' AND nombre='Laptop Acer Aspire';
UPDATE equipos SET ficha='{"subtipo":"Laptop","marca":"HP","modelo":"240"}' WHERE id='PC-05' AND ficha='{}' AND nombre='Laptop HP 240';
UPDATE equipos SET ficha='{"subtipo":"Tinta continua","marca":"Epson","modelo":"L3250","color":"A color","funcion":"Multifuncional (imprime, copia y escanea)","conexion":"Wi-Fi"}' WHERE id='IMP-01' AND ficha='{}' AND nombre='Impresora Epson L3250';
UPDATE equipos SET ficha='{"subtipo":"Grabador (DVR/NVR)","marca":"Hikvision","canales":36}' WHERE id='CAM-01' AND ficha='{}' AND nombre='Grabador Hikvision 36 canales';
UPDATE equipos SET ficha='{"subtipo":"Router","proveedor":"Claro"}' WHERE id='RED-01' AND ficha='{}' AND nombre='Router Claro (principal)';
UPDATE equipos SET ficha='{"subtipo":"Router","proveedor":"Multicable"}' WHERE id='RED-02' AND ficha='{}' AND nombre='Router Multicable (respaldo)';
