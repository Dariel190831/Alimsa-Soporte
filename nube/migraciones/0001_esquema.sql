-- Alimsa Soporte en Cloudflare D1 (SQLite): mismo esquema que la versión local (datos/alimsa.db)
CREATE TABLE IF NOT EXISTS usuarios(id INTEGER PRIMARY KEY, usuario TEXT UNIQUE NOT NULL, nombre TEXT NOT NULL, rol TEXT NOT NULL, hash TEXT NOT NULL, activo INTEGER DEFAULT 1, cambiar_clave INTEGER DEFAULT 1, ntfy TEXT, telegram TEXT, creado TEXT, area TEXT, solicitud INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sesiones(token TEXT PRIMARY KEY, usuario_id INTEGER, expira TEXT);
CREATE TABLE IF NOT EXISTS equipos(id TEXT PRIMARY KEY, nombre TEXT, tipo TEXT, ubic TEXT, resp TEXT, critico INTEGER DEFAULT 0, uso TEXT, so TEXT, sw TEXT DEFAULT '[]', compra TEXT, activo INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS casos(id TEXT PRIMARY KEY, equipo TEXT, descr TEXT, cat TEXT, quien TEXT, quien_id INTEGER, fecha TEXT, estado TEXT, prioridad TEXT, orden TEXT, monto REAL DEFAULT 0, atencion TEXT, autoriza TEXT, solucion TEXT, resuelto TEXT, confirmado INTEGER DEFAULT 0, cierre_auto INTEGER DEFAULT 0, av TEXT DEFAULT '{}', anulado TEXT, ejemplo INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS historial(id INTEGER PRIMARY KEY, caso TEXT, fecha TEXT, texto TEXT, auto INTEGER DEFAULT 0, usuario TEXT);
CREATE TABLE IF NOT EXISTS reglas(id TEXT PRIMARY KEY, orden INTEGER, nombre TEXT, cuando TEXT, accion TEXT, hallazgo TEXT, activa INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS avisos(id INTEGER PRIMARY KEY, fecha TEXT, regla TEXT, para TEXT, texto TEXT, caso TEXT, externos TEXT);
CREATE TABLE IF NOT EXISTS notif(id INTEGER PRIMARY KEY, aviso_id INTEGER, usuario_id INTEGER, leida INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS hallazgos(id INTEGER PRIMARY KEY, codigo TEXT UNIQUE, hallazgo TEXT, gob TEXT, riesgo TEXT, sol TEXT, responsable TEXT, limite TEXT, cumple INTEGER DEFAULT 0, fecha_cumple TEXT, avisado INTEGER DEFAULT 0, creado TEXT, creado_por TEXT, condicion TEXT, criterio TEXT, causa TEXT, efecto TEXT);
CREATE TABLE IF NOT EXISTS evidencias(id INTEGER PRIMARY KEY, hallazgo_id INTEGER, caso_id TEXT, nombre TEXT, archivo TEXT, tipo TEXT, tam INTEGER, sha256 TEXT, subido_por TEXT, fecha TEXT);
CREATE TABLE IF NOT EXISTS bitacora(id INTEGER PRIMARY KEY, fecha TEXT, usuario TEXT, rol TEXT, accion TEXT, entidad TEXT, entidad_id TEXT, detalle TEXT, ip TEXT, hash_prev TEXT, hash TEXT);
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS push_subs(id INTEGER PRIMARY KEY, usuario_id INTEGER, endpoint TEXT UNIQUE, p256dh TEXT, auth TEXT, dispositivo TEXT, creado TEXT);
CREATE INDEX IF NOT EXISTS ix_hist ON historial(caso);
CREATE INDEX IF NOT EXISTS ix_notif ON notif(usuario_id, leida);
CREATE INDEX IF NOT EXISTS ix_ses_usr ON sesiones(usuario_id);
-- En la nube varias peticiones pueden escribir a la vez: esto garantiza que la bitácora siga siendo una sola cadena
CREATE UNIQUE INDEX IF NOT EXISTS ux_bit_prev ON bitacora(hash_prev);
