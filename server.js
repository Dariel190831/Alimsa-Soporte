'use strict';
// Alimsa Soporte — servidor (Node.js 22.13+ / 24, sin dependencias externas)
// Ejecutar: node server.js   (o doble clic en iniciar.bat)
process.removeAllListeners('warning');
process.on('warning', w => { if (w.name !== 'ExperimentalWarning') console.warn(w.name + ': ' + w.message); });

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const CAT = require('./public/categorias.js');

// ---------- configuración ----------
const RAIZ = __dirname;
const PUB = path.join(RAIZ, 'public');
const DATOS = path.join(RAIZ, 'datos');
const EVID = path.join(DATOS, 'evidencias');
fs.mkdirSync(EVID, { recursive: true });
const CFG_FILE = path.join(RAIZ, 'config.json');
const DEF = {
  puerto: 3000,
  ntfy_servidor: 'https://ntfy.sh',
  telegram_token: '',
  sla_horas: { Alta: 24, Media: 48, Baja: 72 },
  clave_inicial: '', // se genera al azar en el primer arranque y queda en config.json
  push_contacto: 'mailto:soporte@alimsa.hn',
  url_publica: ''
};
if (!fs.existsSync(CFG_FILE)) fs.writeFileSync(CFG_FILE, JSON.stringify(DEF, null, 2));
const cfg = { ...DEF, ...JSON.parse(fs.readFileSync(CFG_FILE, 'utf8')) };
if (!cfg.clave_inicial) {
  cfg.clave_inicial = crypto.randomBytes(9).toString('base64url');
  fs.writeFileSync(CFG_FILE, JSON.stringify(cfg, null, 2));
  console.log('Contraseña inicial generada (está en config.json): ' + cfg.clave_inicial);
}
const SLA = cfg.sla_horas;

const ROLES = { asistente: 'Asistente administrativo', gerente: 'Gerente general', auditor: 'Auditor', personal: 'Personal de oficina', proveedor: 'Proveedor (PC Solution)' };
const ADMIN = ['asistente', 'gerente', 'auditor'];
const CATS = ['Hardware', 'Software', 'Red', 'Impresión', 'Cámaras'];
const CATS_VEH = CAT.FALLAS_VEH;
const esVeh = k => k.ambito === 'veh';
const VE_FICHA = ['asistente', 'gerente', 'auditor', 'proveedor']; // quién ve la ficha técnica completa
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// ---------- utilidades ----------
const ahoraISO = () => new Date().toISOString();
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const txt = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const horas = (a, b) => (new Date(b) - new Date(a)) / 36e5;
const dur = h => h < 48 ? Math.round(h) + ' h' : (h / 24).toFixed(1).replace('.0', '') + ' días';
const L = n => 'L ' + Number(n || 0).toLocaleString('es-HN');
const hoyLocal = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const toKey = iso => { const d = new Date(iso); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
function hashClave(clave) { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(clave, salt, 64).toString('hex'); }
function verClave(clave, guardado) {
  const [salt, h] = String(guardado).split(':'); if (!salt || !h) return false;
  return crypto.timingSafeEqual(crypto.scryptSync(clave, salt, 64), Buffer.from(h, 'hex'));
}
// "Dariel Mencia" -> "dariel.mencia": así cada persona puede entrar escribiendo su nombre
const normUsuario = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').slice(0, 30);
class Err extends Error { constructor(s, m) { super(m); this.s = s; } }
const E = (s, m) => new Err(s, m);
function need(u, roles) { if (!roles.includes(u.rol)) throw E(403, 'No tienes permiso para esta acción'); }

// ---------- base de datos ----------
const db = new DatabaseSync(path.join(DATOS, 'alimsa.db'));
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS usuarios(id INTEGER PRIMARY KEY, usuario TEXT UNIQUE NOT NULL, nombre TEXT NOT NULL, rol TEXT NOT NULL, hash TEXT NOT NULL, activo INTEGER DEFAULT 1, cambiar_clave INTEGER DEFAULT 1, ntfy TEXT, telegram TEXT, creado TEXT);
CREATE TABLE IF NOT EXISTS sesiones(token TEXT PRIMARY KEY, usuario_id INTEGER, expira TEXT);
CREATE TABLE IF NOT EXISTS equipos(id TEXT PRIMARY KEY, nombre TEXT, tipo TEXT, ubic TEXT, resp TEXT, critico INTEGER DEFAULT 0, uso TEXT, so TEXT, sw TEXT DEFAULT '[]', compra TEXT, activo INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS casos(id TEXT PRIMARY KEY, equipo TEXT, descr TEXT, cat TEXT, quien TEXT, quien_id INTEGER, fecha TEXT, estado TEXT, prioridad TEXT, orden TEXT, monto REAL DEFAULT 0, atencion TEXT, autoriza TEXT, solucion TEXT, resuelto TEXT, confirmado INTEGER DEFAULT 0, cierre_auto INTEGER DEFAULT 0, av TEXT DEFAULT '{}', anulado TEXT, ejemplo INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS historial(id INTEGER PRIMARY KEY, caso TEXT, fecha TEXT, texto TEXT, auto INTEGER DEFAULT 0, usuario TEXT);
CREATE TABLE IF NOT EXISTS reglas(id TEXT PRIMARY KEY, orden INTEGER, nombre TEXT, cuando TEXT, accion TEXT, hallazgo TEXT, activa INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS avisos(id INTEGER PRIMARY KEY, fecha TEXT, regla TEXT, para TEXT, texto TEXT, caso TEXT, externos TEXT);
CREATE TABLE IF NOT EXISTS notif(id INTEGER PRIMARY KEY, aviso_id INTEGER, usuario_id INTEGER, leida INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS hallazgos(id INTEGER PRIMARY KEY, codigo TEXT UNIQUE, hallazgo TEXT, gob TEXT, riesgo TEXT, sol TEXT, responsable TEXT, limite TEXT, cumple INTEGER DEFAULT 0, fecha_cumple TEXT, avisado INTEGER DEFAULT 0, creado TEXT, creado_por TEXT);
CREATE TABLE IF NOT EXISTS evidencias(id INTEGER PRIMARY KEY, hallazgo_id INTEGER, caso_id TEXT, nombre TEXT, archivo TEXT, tipo TEXT, tam INTEGER, sha256 TEXT, subido_por TEXT, fecha TEXT);
CREATE TABLE IF NOT EXISTS bitacora(id INTEGER PRIMARY KEY, fecha TEXT, usuario TEXT, rol TEXT, accion TEXT, entidad TEXT, entidad_id TEXT, detalle TEXT, ip TEXT, hash_prev TEXT, hash TEXT);
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS push_subs(id INTEGER PRIMARY KEY, usuario_id INTEGER, endpoint TEXT UNIQUE, p256dh TEXT, auth TEXT, dispositivo TEXT, creado TEXT);
CREATE INDEX IF NOT EXISTS ix_hist ON historial(caso);
CREATE INDEX IF NOT EXISTS ix_notif ON notif(usuario_id, leida);
`);
// Migraciones: columnas añadidas después de la primera versión
for (const sql of ['ALTER TABLE usuarios ADD COLUMN area TEXT', 'ALTER TABLE usuarios ADD COLUMN solicitud INTEGER DEFAULT 0',
  'ALTER TABLE hallazgos ADD COLUMN condicion TEXT', 'ALTER TABLE hallazgos ADD COLUMN criterio TEXT', 'ALTER TABLE hallazgos ADD COLUMN causa TEXT', 'ALTER TABLE hallazgos ADD COLUMN efecto TEXT', "ALTER TABLE equipos ADD COLUMN ficha TEXT DEFAULT '{}'",
  "ALTER TABLE casos ADD COLUMN ambito TEXT DEFAULT 'ti'", 'ALTER TABLE casos ADD COLUMN km INTEGER', 'ALTER TABLE casos ADD COLUMN taller TEXT']) {
  try { db.exec(sql); } catch { /* ya existe */ }
}
const AREAS = ['Gerencia', 'Subgerencia', 'Administración', 'Sistemas', 'Supervisión', 'Operaciones', 'Auditoría', 'Proveedor externo', 'Otra'];
const kvGet = k => { const r = db.prepare('SELECT v FROM kv WHERE k=?').get(k); return r ? r.v : null; };
const kvSet = (k, v) => db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, String(v));
function sig(k, inicio) { const n = Number(kvGet(k) || inicio); kvSet(k, n + 1); return n; }

// ---------- bitácora encadenada (cada registro incluye el hash del anterior) ----------
function lineaBit(r) { return [r.hash_prev, r.fecha, r.usuario, r.rol, r.accion, r.entidad, r.entidad_id ?? '', r.detalle, r.ip ?? ''].join('|'); }
function bit(u, accion, entidad, entidadId, detalle, ip) {
  const prev = db.prepare('SELECT hash FROM bitacora ORDER BY id DESC LIMIT 1').get();
  const r = {
    hash_prev: prev ? prev.hash : 'INICIO', fecha: ahoraISO(),
    usuario: u ? `${u.nombre} (${u.usuario})` : 'Sistema', rol: u ? (ROLES[u.rol] || u.rol) : 'Sistema',
    accion, entidad: entidad || '', entidad_id: entidadId == null ? null : String(entidadId),
    detalle: typeof detalle === 'string' ? detalle : JSON.stringify(detalle ?? ''), ip: ip || null
  };
  r.hash = sha(lineaBit(r));
  db.prepare('INSERT INTO bitacora(fecha,usuario,rol,accion,entidad,entidad_id,detalle,ip,hash_prev,hash) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(r.fecha, r.usuario, r.rol, r.accion, r.entidad, r.entidad_id, r.detalle, r.ip, r.hash_prev, r.hash);
}
function verificarBitacora() {
  let prev = 'INICIO', n = 0;
  for (const r of db.prepare('SELECT * FROM bitacora ORDER BY id').iterate()) {
    n++;
    if (r.hash_prev !== prev || sha(lineaBit(r)) !== r.hash) return { ok: false, registros: n, roto_en: r.id, fecha: r.fecha };
    prev = r.hash;
  }
  return { ok: true, registros: n };
}

// ---------- datos iniciales (solo la primera vez) ----------
function prioridadAuto(e, cat) {
  if (e && e.critico) return 'Alta';
  if (cat === 'Red' || cat === 'Cámaras') return 'Alta';
  if (e && e.tipo === 'Impresora') return 'Baja';
  return 'Media';
}
function sembrar() {
  if (db.prepare('SELECT COUNT(*) n FROM usuarios').get().n) return;
  console.log('Primera ejecución: creando usuarios, equipos y datos de ejemplo…');
  const h = hashClave(cfg.clave_inicial);
  const U = [['auditor', 'Auditor de TI', 'auditor'], ['asistente', 'Asistente administrativo', 'asistente'], ['gerente', 'Gerente general', 'gerente'],
    ['subgerente', 'Subgerente', 'personal'], ['sistemas', 'Analista de sistemas', 'personal'], ['pcsolution', 'PC Solution', 'proveedor']];
  const insU = db.prepare('INSERT INTO usuarios(usuario,nombre,rol,hash,creado) VALUES(?,?,?,?,?)');
  for (const [u, n, r] of U) insU.run(u, n, r, h, ahoraISO());
  const idDe = nombre => { const r = db.prepare('SELECT id FROM usuarios WHERE nombre=?').get(nombre); return r ? r.id : null; };

  const EQ = [
    ['PC-01', 'Laptop HP ProBook', 'Computadora', 'Gerencia', 'Gerente general', 0, null, 'Windows 11 Pro', ['Office 365', 'Hikvision iVMS'], '2023-03'],
    ['PC-02', 'Laptop Dell Latitude', 'Computadora', 'Administración', 'Asistente administrativo', 1, 'Elabora el informe mensual para la Municipalidad', 'Windows 11 Pro', ['Office 365', 'Dropbox'], '2022-08'],
    ['PC-03', 'Desktop Lenovo ThinkCentre', 'Computadora', 'Sistemas', 'Analista de sistemas', 1, 'Maneja las rutas en DataScope', 'Windows 11 Pro', ['DataScope', 'Office 365', 'Plataforma GPS'], '2021-11'],
    ['PC-04', 'Laptop Acer Aspire', 'Computadora', 'Subgerencia', 'Subgerente', 0, null, 'Windows 11 Home', ['Office 2021', 'WinRAR (sin licencia)'], '2020-05'],
    ['PC-05', 'Laptop HP 240', 'Computadora', 'Supervisión', 'Supervisores (compartida)', 0, null, 'Windows 11 Home', ['Office 365'], '2024-01'],
    ['IMP-01', 'Impresora Epson L3250', 'Impresora', 'Administración', 'Asistente administrativo', 0, null, null, [], '2023-06'],
    ['CAM-01', 'Grabador Hikvision 36 canales', 'Cámaras', 'Gerencia', 'Gerente general', 1, 'Graba las cámaras de oficinas, estacionamiento y predio', null, [], '2022-02'],
    ['RED-01', 'Router Claro (principal)', 'Red', 'Administración', 'Asistente administrativo', 1, 'Internet principal de la oficina', null, [], '2023-09'],
    ['RED-02', 'Router Multicable (respaldo)', 'Red', 'Administración', 'Asistente administrativo', 0, null, null, [], '2024-04']
  ];
  const insE = db.prepare('INSERT INTO equipos(id,nombre,tipo,ubic,resp,critico,uso,so,sw,compra) VALUES(?,?,?,?,?,?,?,?,?,?)');
  for (const e of EQ) insE.run(e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], JSON.stringify(e[8]), e[9]);

  // Casos de ejemplo (marcados con ejemplo=1 para poder borrarlos después)
  const C = [
    ['F-031', 'PC-03', 'No abre DataScope, se cierra al cargar las rutas', 'Software', 'Analista de sistemas', '2026-11-21T08:40', 'Orden emitida', { orden: 'OC-0412', monto: 850 }, [['2026-11-21T08:40', 'Falla reportada'], ['2026-11-21T10:15', 'Orden de compra OC-0412 emitida a PC Solution']]],
    ['F-030', 'IMP-01', 'Imprime con rayas y manchas', 'Impresión', 'Asistente administrativo', '2026-11-20T14:05', 'Nuevo', null, [['2026-11-20T14:05', 'Falla reportada']]],
    ['F-029', 'PC-02', 'La laptop se apaga sola cuando se calienta', 'Hardware', 'Asistente administrativo', '2026-11-18T09:30', 'En atención', { orden: 'OC-0409', monto: 1200, atencion: 'Visita' }, [['2026-11-18T09:30', 'Falla reportada'], ['2026-11-18T11:00', 'Orden de compra OC-0409 emitida'], ['2026-11-22T10:00', 'PC Solution inició atención (visita)']]],
    ['F-028', 'RED-01', 'Internet lento por las tardes en toda la oficina', 'Red', 'Subgerente', '2026-11-10T15:20', 'Cerrado', { monto: 0, atencion: 'Visita', solucion: 'Claro cambió el router; se reconfiguró la Wi-Fi.', resuelto: '2026-11-11T11:00', confirmado: 1 }, [['2026-11-10T15:20', 'Falla reportada'], ['2026-11-10T16:00', 'Reportado a Claro; se activó el internet de respaldo (Multicable)'], ['2026-11-11T11:00', 'Resuelto por el proveedor de internet'], ['2026-11-11T14:30', 'Usuario confirmó la solución']]],
    ['F-027', 'PC-04', 'Office pide activar la licencia', 'Software', 'Subgerente', '2026-10-28T10:10', 'Cerrado', { orden: 'OC-0398', monto: 600, atencion: 'AnyDesk', autoriza: 'Subgerente', solucion: 'Se activó Office 2021 con la clave de la empresa.', resuelto: '2026-11-09T11:00', confirmado: 1 }, [['2026-10-28T10:10', 'Falla reportada'], ['2026-10-28T13:00', 'Orden de compra OC-0398 emitida'], ['2026-11-09T10:30', 'Sesión AnyDesk autorizada por Subgerente'], ['2026-11-09T11:00', 'Resuelto'], ['2026-11-09T14:00', 'Usuario confirmó la solución']]],
    ['F-026', 'CAM-01', 'Dos cámaras del predio sin imagen', 'Cámaras', 'Gerente general', '2026-10-15T07:50', 'Cerrado', { orden: 'OC-0391', monto: 1800, atencion: 'Visita', solucion: 'Se reemplazó la fuente de poder de las cámaras 12 y 13.', resuelto: '2026-10-24T15:00', confirmado: 1 }, [['2026-10-15T07:50', 'Falla reportada'], ['2026-10-15T09:00', 'Orden de compra OC-0391 emitida'], ['2026-10-24T15:00', 'Resuelto'], ['2026-10-25T08:00', 'Usuario confirmó la solución']]],
    ['F-025', 'PC-03', 'Pantalla azul al encender', 'Hardware', 'Analista de sistemas', '2026-09-29T08:20', 'Cerrado', { orden: 'OC-0377', monto: 2400, atencion: 'Visita', solucion: 'Se cambió el disco por un SSD y se restauraron los datos.', resuelto: '2026-10-16T12:00', confirmado: 1 }, [['2026-09-29T08:20', 'Falla reportada'], ['2026-09-29T10:00', 'Orden de compra OC-0377 emitida'], ['2026-10-16T12:00', 'Resuelto'], ['2026-10-16T15:00', 'Usuario confirmó la solución']]],
    ['F-024', 'IMP-01', 'No la detecta la computadora', 'Impresión', 'Asistente administrativo', '2026-09-12T13:00', 'Cerrado', { orden: 'OC-0369', monto: 450, atencion: 'Visita', solucion: 'Reinstalación del controlador.', resuelto: '2026-09-26T10:00', confirmado: 1 }, [['2026-09-12T13:00', 'Falla reportada'], ['2026-09-26T10:00', 'Resuelto']]],
    ['F-023', 'PC-02', 'Dropbox no sincroniza el informe de agosto', 'Software', 'Asistente administrativo', '2026-09-02T16:10', 'Cerrado', { orden: 'OC-0362', monto: 500, atencion: 'AnyDesk', autoriza: '(sin registro)', solucion: 'Se volvió a vincular la cuenta de Dropbox.', resuelto: '2026-09-15T09:00', confirmado: 0 }, [['2026-09-02T16:10', 'Falla reportada'], ['2026-09-15T09:00', 'Resuelto']]],
    ['F-022', 'PC-05', 'Teclado no responde', 'Hardware', 'Supervisor de ruta', '2026-08-19T08:00', 'Cerrado', { orden: 'OC-0350', monto: 650, atencion: 'Visita', solucion: 'Se reemplazó el teclado.', resuelto: '2026-09-03T11:00', confirmado: 1 }, [['2026-08-19T08:00', 'Falla reportada'], ['2026-09-03T11:00', 'Resuelto']]],
    ['F-021', 'PC-04', 'Muy lenta al iniciar', 'Software', 'Subgerente', '2026-07-22T09:45', 'Cerrado', { orden: 'OC-0341', monto: 700, atencion: 'Visita', solucion: 'Limpieza de programas de inicio y actualización.', resuelto: '2026-08-05T14:00', confirmado: 1 }, [['2026-07-22T09:45', 'Falla reportada'], ['2026-08-05T14:00', 'Resuelto']]],
    ['F-020', 'PC-03', 'No conecta con la plataforma GPS', 'Red', 'Analista de sistemas', '2026-07-08T07:30', 'Cerrado', { orden: 'OC-0333', monto: 900, atencion: 'Visita', solucion: 'Se reconfiguró el firewall de Windows.', resuelto: '2026-07-21T10:00', confirmado: 1 }, [['2026-07-08T07:30', 'Falla reportada'], ['2026-07-21T10:00', 'Resuelto']]]
  ];
  const iso = s => new Date(s).toISOString();
  const insC = db.prepare('INSERT INTO casos(id,equipo,descr,cat,quien,quien_id,fecha,estado,prioridad,orden,monto,atencion,autoriza,solucion,resuelto,confirmado,ejemplo) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)');
  const insH = db.prepare('INSERT INTO historial(caso,fecha,texto) VALUES(?,?,?)');
  for (const [id, eq, descr, cat, quien, fecha, estado, ex, hs] of C) {
    const e = db.prepare('SELECT * FROM equipos WHERE id=?').get(eq); const x = ex || {};
    insC.run(id, eq, descr, cat, quien, idDe(quien), iso(fecha), estado, prioridadAuto(e, cat), x.orden || null, x.monto || 0,
      x.atencion || null, x.autoriza || null, x.solucion || null, x.resuelto ? iso(x.resuelto) : null, x.confirmado || 0);
    for (const [f, t] of hs) insH.run(id, iso(f), t);
  }
  kvSet('ordenSig', 413);

  const RG = [
    ['R1', 'Aviso de nueva falla', 'Se registra un reporte', 'Avisa al asistente administrativo con el equipo y la prioridad calculada', 'A-04'],
    ['R2', 'Envío de la orden al proveedor', 'Se emite la orden de compra', 'Envía la orden y el detalle del caso a PC Solution', 'A-03'],
    ['R3', 'Recordatorio de plazo', 'Pasa la mitad del tiempo acordado sin atención', 'Recuerda al asistente (si falta la orden) o a PC Solution (si falta la visita) el plazo que queda', 'A-03'],
    ['R4', 'Escalamiento a gerencia', 'Se vence el tiempo acordado', 'Avisa al gerente y deja el caso marcado como fuera de plazo', 'A-03'],
    ['R5', 'Confirmación y cierre', 'PC Solution marca el caso como resuelto', 'Pide confirmación a quien reportó; recuerda a las 48 h y cierra solo a las 72 h como «cerrado sin confirmación»', 'DSS02.06'],
    ['R6', 'Alerta de acceso remoto', 'Se registra una sesión AnyDesk', 'Avisa al gerente quién autorizó la sesión y para qué caso', 'A-06'],
    ['R7', 'Reporte mensual', 'Día 1 de cada mes, 7:00 a. m.', 'Envía al gerente y al auditor el resumen del mes anterior: fallas, tiempos, cumplimiento del proveedor y gasto', 'A-03, A-10'],
    ['R8', 'Recordatorio de respaldo', 'Día 1 de cada mes', 'Pide hacer la segunda copia en disco externo; cada 3 meses, también la prueba de restauración', 'A-02'],
    ['R9', 'Cambio de clave Wi-Fi', 'Cada 3 meses (ene., abr., jul., oct.)', 'Recuerda cambiar la clave de la red de invitados', 'A-01'],
    ['R10', 'Capacitación en seguridad', 'Cada 6 meses (ene. y jul.)', 'Recuerda programar la charla y el simulacro de correo falso', 'A-07'],
    ['R11', 'Hallazgo vencido', 'Un hallazgo de auditoría pasa su fecha límite sin cumplirse', 'Avisa al gerente y al auditor qué hallazgo sigue pendiente', 'Seguimiento']
  ];
  const insR = db.prepare('INSERT INTO reglas(id,orden,nombre,cuando,accion,hallazgo) VALUES(?,?,?,?,?,?)');
  RG.forEach((r, i) => insR.run(r[0], i + 1, r[1], r[2], r[3], r[4]));

  db.prepare('INSERT INTO hallazgos(codigo,hallazgo,gob,riesgo,sol,responsable,limite,cumple,fecha_cumple,creado,creado_por) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run('H-01', 'No todos los equipos tienen UPS', 'DSS01 – DSS04', 'Alto', 'Colocarle UPS a todo equipo de IT', 'Gerente general', '2026-12-01', 1, iso('2026-12-01T08:00'), ahoraISO(), 'Auditor de TI');

  kvSet('ultimoCal', ahoraISO());
  bit(null, 'Instalación inicial', 'sistema', null, 'Se crearon usuarios, inventario, reglas, 1 hallazgo y 12 casos de ejemplo');
}
sembrar();
// Datos añadidos en versiones posteriores (se aplican también a bases ya creadas)
db.prepare("INSERT OR IGNORE INTO reglas(id,orden,nombre,cuando,accion,hallazgo) VALUES('R12',12,'Solicitud de cuenta','Alguien crea una cuenta desde la pantalla de entrada','Avisa al gerente, al auditor y al asistente para que la aprueben y le asignen un rol','DSS05.04')").run();
for (const [u, a] of [['auditor', 'Auditoría'], ['asistente', 'Administración'], ['gerente', 'Gerencia'], ['subgerente', 'Subgerencia'], ['sistemas', 'Sistemas'], ['pcsolution', 'Proveedor externo']])
  db.prepare('UPDATE usuarios SET area=? WHERE usuario=? AND area IS NULL').run(a, u);

// ---------- avisos (en el programa + celular) ----------
async function externo(u, titulo, texto) {
  const r = [];
  if (u.ntfy) {
    try {
      const x = await fetch(cfg.ntfy_servidor.replace(/\/$/, '') + '/', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ topic: u.ntfy, title: 'Alimsa Soporte · ' + titulo, message: texto, tags: ['bell'] })
      });
      r.push('ntfy ' + (x.ok ? 'enviado' : 'error ' + x.status));
    } catch { r.push('ntfy sin conexión'); }
  }
  if (u.telegram && cfg.telegram_token) {
    try {
      const x = await fetch(`https://api.telegram.org/bot${cfg.telegram_token}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ chat_id: u.telegram, text: `Alimsa Soporte · ${titulo}\n${texto}` })
      });
      r.push('Telegram ' + (x.ok ? 'enviado' : 'error ' + x.status));
    } catch { r.push('Telegram sin conexión'); }
  }
  return r;
}
// ---------- notificaciones de la app (Web Push) ----------
const b64u = b => Buffer.from(b).toString('base64url');
function vapid() {
  if (!kvGet('vapid_priv')) {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const j = publicKey.export({ format: 'jwk' });
    kvSet('vapid_priv', privateKey.export({ type: 'pkcs8', format: 'pem' }));
    kvSet('vapid_pub', b64u(Buffer.concat([Buffer.from([4]), Buffer.from(j.x, 'base64url'), Buffer.from(j.y, 'base64url')])));
  }
  return { priv: crypto.createPrivateKey(kvGet('vapid_priv')), pub: kvGet('vapid_pub') };
}
const VAPID = vapid();
function cifrarPush(sub, texto) {
  const uaPub = Buffer.from(sub.p256dh, 'base64url'), authSec = Buffer.from(sub.auth, 'base64url');
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const asPub = ecdh.getPublicKey(), compartido = ecdh.computeSecret(uaPub);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', compartido, authSec, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]), 32));
  const salt = crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const cuerpo = Buffer.concat([c.update(Buffer.concat([Buffer.from(texto, 'utf8'), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, cuerpo]);
}
function jwtVapid(endpoint) {
  const h = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const p = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: cfg.push_contacto }));
  const firma = crypto.sign('sha256', Buffer.from(h + '.' + p), { key: VAPID.priv, dsaEncoding: 'ieee-p1363' });
  return h + '.' + p + '.' + b64u(firma);
}
async function enviarPush(usuarioId, titulo, texto, caso) {
  const subs = db.prepare('SELECT * FROM push_subs WHERE usuario_id=?').all(usuarioId); let ok = 0;
  for (const s of subs) {
    try {
      const r = await fetch(s.endpoint, {
        method: 'POST', signal: AbortSignal.timeout(10000), body: cifrarPush(s, JSON.stringify({ titulo, texto, caso: caso || null })),
        headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high', Authorization: `vapid t=${jwtVapid(s.endpoint)}, k=${VAPID.pub}` }
      });
      if (r.status === 404 || r.status === 410) db.prepare('DELETE FROM push_subs WHERE id=?').run(s.id); // el teléfono ya no la usa
      else if (r.ok) ok++;
      else console.warn('Push rechazado', r.status, await r.text().catch(() => ''));
    } catch (e) { console.warn('Push sin conexión:', e.message); }
  }
  return { total: subs.length, ok };
}
function aviso(rid, dest, texto, caso) {
  const regla = db.prepare('SELECT * FROM reglas WHERE id=?').get(rid);
  if (!regla || !regla.activa) return false;
  const ids = new Set((dest.usuarios || []).filter(x => x != null));
  for (const rol of dest.roles || []) for (const u of db.prepare('SELECT id FROM usuarios WHERE rol=? AND activo=1').all(rol)) ids.add(u.id);
  const users = [...ids].map(id => db.prepare('SELECT * FROM usuarios WHERE id=? AND activo=1').get(id)).filter(Boolean);
  const para = [...(dest.roles || []).map(r => ROLES[r]), ...users.filter(u => !(dest.roles || []).includes(u.rol)).map(u => u.nombre)].join(', ') || '(sin destinatario activo)';
  const a = db.prepare('INSERT INTO avisos(fecha,regla,para,texto,caso) VALUES(?,?,?,?,?)').run(ahoraISO(), rid, para, texto, caso ?? null);
  const aid = Number(a.lastInsertRowid);
  for (const u of users) {
    db.prepare('INSERT INTO notif(aviso_id,usuario_id) VALUES(?,?)').run(aid, u.id);
    enviarPush(u.id, regla.nombre, texto, caso).catch(() => { });
    if (u.ntfy || u.telegram) externo(u, regla.nombre, texto).then(res => {
      if (res.length) db.prepare("UPDATE avisos SET externos=COALESCE(externos,'')||? WHERE id=?").run(`${u.nombre}: ${res.join(', ')}. `, aid);
    }).catch(() => { });
  }
  return true;
}
function hist(caso, texto, usuario, auto = 0) {
  db.prepare('INSERT INTO historial(caso,fecha,texto,auto,usuario) VALUES(?,?,?,?,?)').run(caso, ahoraISO(), texto, auto, usuario ?? null);
}
const eqName = id => { const e = db.prepare('SELECT nombre FROM equipos WHERE id=?').get(id); return e ? e.nombre : id; };

// ---------- motor de automatización (cada minuto) ----------
function revisarCasos() {
  const now = new Date();
  for (const k of db.prepare("SELECT * FROM casos WHERE estado NOT IN ('Cerrado','Anulado')").all()) {
    if (esVeh(k)) continue; // los vehículos van al taller: sin tiempos acordados ni escalamientos de TI
    const av = JSON.parse(k.av || '{}'); const antes = JSON.stringify(av);
    const lim = SLA[k.prioridad], h = horas(k.fecha, now);
    let estado = k.estado, cierre = k.cierre_auto;
    if (['Nuevo', 'Orden emitida'].includes(k.estado) && h >= lim / 2 && !av.mitad) {
      av.mitad = true;
      if (h < lim) {
        const aProv = k.estado !== 'Nuevo';
        const t = aProv ? `${k.id} (${eqName(k.equipo)}) sigue sin atención; quedan ${Math.round(lim - h)} h del tiempo acordado.`
          : `${k.id} (${eqName(k.equipo)}) sigue sin orden de compra; quedan ${Math.round(lim - h)} h del tiempo acordado.`;
        if (aviso('R3', { roles: [aProv ? 'proveedor' : 'asistente'] }, t, k.id)) hist(k.id, `Automático: recordatorio de plazo a ${aProv ? 'PC Solution' : 'Asistente administrativo'}`, null, 1);
      }
    }
    if (!k.resuelto && h > lim && !av.vencido) {
      av.vencido = true;
      if (aviso('R4', { roles: ['gerente'] }, `${k.id} (${eqName(k.equipo)}, prioridad ${k.prioridad.toLowerCase()}) superó las ${lim} h acordadas. Estado: ${k.estado}.`, k.id))
        hist(k.id, 'Automático: escalado a gerencia por tiempo vencido', null, 1);
    }
    if (k.estado === 'Resuelto' && k.resuelto) {
      const hr = horas(k.resuelto, now);
      if (hr >= 48 && !av.c48) {
        av.c48 = true;
        if (aviso('R5', { usuarios: [k.quien_id], roles: k.quien_id ? [] : ['asistente'] }, `Recordatorio: confirma si ${eqName(k.equipo)} ya funciona (${k.id}).`, k.id))
          hist(k.id, 'Automático: recordatorio de confirmación al usuario', null, 1);
      }
      const r5 = db.prepare("SELECT activa FROM reglas WHERE id='R5'").get();
      if (hr >= 72 && !av.c72 && r5 && r5.activa) {
        av.c72 = true; estado = 'Cerrado'; cierre = 1;
        aviso('R5', { roles: ['asistente'] }, `${k.id} se cerró automáticamente: el usuario no confirmó en 72 h.`, k.id);
        hist(k.id, 'Automático: cerrado sin confirmación del usuario (72 h)', null, 1);
        bit(null, 'Cierre automático sin confirmación', 'caso', k.id, '72 h sin respuesta del usuario');
      }
    }
    if (JSON.stringify(av) !== antes || estado !== k.estado)
      db.prepare('UPDATE casos SET av=?, estado=?, cierre_auto=? WHERE id=?').run(JSON.stringify(av), estado, cierre, k.id);
  }
}
function reporteMensual(d) {
  const m = d.getMonth(); const pm = new Date(d.getFullYear(), m - 1, 1);
  const key = pm.getFullYear() + '-' + String(pm.getMonth() + 1).padStart(2, '0');
  const casos = db.prepare("SELECT * FROM casos WHERE estado<>'Anulado' AND COALESCE(ambito,'ti')<>'veh'").all();
  const rep = casos.filter(k => toKey(k.fecha) === key);
  const res = casos.filter(k => k.resuelto && toKey(k.resuelto) === key);
  const prom = res.length ? res.reduce((s, k) => s + horas(k.fecha, k.resuelto), 0) / res.length : 0;
  const ok = res.filter(k => horas(k.fecha, k.resuelto) <= SLA[k.prioridad]).length;
  const gasto = rep.reduce((s, k) => s + (k.monto || 0), 0);
  const hz = db.prepare('SELECT COUNT(*) n, SUM(cumple) c FROM hallazgos').get();
  aviso('R7', { roles: ['gerente', 'auditor'] }, `Reporte de ${MES[pm.getMonth()]}: ${rep.length} fallas reportadas, ${res.length} resueltas, tiempo promedio ${res.length ? dur(prom) : '—'}, ${res.length ? Math.round(ok / res.length * 100) : 0} % dentro del tiempo acordado, gasto ${L(gasto)}. Hallazgos de auditoría cumplidos: ${hz.c || 0} de ${hz.n}.`);
  const trimestral = m % 3 === 0;
  aviso('R8', { roles: ['asistente'] }, trimestral ? 'Haz la segunda copia del mes en el disco externo y la prueba trimestral de restauración. Anota el resultado.' : 'Haz la segunda copia del mes (informes y rutas) en el disco externo.');
  if (trimestral) aviso('R9', { roles: ['asistente'] }, 'Toca cambiar la clave de la red Wi-Fi de invitados.');
  if (m % 6 === 0) aviso('R10', { roles: ['gerente'] }, 'Programa la charla semestral de seguridad y el simulacro de correo falso.');
}
function revisarCalendario() {
  const now = new Date(); const ult = kvGet('ultimoCal');
  if (!ult) { kvSet('ultimoCal', now.toISOString()); return; }
  const d = new Date(ult); d.setHours(7, 0, 0, 0); if (d <= new Date(ult)) d.setDate(d.getDate() + 1);
  while (d <= now) { if (d.getDate() === 1) reporteMensual(new Date(d)); d.setDate(d.getDate() + 1); }
  kvSet('ultimoCal', now.toISOString());
}
function revisarHallazgos() {
  for (const h of db.prepare('SELECT * FROM hallazgos WHERE cumple=0 AND avisado=0 AND limite IS NOT NULL AND limite<?').all(hoyLocal())) {
    aviso('R11', { roles: ['gerente', 'auditor'] }, `El hallazgo ${h.codigo} «${h.hallazgo}» venció el ${h.limite.split('-').reverse().join('/')} y sigue pendiente. Responsable: ${h.responsable || 'sin asignar'}.`);
    db.prepare('UPDATE hallazgos SET avisado=1 WHERE id=?').run(h.id);
  }
}
function motor() {
  try { revisarCasos(); revisarCalendario(); revisarHallazgos(); }
  catch (e) { console.error('Error en el motor de automatización:', e); }
}

// ---------- consultas ----------
function puedeVerCaso(u, k) {
  if (ADMIN.includes(u.rol)) return true;
  if (u.rol === 'proveedor') return !!k.orden;
  return k.quien_id === u.id;
}
function casosPara(u) {
  const H = db.prepare('SELECT fecha,texto,auto,usuario FROM historial WHERE caso=? ORDER BY fecha,id');
  const EV = db.prepare('SELECT id,nombre,tipo,tam,subido_por,fecha,sha256 FROM evidencias WHERE caso_id=? ORDER BY id');
  return db.prepare('SELECT * FROM casos ORDER BY fecha DESC').all().filter(k => puedeVerCaso(u, k))
    .map(k => ({ ...k, av: JSON.parse(k.av || '{}'), anulado: k.anulado ? JSON.parse(k.anulado) : null, hist: H.all(k.id), evid: EV.all(k.id) }));
}
function listaHallazgos() {
  const EV = db.prepare('SELECT id,nombre,tipo,tam,subido_por,fecha,sha256 FROM evidencias WHERE hallazgo_id=? ORDER BY id');
  return db.prepare('SELECT * FROM hallazgos ORDER BY codigo').all().map(h => ({ ...h, evid: EV.all(h.id) }));
}
const yoDe = u => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, area: u.area || '', cambiar_clave: !!u.cambiar_clave, ntfy: u.ntfy || '', telegram: u.telegram || '' });
const version = () => {
  const a = db.prepare('SELECT MAX(id) m FROM bitacora').get().m || 0, b = db.prepare('SELECT MAX(id) m FROM historial').get().m || 0;
  return a + '.' + b;
};

// ---------- rutas de la API ----------
const ENVIADO = Symbol('enviado');
const rutas = [];
function R(m, p, acc, fn) { rutas.push({ m, re: new RegExp('^' + p.replace(/:(\w+)/g, '([^/]+)') + '$'), acc, fn }); }
const intentos = new Map();

R('POST', '/api/login', 'publico', ({ body, ip, req, res }) => {
  const usuario = normUsuario(body.usuario); const clave = String(body.clave || '');
  const key = ip + '|' + usuario; const it = intentos.get(key) || { n: 0, hasta: 0 };
  if (it.hasta > Date.now()) throw E(429, 'Demasiados intentos fallidos. Espera 5 minutos.');
  const u = db.prepare('SELECT * FROM usuarios WHERE usuario=?').get(usuario);
  if (u && u.solicitud && verClave(clave, u.hash)) throw E(400, 'Tu cuenta está pendiente de aprobación. Avisa al gerente, al auditor o al asistente administrativo.');
  if (!u || !u.activo || !verClave(clave, u.hash)) {
    it.n++; if (it.n >= 5) { it.hasta = Date.now() + 5 * 60e3; it.n = 0; } intentos.set(key, it);
    bit({ nombre: 'Intento de acceso', usuario: usuario || '—', rol: '—' }, 'Inicio de sesión fallido', 'usuario', usuario, '', ip);
    throw E(400, 'Usuario o contraseña incorrectos');
  }
  intentos.delete(key);
  const t = crypto.randomBytes(32).toString('hex');
  // Sesión de 12 h como máximo; la cookie no tiene fecha, así que se borra al cerrar el navegador o la app
  db.prepare('INSERT INTO sesiones VALUES(?,?,?)').run(sha(t), u.id, new Date(Date.now() + 12 * 36e5).toISOString());
  res.setHeader('Set-Cookie', `sid=${t}; HttpOnly; SameSite=Lax; Path=/${esHttps(req) ? '; Secure' : ''}`);
  bit(u, 'Inicio de sesión', 'usuario', u.usuario, '', ip);
  return { ok: true };
});
R('GET', '/api/areas', 'publico', () => AREAS);
const registros = new Map();
R('POST', '/api/registro', 'publico', ({ body, ip }) => {
  const r = registros.get(ip) || []; const recientes = r.filter(t => t > Date.now() - 36e5);
  if (recientes.length >= 5) throw E(429, 'Demasiadas solicitudes desde este equipo. Intenta en una hora.');
  const nombre = txt(body.nombre, 80), usuario = normUsuario(body.usuario), clave = String(body.clave || ''), area = AREAS.includes(body.area) ? body.area : null;
  if (!nombre) throw E(400, 'Escribe tu nombre completo');
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw E(400, 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto o guion, sin espacios (ej.: dariel.mencia)');
  if (!area) throw E(400, 'Elige tu área de trabajo');
  if (clave.length < 8) throw E(400, 'La contraseña debe tener al menos 8 caracteres');
  if (db.prepare('SELECT 1 FROM usuarios WHERE usuario=?').get(usuario)) throw E(409, 'Ese nombre de usuario ya existe; elige otro');
  db.prepare('INSERT INTO usuarios(usuario,nombre,rol,hash,activo,cambiar_clave,area,solicitud,creado) VALUES(?,?,?,?,0,0,?,1,?)')
    .run(usuario, nombre, 'personal', hashClave(clave), area, ahoraISO());
  recientes.push(Date.now()); registros.set(ip, recientes);
  bit({ nombre, usuario, rol: '—' }, 'Solicitó una cuenta', 'usuario', usuario, { area }, ip);
  aviso('R12', { roles: ['gerente', 'auditor', 'asistente'] }, `${nombre} (${area}) solicitó una cuenta con el usuario «${usuario}». Apruébala en la pestaña Usuarios.`);
  return { msg: 'Solicitud enviada. Podrás entrar cuando el gerente, el auditor o el asistente aprueben tu cuenta.' };
});
R('POST', '/api/usuarios/:id/solicitud', ADMIN, ({ u, body, params, ip }) => {
  const x = db.prepare('SELECT * FROM usuarios WHERE id=? AND solicitud=1').get(Number(params[0]));
  if (!x) throw E(404, 'Solicitud no encontrada o ya atendida');
  if (!body.aprobar) {
    db.prepare('UPDATE usuarios SET solicitud=0, activo=0 WHERE id=?').run(x.id);
    bit(u, 'Rechazó solicitud de cuenta', 'usuario', x.usuario, { nombre: x.nombre, area: x.area }, ip);
    return { msg: `Solicitud de ${x.nombre} rechazada` };
  }
  const rol = ROLES[body.rol] ? body.rol : 'personal', area = AREAS.includes(body.area) ? body.area : x.area;
  if (u.rol === 'asistente' && ['gerente', 'auditor'].includes(rol)) throw E(403, 'Solo el gerente o el auditor pueden asignar ese rol');
  db.prepare('UPDATE usuarios SET solicitud=0, activo=1, rol=?, area=? WHERE id=?').run(rol, area, x.id);
  bit(u, 'Aprobó solicitud de cuenta', 'usuario', x.usuario, { nombre: x.nombre, rol, area }, ip);
  return { msg: `Cuenta de ${x.nombre} aprobada como ${ROLES[rol]}` };
});
R('POST', '/api/logout', 'auth', ({ u, body, req, res, ip }) => {
  const t = cookies(req).sid; if (t) db.prepare('DELETE FROM sesiones WHERE token=?').run(sha(t));
  if (body && body.endpoint) db.prepare('DELETE FROM push_subs WHERE usuario_id=? AND endpoint=?').run(u.id, txt(body.endpoint, 1000));
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  bit(u, 'Cierre de sesión', 'usuario', u.usuario, '', ip);
});
R('GET', '/api/yo', 'auth', ({ u }) => yoDe(u));
R('POST', '/api/yo/clave', 'auth', ({ u, body, ip }) => {
  const nueva = String(body.nueva || '');
  if (!verClave(String(body.actual || ''), u.hash)) throw E(400, 'La contraseña actual no es correcta');
  if (nueva.length < 8) throw E(400, 'La nueva contraseña debe tener al menos 8 caracteres');
  if (nueva === String(body.actual)) throw E(400, 'La nueva contraseña debe ser distinta de la actual');
  db.prepare('UPDATE usuarios SET hash=?, cambiar_clave=0 WHERE id=?').run(hashClave(nueva), u.id);
  bit(u, 'Cambió su contraseña', 'usuario', u.usuario, '', ip);
});
R('POST', '/api/yo/avisos', 'auth', ({ u, body, ip }) => {
  const ntfy = txt(body.ntfy, 64), tg = txt(body.telegram, 32);
  if (ntfy && !/^[A-Za-z0-9_-]{8,64}$/.test(ntfy)) throw E(400, 'El canal de ntfy debe tener de 8 a 64 letras, números, guiones o guiones bajos');
  if (tg && !/^-?\d{3,20}$/.test(tg)) throw E(400, 'El chat ID de Telegram debe ser un número');
  db.prepare('UPDATE usuarios SET ntfy=?, telegram=? WHERE id=?').run(ntfy || null, tg || null, u.id);
  bit(u, 'Configuró avisos al celular', 'usuario', u.usuario, { ntfy: !!ntfy, telegram: !!tg }, ip);
});
R('POST', '/api/yo/prueba', 'auth', async ({ u }) => {
  const x = db.prepare('SELECT * FROM usuarios WHERE id=?').get(u.id);
  const msg = 'Aviso de prueba. Si lo ves en tu celular, las alertas funcionan.';
  const p = await enviarPush(x.id, 'Prueba', msg);
  const r = await externo(x, 'Prueba', msg);
  if (p.total) r.unshift(`App: ${p.ok} de ${p.total} dispositivo(s)`);
  if (!r.length) throw E(400, 'Activa las notificaciones de la app, o guarda un canal de ntfy o Telegram');
  return { resultado: r };
});
R('GET', '/api/push/clave', 'auth', () => ({ clave: VAPID.pub }));
R('POST', '/api/push/suscribir', 'auth', ({ u, body, req, ip }) => {
  const ep = txt(body.endpoint, 1000), k = body.keys || {};
  if (!/^https:\/\//.test(ep) || !k.p256dh || !k.auth) throw E(400, 'Suscripción no válida');
  const disp = txt(req.headers['user-agent'], 200);
  db.prepare('INSERT INTO push_subs(usuario_id,endpoint,p256dh,auth,dispositivo,creado) VALUES(?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET usuario_id=excluded.usuario_id, p256dh=excluded.p256dh, auth=excluded.auth')
    .run(u.id, ep, txt(k.p256dh, 200), txt(k.auth, 100), disp, ahoraISO());
  bit(u, 'Activó notificaciones de la app', 'usuario', u.usuario, { dispositivo: disp.slice(0, 80) }, ip);
  return { msg: 'Notificaciones activadas en este dispositivo' };
});
R('POST', '/api/push/quitar', 'auth', ({ u, body }) => {
  db.prepare('DELETE FROM push_subs WHERE usuario_id=? AND endpoint=?').run(u.id, txt(body.endpoint, 1000));
});

R('GET', '/api/datos', 'auth', ({ u }) => {
  const adm = ADMIN.includes(u.rol);
  const d = {
    yo: yoDe(u), sla: SLA, roles: ROLES, telegram: !!cfg.telegram_token, url: String(cfg.url_publica || '').replace(/\/+$/, ''), ahora: ahoraISO(), version: version(),
    equipos: db.prepare('SELECT * FROM equipos ORDER BY id').all().map(e => ({ ...e, sw: JSON.parse(e.sw || '[]'), ficha: VE_FICHA.includes(u.rol) ? JSON.parse(e.ficha || '{}') : {} })),
    casos: casosPara(u),
    reglas: db.prepare('SELECT * FROM reglas ORDER BY orden').all()
  };
  if (adm) {
    d.avisos = db.prepare('SELECT * FROM avisos ORDER BY id DESC LIMIT 1000').all();
    d.hallazgos = listaHallazgos();
    d.usuarios = db.prepare("SELECT id,usuario,nombre,rol,area,activo,solicitud,cambiar_clave,creado,(COALESCE(ntfy,'')<>'' OR COALESCE(telegram,'')<>'' OR EXISTS(SELECT 1 FROM push_subs p WHERE p.usuario_id=usuarios.id)) AS celular FROM usuarios ORDER BY rol,nombre").all();
    d.areas = AREAS;
    d.ejemplos = db.prepare('SELECT COUNT(*) n FROM casos WHERE ejemplo=1').get().n;
  } else if (u.rol === 'proveedor') {
    d.avisos = db.prepare('SELECT a.* FROM avisos a JOIN notif n ON n.aviso_id=a.id WHERE n.usuario_id=? ORDER BY a.id DESC LIMIT 300').all(u.id);
  }
  return d;
});
R('GET', '/api/notif', 'auth', ({ u }) => ({
  version: version(),
  noLeidas: db.prepare('SELECT COUNT(*) n FROM notif WHERE usuario_id=? AND leida=0').get(u.id).n,
  lista: db.prepare('SELECT n.id,n.leida,a.fecha,a.regla,a.texto,a.caso FROM notif n JOIN avisos a ON a.id=n.aviso_id WHERE n.usuario_id=? ORDER BY n.id DESC LIMIT 50').all(u.id)
}));
R('POST', '/api/notif/leer', 'auth', ({ u }) => { db.prepare('UPDATE notif SET leida=1 WHERE usuario_id=?').run(u.id); });

// --- casos ---
R('POST', '/api/casos', ['asistente', 'gerente', 'auditor', 'personal'], ({ u, body, ip }) => {
  const e = db.prepare('SELECT * FROM equipos WHERE id=? AND activo=1').get(txt(body.equipo, 20));
  if (!e) throw E(400, 'Selecciona un equipo válido');
  const veh = e.tipo === 'Vehículo';
  if (!veh && !CAT.cat(e.tipo).it) throw E(400, `${e.id} es un ${e.tipo.toLowerCase()}: sus fallas no se reportan al soporte de informática`);
  if (!(veh ? CATS_VEH : CATS).includes(body.cat)) throw E(400, 'Tipo de falla no válido');
  const descr = txt(body.descr, 500); if (!descr) throw E(400, 'Describe la falla');
  const km = veh && body.km !== '' && body.km != null ? Math.round(Number(body.km)) : null;
  if (km != null && !(km >= 0 && km < 5e6)) throw E(400, 'El kilometraje no es válido');
  const pre = veh ? 'V-' : 'F-';
  const max = db.prepare('SELECT id FROM casos WHERE id LIKE ?').all(pre + '%').reduce((m, r) => Math.max(m, Number(r.id.slice(2)) || 0), 0);
  const id = pre + String(max + 1).padStart(3, '0'); const p = veh ? 'Media' : prioridadAuto(e, body.cat);
  db.prepare('INSERT INTO casos(id,equipo,descr,cat,quien,quien_id,fecha,estado,prioridad,ambito,km) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, e.id, descr, body.cat, u.nombre, u.id, ahoraISO(), 'Nuevo', p, veh ? 'veh' : 'ti', km);
  hist(id, 'Falla reportada', u.nombre);
  if (veh) {
    const placa = (JSON.parse(e.ficha || '{}').placa || '').trim();
    bit(u, 'Reportó falla de vehículo', 'caso', id, { equipo: e.id, descr, km }, ip);
    if (aviso('R1', { roles: ['asistente'] }, `Falla de vehículo ${id}: ${descr} (${e.nombre}${placa ? ', placa ' + placa : ''}). Reportó: ${u.nombre}. Genera el informe para el taller.`, id))
      hist(id, 'Automático: aviso de falla de vehículo al asistente administrativo', null, 1);
    return { id, msg: `Reporte ${id} registrado. El asistente ya recibió el aviso para enviarlo al taller.` };
  }
  bit(u, 'Reportó falla', 'caso', id, { equipo: e.id, descr, prioridad: p }, ip);
  if (aviso('R1', { roles: ['asistente'] }, `Nueva falla ${id}: ${descr} (${e.nombre}). Prioridad ${p.toLowerCase()}, atender en ${SLA[p]} h. Reportó: ${u.nombre}.`, id))
    hist(id, 'Automático: aviso de nueva falla al asistente administrativo', null, 1);
  return { id, msg: `Reporte ${id} registrado. El asistente ya recibió el aviso.` };
});
R('POST', '/api/casos/:id/accion', 'auth', ({ u, body, params, ip }) => {
  const k = db.prepare('SELECT * FROM casos WHERE id=?').get(params[0]);
  if (!k || !puedeVerCaso(u, k)) throw E(404, 'Caso no encontrado');
  const av = JSON.parse(k.av || '{}'); const eqN = eqName(k.equipo);
  const set = c => { const ks = Object.keys(c); db.prepare(`UPDATE casos SET ${ks.map(x => x + '=?').join(',')} WHERE id=?`).run(...ks.map(x => c[x]), k.id); };
  const estadoDebe = (...e) => { if (!e.includes(k.estado)) throw E(409, `El caso está en estado «${k.estado}»; recarga la página`); };
  // los casos de vehículos no pasan por PC Solution: solo se envían al taller, se cierran con la reparación o se anulan
  if (esVeh(k) !== ['taller', 'reparado'].includes(body.tipo) && body.tipo !== 'anular') throw E(400, esVeh(k) ? 'Los casos de vehículos se envían al taller, no a PC Solution' : 'Acción no válida');
  switch (body.tipo) {
    case 'taller': {
      need(u, ['asistente', 'gerente']); estadoDebe('Nuevo');
      const t = txt(body.taller, 80); if (!t) throw E(400, 'Escribe el nombre del taller');
      set({ taller: t, estado: 'En atención' });
      hist(k.id, `Enviado al taller ${t} con el informe del vehículo`, u.nombre);
      bit(u, 'Envió vehículo al taller', 'caso', k.id, { taller: t }, ip);
      return { msg: `${k.id} marcado como enviado a ${t}` };
    }
    case 'reparado': {
      need(u, ['asistente', 'gerente']); estadoDebe('En atención');
      const s = txt(body.solucion, 1000); if (!s) throw E(400, 'Describe la reparación que hizo el taller');
      const monto = Math.max(0, Math.round(Number(body.monto) || 0));
      set({ solucion: s, monto, resuelto: ahoraISO(), confirmado: 1, estado: 'Cerrado' });
      hist(k.id, `Reparación registrada (${L(monto)}): ${s}`, u.nombre);
      bit(u, 'Registró reparación del taller', 'caso', k.id, { solucion: s, monto, taller: k.taller }, ip);
      return { msg: `${k.id} cerrado con la reparación del taller` };
    }
    case 'emitir': {
      need(u, ['asistente']); estadoDebe('Nuevo');
      const pr = ['Alta', 'Media', 'Baja'].includes(body.prioridad) ? body.prioridad : k.prioridad;
      const monto = Math.max(0, Math.round(Number(body.monto) || 0));
      const oc = 'OC-' + String(sig('ordenSig', 413)).padStart(4, '0');
      set({ prioridad: pr, orden: oc, monto, estado: 'Orden emitida' });
      hist(k.id, `Orden de compra ${oc} emitida (${L(monto)})`, u.nombre);
      bit(u, 'Emitió orden de compra', 'caso', k.id, { orden: oc, monto, prioridad: pr }, ip);
      if (aviso('R2', { roles: ['proveedor'] }, `Nueva orden ${oc} para ${k.id}: ${k.descr} (${eqN}). Prioridad ${pr.toLowerCase()}: atender en ${SLA[pr]} h.`, k.id))
        hist(k.id, 'Automático: orden enviada a PC Solution', null, 1);
      return { msg: `Orden ${oc} emitida y enviada a PC Solution` };
    }
    case 'iniciar': {
      need(u, ['proveedor']); estadoDebe('Orden emitida');
      const t = body.atencion === 'AnyDesk' ? 'AnyDesk' : 'Visita'; const a = txt(body.autoriza, 80);
      if (t === 'AnyDesk' && !a) throw E(400, 'Escribe quién autorizó la sesión remota');
      set({ atencion: t, autoriza: t === 'AnyDesk' ? a : null, estado: 'En atención' });
      hist(k.id, t === 'AnyDesk' ? `Sesión AnyDesk autorizada por ${a}` : 'PC Solution inició atención (visita)', u.nombre);
      bit(u, 'Inició atención', 'caso', k.id, { atencion: t, autoriza: a || null }, ip);
      if (t === 'AnyDesk' && aviso('R6', { roles: ['gerente'] }, `PC Solution abrió una sesión AnyDesk para ${k.id} (${eqN}). Autorizó: ${a}.`, k.id))
        hist(k.id, 'Automático: aviso de acceso remoto al gerente', null, 1);
      return { msg: 'Atención registrada' };
    }
    case 'resolver': {
      need(u, ['proveedor']); estadoDebe('En atención');
      const s = txt(body.solucion, 1000); if (!s) throw E(400, 'Describe la solución aplicada');
      av.c48 = false; av.c72 = false;
      set({ solucion: s, resuelto: ahoraISO(), estado: 'Resuelto', av: JSON.stringify(av) });
      hist(k.id, 'Marcado como resuelto por PC Solution', u.nombre);
      bit(u, 'Marcó caso como resuelto', 'caso', k.id, { solucion: s }, ip);
      if (aviso('R5', { usuarios: [k.quien_id], roles: k.quien_id ? [] : ['asistente'] }, `PC Solution marcó como resuelto ${k.id} (${eqN}). Entra al programa y confirma si ya funciona.`, k.id))
        hist(k.id, `Automático: se pidió confirmación a ${k.quien}`, null, 1);
      return { msg: 'Caso resuelto; se pidió confirmación al usuario' };
    }
    case 'confirmar': case 'rechazar': {
      if (!(u.id === k.quien_id || u.rol === 'asistente')) throw E(403, 'Solo quien reportó o el asistente pueden confirmar');
      estadoDebe('Resuelto');
      if (body.tipo === 'confirmar') {
        set({ confirmado: 1, estado: 'Cerrado' }); hist(k.id, 'Usuario confirmó la solución', u.nombre);
        bit(u, 'Confirmó la solución', 'caso', k.id, '', ip); return { msg: 'Caso cerrado' };
      }
      av.c48 = false; av.c72 = false;
      set({ resuelto: null, solucion: null, estado: 'En atención', av: JSON.stringify(av) });
      hist(k.id, 'Usuario indicó que sigue fallando; el caso vuelve a PC Solution', u.nombre);
      bit(u, 'Rechazó la solución (sigue fallando)', 'caso', k.id, '', ip);
      aviso('R5', { roles: ['proveedor'] }, `${k.id} (${eqN}) sigue fallando según ${u.nombre}. El caso volvió a «En atención».`, k.id);
      return { msg: 'Caso reabierto y devuelto a PC Solution' };
    }
    case 'anular': {
      need(u, ['asistente', 'gerente']); estadoDebe('Nuevo', 'Orden emitida', 'En atención', 'Resuelto');
      const motivos = ['Reporte duplicado', 'Reportado por error', 'No es una falla de TI', 'No es una falla del vehículo', 'Caso de prueba'];
      if (!motivos.includes(body.motivo)) throw E(400, 'Elige un motivo');
      set({ estado: 'Anulado', anulado: JSON.stringify({ motivo: body.motivo, quien: u.nombre }) });
      hist(k.id, `Caso anulado por ${u.nombre}. Motivo: ${body.motivo}`, u.nombre);
      bit(u, 'Anuló caso', 'caso', k.id, { motivo: body.motivo, estado_anterior: k.estado }, ip);
      return { msg: `${k.id} anulado` };
    }
    default: throw E(400, 'Acción no válida');
  }
});

// --- evidencias ---
R('POST', '/api/evidencias', 'auth', ({ u, body, ip }) => {
  let hid = null, cid = null, ref;
  if (body.hallazgo_id) {
    need(u, ADMIN); const h = db.prepare('SELECT * FROM hallazgos WHERE id=?').get(Number(body.hallazgo_id));
    if (!h) throw E(404, 'Hallazgo no encontrado'); hid = h.id; ref = h.codigo;
  } else if (body.caso_id) {
    const k = db.prepare('SELECT * FROM casos WHERE id=?').get(txt(body.caso_id, 20));
    if (!k || !puedeVerCaso(u, k)) throw E(404, 'Caso no encontrado'); cid = k.id; ref = k.id;
  } else throw E(400, 'Falta indicar el hallazgo o el caso');
  const buf = Buffer.from(String(body.datos || ''), 'base64');
  if (!buf.length) throw E(400, 'El archivo está vacío');
  if (buf.length > 10 * 1024 * 1024) throw E(413, 'Máximo 10 MB por archivo');
  const nombre = txt(body.nombre, 150).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_') || 'archivo';
  const ext = path.extname(nombre).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10);
  const tipo = /^[\w.+-]+\/[\w.+-]+$/.test(body.tipo || '') ? body.tipo : 'application/octet-stream';
  const archivo = crypto.randomUUID() + ext; const h = crypto.createHash('sha256').update(buf).digest('hex');
  fs.writeFileSync(path.join(EVID, archivo), buf);
  db.prepare('INSERT INTO evidencias(hallazgo_id,caso_id,nombre,archivo,tipo,tam,sha256,subido_por,fecha) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(hid, cid, nombre, archivo, tipo, buf.length, h, u.nombre, ahoraISO());
  bit(u, 'Adjuntó evidencia', hid ? 'hallazgo' : 'caso', ref, { archivo: nombre, bytes: buf.length, sha256: h }, ip);
  if (cid) hist(cid, `Evidencia adjunta: ${nombre}`, u.nombre);
  return { msg: 'Evidencia adjuntada' };
});
R('GET', '/api/evidencias/:id', 'auth', ({ u, params, res }) => {
  const ev = db.prepare('SELECT * FROM evidencias WHERE id=?').get(Number(params[0]));
  if (!ev) throw E(404, 'Evidencia no encontrada');
  if (ev.hallazgo_id) need(u, ADMIN);
  else { const k = db.prepare('SELECT * FROM casos WHERE id=?').get(ev.caso_id); if (!k || !puedeVerCaso(u, k)) throw E(404, 'Evidencia no encontrada'); }
  const f = path.join(EVID, ev.archivo); if (!fs.existsSync(f)) throw E(404, 'El archivo ya no existe en el servidor');
  const inline = /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(ev.tipo);
  res.writeHead(200, {
    'Content-Type': inline ? ev.tipo : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(ev.nombre)}`,
    'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox"
  });
  fs.createReadStream(f).pipe(res); return ENVIADO;
});

// --- hallazgos de auditoría ---
const camposH = b => ({
  hallazgo: txt(b.hallazgo, 500), gob: txt(b.gob, 100), riesgo: ['Alto', 'Medio', 'Bajo'].includes(b.riesgo) ? b.riesgo : 'Medio',
  sol: txt(b.sol, 1000), responsable: txt(b.responsable, 100) || null, limite: /^\d{4}-\d{2}-\d{2}$/.test(b.limite || '') ? b.limite : null,
  condicion: txt(b.condicion, 1500) || null, criterio: txt(b.criterio, 1000) || null, causa: txt(b.causa, 1000) || null, efecto: txt(b.efecto, 1000) || null
});
const COLS_H = ['hallazgo', 'gob', 'riesgo', 'sol', 'responsable', 'limite', 'condicion', 'criterio', 'causa', 'efecto'];
function siguienteCodigoH() {
  return 'H-' + String(db.prepare("SELECT codigo FROM hallazgos WHERE codigo LIKE 'H-%'").all().reduce((m, r) => Math.max(m, Number(r.codigo.slice(2)) || 0), 0) + 1).padStart(2, '0');
}
R('POST', '/api/hallazgos', ADMIN, ({ u, body, ip }) => {
  const c = camposH(body); if (!c.hallazgo || !c.gob || !c.sol) throw E(400, 'Completa el hallazgo, la gobernanza y la solución');
  const codigo = siguienteCodigoH();
  db.prepare(`INSERT INTO hallazgos(codigo,${COLS_H.join(',')},creado,creado_por) VALUES(?,${COLS_H.map(() => '?').join(',')},?,?)`)
    .run(codigo, ...COLS_H.map(k => c[k]), ahoraISO(), u.nombre);
  bit(u, 'Registró hallazgo', 'hallazgo', codigo, c, ip);
  return { msg: `Hallazgo ${codigo} registrado` };
});
R('PUT', '/api/hallazgos/:id', ADMIN, ({ u, body, params, ip }) => {
  const h = db.prepare('SELECT * FROM hallazgos WHERE id=?').get(Number(params[0])); if (!h) throw E(404, 'Hallazgo no encontrado');
  const c = camposH(body); if (!c.hallazgo || !c.gob || !c.sol) throw E(400, 'Completa el hallazgo, la gobernanza y la solución');
  const cambios = {}; for (const k of Object.keys(c)) if ((h[k] ?? null) !== (c[k] ?? null)) cambios[k] = { antes: h[k], despues: c[k] };
  if (!Object.keys(cambios).length) return { msg: 'Sin cambios' };
  db.prepare(`UPDATE hallazgos SET ${COLS_H.map(k => k + '=?').join(',')},avisado=? WHERE id=?`)
    .run(...COLS_H.map(k => c[k]), cambios.limite ? 0 : h.avisado, h.id);
  bit(u, 'Modificó hallazgo', 'hallazgo', h.codigo, cambios, ip);
  return { msg: 'Hallazgo actualizado' };
});
R('POST', '/api/hallazgos/:id/cumple', ADMIN, ({ u, body, params, ip }) => {
  const h = db.prepare('SELECT * FROM hallazgos WHERE id=?').get(Number(params[0])); if (!h) throw E(404, 'Hallazgo no encontrado');
  const c = body.cumple ? 1 : 0;
  db.prepare('UPDATE hallazgos SET cumple=?, fecha_cumple=? WHERE id=?').run(c, c ? ahoraISO() : null, h.id);
  bit(u, c ? 'Marcó hallazgo como cumplido' : 'Marcó hallazgo como pendiente', 'hallazgo', h.codigo, { evidencias: db.prepare('SELECT COUNT(*) n FROM evidencias WHERE hallazgo_id=?').get(h.id).n }, ip);
  return { msg: c ? `${h.codigo} marcado como cumplido` : `${h.codigo} marcado como pendiente` };
});

// --- inventario ---
function camposE(b) {
  const tipo = CAT.CATEGORIAS.some(c => c.id === b.tipo) ? b.tipo : 'Otro', esPC = tipo === 'Computadora';
  const sw = esPC ? (Array.isArray(b.sw) ? b.sw : String(b.sw || '').split(',')).map(s => txt(s, 60)).filter(Boolean).slice(0, 30) : [];
  return {
    nombre: txt(b.nombre, 100), tipo, ubic: txt(b.ubic, 80), resp: txt(b.resp, 80), critico: b.critico ? 1 : 0,
    uso: txt(b.uso, 200) || null, so: esPC ? txt(b.so, 60) || null : null, sw: JSON.stringify(sw), compra: /^\d{4}-\d{2}$/.test(b.compra || '') ? b.compra : null, activo: b.activo === false ? 0 : 1,
    ficha: JSON.stringify(CAT.limpiarFicha(tipo, b.ficha))
  };
}
// Cambios campo por campo (la ficha se compara dato por dato) para la bitácora
function difEquipo(e, c) {
  const cambios = {};
  for (const k of Object.keys(c)) if (k !== 'ficha' && (e[k] ?? null) !== (c[k] ?? null)) cambios[k] = { antes: e[k], despues: c[k] };
  const fa = JSON.parse(e.ficha || '{}'), fd = JSON.parse(c.ficha);
  for (const k of new Set([...Object.keys(fa), ...Object.keys(fd)])) if (fa[k] !== fd[k]) cambios['ficha.' + k] = { antes: fa[k] ?? null, despues: fd[k] ?? null };
  return cambios;
}
// Columnas del Excel de inventario: las comunes más las de la ficha de cada categoría incluida
function colsEquipos(filas, catSel) {
  const cats = catSel ? [CAT.cat(catSel)] : CAT.CATEGORIAS.filter(c => filas.some(e => e.tipo === c.id));
  const campos = [], vistos = new Set();
  for (const c of cats) for (const f of [...c.campos, ...CAT.COMUNES]) if (!vistos.has(f.k)) { vistos.add(f.k); campos.push(f); }
  const fi = e => e._f || (e._f = JSON.parse(e.ficha || '{}'));
  return [['id', 'Código'], ['nombre', 'Equipo'], ['tipo', 'Categoría'], ['ubic', 'Ubicación'], ['resp', 'Responsable'], [e => e.critico ? 'Sí' : 'No', 'Crítico'], ['uso', 'Uso'],
    ...(cats.some(c => c.id === 'Computadora') ? [['so', 'Sistema operativo'], [e => JSON.parse(e.sw || '[]').join('; '), 'Software instalado']] : []),
    ...campos.map(f => [e => fi(e)[f.k] ?? '', (catSel || f.k !== 'subtipo' ? f.l : 'Tipo / tecnología') + (f.u ? ` (${f.u})` : '')]),
    ['compra', 'Compra (año-mes)'], [e => e.activo ? 'Activo' : 'De baja', 'Estado'], ['fallas', 'Fallas registradas'],
    [e => CAT.observaciones({ ...e, sw: JSON.parse(e.sw || '[]'), ficha: fi(e) }, hoyLocal()).map(o => o.t).join('; '), 'Observaciones de auditoría']];
}
R('POST', '/api/equipos', ADMIN, ({ u, body, ip }) => {
  const id = txt(body.id, 15).toUpperCase();
  if (!/^[A-Z0-9-]{2,15}$/.test(id)) throw E(400, 'El código debe tener letras, números o guiones (ej.: PC-06)');
  if (db.prepare('SELECT 1 FROM equipos WHERE id=?').get(id)) throw E(409, `Ya existe un equipo con el código ${id}`);
  const c = camposE(body); if (!c.nombre) throw E(400, 'Escribe el nombre del equipo');
  db.prepare('INSERT INTO equipos(id,nombre,tipo,ubic,resp,critico,uso,so,sw,compra,activo,ficha) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, c.nombre, c.tipo, c.ubic, c.resp, c.critico, c.uso, c.so, c.sw, c.compra, c.activo, c.ficha);
  bit(u, 'Agregó equipo al inventario', 'equipo', id, { ...c, sw: JSON.parse(c.sw), ficha: JSON.parse(c.ficha) }, ip);
  return { msg: `Equipo ${id} agregado` };
});
R('PUT', '/api/equipos/:id', ADMIN, ({ u, body, params, ip }) => {
  const e = db.prepare('SELECT * FROM equipos WHERE id=?').get(params[0]); if (!e) throw E(404, 'Equipo no encontrado');
  const c = camposE(body); if (!c.nombre) throw E(400, 'Escribe el nombre del equipo');
  const cambios = difEquipo(e, c);
  if (!Object.keys(cambios).length) return { msg: 'Sin cambios' };
  db.prepare('UPDATE equipos SET nombre=?,tipo=?,ubic=?,resp=?,critico=?,uso=?,so=?,sw=?,compra=?,activo=?,ficha=? WHERE id=?')
    .run(c.nombre, c.tipo, c.ubic, c.resp, c.critico, c.uso, c.so, c.sw, c.compra, c.activo, c.ficha, e.id);
  bit(u, 'Modificó equipo', 'equipo', e.id, cambios, ip);
  return { msg: `Equipo ${e.id} actualizado` };
});

// --- reglas ---
R('POST', '/api/reglas/:id', ['asistente', 'gerente'], ({ u, body, params, ip }) => {
  const r = db.prepare('SELECT * FROM reglas WHERE id=?').get(params[0]); if (!r) throw E(404, 'Regla no encontrada');
  const a = body.activa ? 1 : 0; db.prepare('UPDATE reglas SET activa=? WHERE id=?').run(a, r.id);
  bit(u, a ? 'Activó regla automática' : 'Desactivó regla automática', 'regla', r.id, r.nombre, ip);
  return { msg: `${r.nombre}: ${a ? 'activada' : 'desactivada'}` };
});

// --- usuarios ---
R('POST', '/api/usuarios', ADMIN, ({ u, body, ip }) => {
  const usuario = normUsuario(body.usuario), nombre = txt(body.nombre, 80), rol = body.rol, clave = String(body.clave || ''), area = AREAS.includes(body.area) ? body.area : null;
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw E(400, 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto o guion');
  if (!nombre) throw E(400, 'Escribe el nombre');
  if (!ROLES[rol]) throw E(400, 'Rol no válido');
  if (u.rol === 'asistente' && ['gerente', 'auditor'].includes(rol)) throw E(403, 'Solo el gerente o el auditor pueden crear usuarios con ese rol');
  if (clave.length < 8) throw E(400, 'La contraseña inicial debe tener al menos 8 caracteres');
  if (db.prepare('SELECT 1 FROM usuarios WHERE usuario=?').get(usuario)) throw E(409, 'Ese nombre de usuario ya existe');
  db.prepare('INSERT INTO usuarios(usuario,nombre,rol,hash,area,creado) VALUES(?,?,?,?,?,?)').run(usuario, nombre, rol, hashClave(clave), area, ahoraISO());
  bit(u, 'Creó usuario', 'usuario', usuario, { nombre, rol, area }, ip);
  return { msg: `Usuario ${usuario} creado. Deberá cambiar la contraseña al entrar.` };
});
R('PUT', '/api/usuarios/:id', ADMIN, ({ u, body, params, ip }) => {
  const x = db.prepare('SELECT * FROM usuarios WHERE id=?').get(Number(params[0])); if (!x) throw E(404, 'Usuario no encontrado');
  const nombre = txt(body.nombre, 80) || x.nombre, rol = ROLES[body.rol] ? body.rol : x.rol, activo = body.activo === false ? 0 : 1, area = AREAS.includes(body.area) ? body.area : x.area;
  const usuario = body.usuario === undefined ? x.usuario : normUsuario(body.usuario);
  if (usuario !== x.usuario) {
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw E(400, 'El usuario debe tener de 3 a 30 letras, números, punto o guion (ej.: dariel.mencia)');
    if (db.prepare('SELECT 1 FROM usuarios WHERE usuario=? AND id<>?').get(usuario, x.id)) throw E(409, `El usuario «${usuario}» ya lo usa otra persona`);
  }
  if (x.id === u.id && (rol !== x.rol || !activo)) throw E(400, 'No puedes cambiar tu propio rol ni desactivarte');
  if (u.rol === 'asistente' && (['gerente', 'auditor'].includes(rol) || ['gerente', 'auditor'].includes(x.rol))) throw E(403, 'Solo el gerente o el auditor pueden modificar ese usuario');
  const cambios = {};
  if (usuario !== x.usuario) cambios.usuario = { antes: x.usuario, despues: usuario };
  if (nombre !== x.nombre) cambios.nombre = { antes: x.nombre, despues: nombre };
  if (rol !== x.rol) cambios.rol = { antes: x.rol, despues: rol };
  if (area !== x.area) cambios.area = { antes: x.area, despues: area };
  if (activo !== x.activo) cambios.activo = { antes: !!x.activo, despues: !!activo };
  db.prepare('UPDATE usuarios SET usuario=?, nombre=?, rol=?, activo=?, area=?, solicitud=0 WHERE id=?').run(usuario, nombre, rol, activo, area, x.id);
  if (body.clave) {
    if (String(body.clave).length < 8) throw E(400, 'La contraseña debe tener al menos 8 caracteres');
    db.prepare('UPDATE usuarios SET hash=?, cambiar_clave=1 WHERE id=?').run(hashClave(String(body.clave)), x.id);
    cambios.clave = 'restablecida';
  }
  if (!activo || body.clave) db.prepare('DELETE FROM sesiones WHERE usuario_id=?').run(x.id);
  if (Object.keys(cambios).length) bit(u, 'Modificó usuario', 'usuario', x.usuario, cambios, ip);
  return { msg: cambios.usuario ? `Usuario actualizado. Ahora entra como «${usuario}» (o escribiendo su nombre).` : 'Usuario actualizado' };
});
R('POST', '/api/ejemplos/borrar', ['gerente', 'auditor', 'asistente'], ({ u, ip }) => {
  const ids = db.prepare('SELECT id FROM casos WHERE ejemplo=1').all().map(r => r.id);
  if (!ids.length) return { msg: 'No quedan casos de ejemplo' };
  const q = ids.map(() => '?').join(',');
  for (const ev of db.prepare(`SELECT archivo FROM evidencias WHERE caso_id IN (${q})`).all(...ids)) fs.rmSync(path.join(EVID, ev.archivo), { force: true });
  db.exec('BEGIN');
  try {
    db.prepare(`DELETE FROM evidencias WHERE caso_id IN (${q})`).run(...ids);
    db.prepare(`DELETE FROM notif WHERE aviso_id IN (SELECT id FROM avisos WHERE caso IN (${q}))`).run(...ids);
    db.prepare(`DELETE FROM avisos WHERE caso IN (${q})`).run(...ids);
    db.prepare(`DELETE FROM historial WHERE caso IN (${q})`).run(...ids);
    db.prepare(`DELETE FROM casos WHERE id IN (${q})`).run(...ids);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  bit(u, 'Borró los casos de ejemplo', 'sistema', null, { casos: ids }, ip);
  return { msg: `Se borraron ${ids.length} casos de ejemplo` };
});

// --- bitácora y exportaciones ---
R('GET', '/api/bitacora', ['gerente', 'auditor'], () => db.prepare('SELECT id,fecha,usuario,rol,accion,entidad,entidad_id,detalle,ip FROM bitacora ORDER BY id DESC LIMIT 3000').all());
R('GET', '/api/bitacora/verificar', ['gerente', 'auditor'], ({ u, ip }) => {
  const r = verificarBitacora(); bit(u, 'Verificó la integridad de la bitácora', 'sistema', null, r, ip); return r;
});
function csv(filas, cols) {
  const q = v => {
    v = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // evita fórmulas en Excel
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  return '﻿' + [cols.map(c => q(c[1])).join(','), ...filas.map(f => cols.map(c => q(typeof c[0] === 'function' ? c[0](f) : f[c[0]])).join(','))].join('\r\n');
}
const fLocal = iso => { if (!iso) return ''; const d = new Date(iso); return d.toLocaleDateString('es-HN', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('es-HN', { hour: '2-digit', minute: '2-digit', hour12: false }); };
function filtrarCasos(filas, q, eqs) {
  const f = k => { const v = q.get(k); return v && v !== 'todas' ? v : null; };
  const fecha = k => { const v = q.get(k); return /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null; };
  const desde = fecha('desde'), hasta = fecha('hasta'), cat = f('cat'), falla = f('falla'), prio = f('prio');
  const tipo = Object.fromEntries(eqs.map(e => [e.id, e.tipo]));
  const dia = iso => { const d = new Date(iso); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const amb = q.get('ambito');
  const lista = filas.filter(k => { const d = dia(k.fecha); return (amb !== 'ti' || !esVeh(k)) && (amb !== 'veh' || esVeh(k)) && (!desde || d >= desde) && (!hasta || d <= hasta) && (!cat || tipo[k.equipo] === cat) && (!falla || k.cat === falla) && (!prio || k.prioridad === prio); });
  return { lista, sufijo: desde || hasta ? `-${desde || 'inicio'}_${hasta || 'hoy'}` : '' };
}
R('GET', '/api/exportar/:tipo', ADMIN, ({ u, params, q, res, ip }) => {
  let filas, cols, sufijo = ''; const t = params[0];
  if (t === 'hallazgos') {
    filas = listaHallazgos();
    cols = [['codigo', 'Código'], ['hallazgo', 'Hallazgo encontrado'], ['gob', 'Gobernanza (COBIT)'], ['riesgo', 'Riesgo'], ['sol', 'Solución brindada / recomendación'], ['responsable', 'Responsable'],
      ['condicion', 'Condición'], ['criterio', 'Criterio'], ['causa', 'Causa'], ['efecto', 'Efecto'],
      [h => h.limite ? h.limite.split('-').reverse().join('/') : '', 'Fecha límite'], [h => h.cumple ? 'Sí' : 'No', 'Cumple'], [h => fLocal(h.fecha_cumple), 'Fecha de cumplimiento'],
      [h => h.evid.map(e => e.nombre).join(' | '), 'Evidencias'], [h => h.evid.map(e => e.sha256).join(' | '), 'SHA-256 de evidencias'], ['creado_por', 'Registrado por']];
  } else if (t === 'casos') {
    const fc = filtrarCasos(db.prepare('SELECT * FROM casos ORDER BY fecha').all(), q, db.prepare('SELECT id,tipo FROM equipos').all()); filas = fc.lista; sufijo = fc.sufijo;
    cols = [['id', 'Caso'], ['equipo', 'Equipo'], ['descr', 'Falla'], ['cat', 'Tipo'], [k => esVeh(k) ? 'Vehículo (taller)' : k.prioridad, 'Prioridad'], ['estado', 'Estado'], ['quien', 'Reportó'], [k => fLocal(k.fecha), 'Reportado'],
      ['orden', 'Orden de compra'], ['monto', 'Monto (L)'], [k => esVeh(k) ? (k.taller ? 'Taller: ' + k.taller : '') : k.atencion, 'Atención'], ['autoriza', 'Autorizó AnyDesk'], ['km', 'Kilometraje'], ['solucion', 'Solución'], [k => fLocal(k.resuelto), 'Resuelto'],
      [k => k.resuelto ? Math.round(horas(k.fecha, k.resuelto)) : '', 'Horas para resolver'], [k => k.resuelto && !esVeh(k) ? (horas(k.fecha, k.resuelto) <= SLA[k.prioridad] ? 'Sí' : 'No') : '', 'Dentro del tiempo acordado'],
      [k => esVeh(k) ? '' : k.confirmado ? 'Sí' : 'No', 'Confirmado por usuario'], [k => k.ejemplo ? 'Sí' : 'No', 'Dato de ejemplo']];
  } else if (t === 'equipos') {
    const cs = CAT.CATEGORIAS.find(c => c.id === q.get('cat'));
    filas = db.prepare("SELECT e.*, (SELECT COUNT(*) FROM casos c WHERE c.equipo=e.id AND c.estado<>'Anulado') AS fallas FROM equipos e" + (cs ? ' WHERE e.tipo=?' : '') + ' ORDER BY e.id').all(...(cs ? [cs.id] : []));
    cols = colsEquipos(filas, cs && cs.id); if (cs) sufijo = '-' + cs.prefijo.toLowerCase();
  } else if (t === 'bitacora') {
    need(u, ['gerente', 'auditor']);
    filas = db.prepare('SELECT * FROM bitacora ORDER BY id').all();
    cols = [['id', 'N.º'], [b => fLocal(b.fecha), 'Fecha'], ['usuario', 'Usuario'], ['rol', 'Rol'], ['accion', 'Acción'], ['entidad', 'Entidad'], ['entidad_id', 'Referencia'], ['detalle', 'Detalle'], ['ip', 'IP'], ['hash', 'Hash SHA-256']];
  } else if (t === 'avisos') {
    filas = db.prepare('SELECT * FROM avisos ORDER BY id').all();
    cols = [[a => fLocal(a.fecha), 'Fecha'], ['regla', 'Regla'], ['para', 'Para'], ['texto', 'Aviso'], ['caso', 'Caso'], ['externos', 'Entrega al celular']];
  } else throw E(404, 'Exportación no válida');
  bit(u, 'Exportó datos', 'exportación', t + sufijo, { filas: filas.length }, ip);
  res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="alimsa-${t}${sufijo}-${hoyLocal()}.csv"` });
  res.end(csv(filas, cols)); return ENVIADO;
});

// ---------- servidor HTTP ----------
const esHttps = req => req.headers['x-forwarded-proto'] === 'https' || !!req.headers['cf-visitor'];
function cookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(x => x[0])); }
function sesion(req) {
  const t = cookies(req).sid; if (!t) return null;
  const s = db.prepare('SELECT * FROM sesiones WHERE token=?').get(sha(t));
  if (!s || new Date(s.expira) < new Date()) return null;
  return db.prepare('SELECT * FROM usuarios WHERE id=? AND activo=1').get(s.usuario_id) || null;
}
function leer(req) {
  return new Promise((ok, mal) => {
    let n = 0; const ch = [];
    req.on('data', d => { n += d.length; if (n > 15e6) { mal(E(413, 'Archivo demasiado grande (máximo 10 MB)')); req.destroy(); } else ch.push(d); });
    req.on('end', () => { try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString('utf8')) : {}); } catch { mal(E(400, 'Datos no válidos')); } });
    req.on('error', mal);
  });
}
function json(res, s, o) { if (res.headersSent) return; res.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
function estatico(p, res) {
  if (p === '/') p = '/index.html';
  const f = path.normalize(path.join(PUB, p));
  if (!f.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, d) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(d);
  });
}
const srv = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); if (esHttps(req)) res.setHeader('Strict-Transport-Security', 'max-age=15552000'); res.setHeader('Referrer-Policy', 'same-origin'); res.setHeader('X-Frame-Options', 'DENY');
  try {
    const url = new URL(req.url, 'http://local'); const p = decodeURIComponent(url.pathname);
    if (!p.startsWith('/api/')) return estatico(p, res);
    const r = rutas.find(r => r.m === req.method && r.re.test(p));
    if (!r) throw E(404, 'Ruta no encontrada');
    const u = sesion(req);
    if (r.acc !== 'publico') {
      if (!u) throw E(401, 'Inicia sesión');
      if (u.cambiar_clave && !['/api/yo', '/api/yo/clave', '/api/logout'].includes(p)) throw E(403, 'Debes cambiar tu contraseña antes de continuar');
      if (Array.isArray(r.acc) && !r.acc.includes(u.rol)) throw E(403, 'No tienes permiso para esta acción');
    }
    let body = {};
    if (req.method === 'POST' || req.method === 'PUT') {
      if (!(req.headers['content-type'] || '').startsWith('application/json')) throw E(415, 'Solicitud no válida');
      body = await leer(req);
    }
    const ipLocal = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    const ip = (ipLocal === '127.0.0.1' || ipLocal === '::1') && req.headers['cf-connecting-ip'] ? txt(req.headers['cf-connecting-ip'], 45) : ipLocal;
    const out = await r.fn({ u, body, params: p.match(r.re).slice(1), q: url.searchParams, ip, req, res });
    if (out === ENVIADO) return;
    json(res, 200, out ?? { ok: true });
  } catch (e) {
    if (e instanceof Err) json(res, e.s, { error: e.message });
    else { console.error(e); json(res, 500, { error: 'Error interno del servidor' }); }
  }
});

// Importación de hallazgos: si existe datos/importar-hallazgos.json se carga una vez y se renombra
function importarHallazgos() {
  const f = path.join(DATOS, 'importar-hallazgos.json'); if (!fs.existsSync(f)) return;
  const lote = JSON.parse(fs.readFileSync(f, 'utf8'));
  const creados = [], omitidos = [];
  for (const b of lote.hallazgos || []) {
    const codigo = txt(b.codigo, 10).toUpperCase(); const c = camposH(b);
    if (!/^[A-Z]{1,3}-\d{1,3}$/.test(codigo) || !c.hallazgo) { omitidos.push(codigo || '(sin código)'); continue; }
    if (db.prepare('SELECT 1 FROM hallazgos WHERE codigo=?').get(codigo)) { omitidos.push(codigo + ' (ya existía)'); continue; }
    db.prepare(`INSERT INTO hallazgos(codigo,${COLS_H.join(',')},creado,creado_por) VALUES(?,${COLS_H.map(() => '?').join(',')},?,?)`)
      .run(codigo, ...COLS_H.map(k => c[k]), ahoraISO(), txt(lote.registrado_por, 80) || 'Importación');
    creados.push(codigo);
  }
  bit(null, 'Importó hallazgos desde documento', 'hallazgo', null, { fuente: lote.fuente || '', creados, omitidos });
  fs.renameSync(f, f.replace(/\.json$/, '') + '-importado-' + hoyLocal() + '.json');
  console.log(`  Hallazgos importados: ${creados.length} (${creados.join(', ')})${omitidos.length ? '; omitidos: ' + omitidos.join(', ') : ''}`);
}
importarHallazgos();
motor();
setInterval(motor, 60 * 1000);
setInterval(() => db.prepare('DELETE FROM sesiones WHERE expira<?').run(ahoraISO()), 6 * 36e5);

srv.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`\nEl puerto ${cfg.puerto} ya está en uso. ¿El programa ya está abierto en otra ventana? Ciérrala o cambia "puerto" en config.json.\n`);
  else console.error(e);
  process.exit(1);
});
srv.listen(cfg.puerto, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\n  Alimsa Soporte está funcionando.\n');
  console.log(`  En esta computadora:      http://localhost:${cfg.puerto}`);
  for (const ip of ips) console.log(`  Otras PCs y celulares:    http://${ip}:${cfg.puerto}`);
  console.log('\n  No cierres esta ventana mientras se use el programa.\n');
});
