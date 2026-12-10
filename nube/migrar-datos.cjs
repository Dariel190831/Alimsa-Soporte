// Convierte la base local (datos/alimsa.db) en un archivo SQL para cargarlo en Cloudflare D1.
// Uso: node migrar-datos.cjs <ruta de alimsa.db> <archivo .sql de salida> [iteraciones PBKDF2]
// - Las contraseñas pasan del formato scrypt al formato PBKDF2 que usa la nube.
//   Las que siguen con la contraseña inicial se convierten sin cambiarlas; las demás reciben una
//   contraseña temporal (se muestra solo en esta pantalla) y deberán cambiarla al entrar.
// - Se agrega un registro "Migración a la nube" al final de la bitácora, encadenado al último.
process.removeAllListeners('warning');
const fs = require('node:fs'), crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const [, , origen, destino, iterArg] = process.argv;
if (!origen || !destino) { console.error('Uso: node migrar-datos.cjs datos/alimsa.db salida.sql [iteraciones]'); process.exit(1); }
const ITER = Number(iterArg) || 10000;
const CLAVE_INICIAL = JSON.parse(fs.readFileSync(require('node:path').join(__dirname, '..', 'config.json'), 'utf8')).clave_inicial;
if (!CLAVE_INICIAL) { console.error('Falta clave_inicial en config.json'); process.exit(1); }
const db = new DatabaseSync(origen, { readOnly: true });
const val = v => v === null || v === undefined ? 'NULL' : typeof v === 'number' || typeof v === 'bigint' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
const pbkdf2 = clave => { const salt = crypto.randomBytes(16).toString('hex'); return `pbkdf2$${ITER}$${salt}$${crypto.pbkdf2Sync(clave, Buffer.from(salt, 'hex'), ITER, 32, 'sha256').toString('hex')}`; };
const esScrypt = (clave, g) => { const [s, h] = String(g).split(':'); return !!s && !!h && crypto.timingSafeEqual(crypto.scryptSync(clave, s, 64), Buffer.from(h, 'hex')); };
const temporal = () => 'Temp-' + crypto.randomBytes(4).toString('hex') + '-' + crypto.randomInt(10, 99);

const TABLAS = ['usuarios', 'sesiones', 'equipos', 'casos', 'historial', 'reglas', 'avisos', 'notif', 'hallazgos', 'evidencias', 'bitacora', 'kv', 'push_subs'];
const sql = [], temporales = [], conteo = {};
for (const t of TABLAS) {
  const filas = db.prepare(`SELECT * FROM ${t}`).all(); conteo[t] = filas.length;
  for (let f of filas) {
    if (t === 'usuarios' && !String(f.hash).startsWith('pbkdf2$')) {
      if (esScrypt(CLAVE_INICIAL, f.hash)) f = { ...f, hash: pbkdf2(CLAVE_INICIAL) };
      else { const c = temporal(); temporales.push([f.usuario, c]); f = { ...f, hash: pbkdf2(c), cambiar_clave: 1 }; }
    }
    if (t === 'kv' && String(f.k).startsWith('lim:')) continue;
    const cols = Object.keys(f);
    sql.push(`INSERT INTO ${t}(${cols.join(',')}) VALUES(${cols.map(c => val(f[c])).join(',')});`);
  }
}
// registro de la migración en la bitácora (misma fórmula de hash que el programa)
const ult = db.prepare('SELECT hash FROM bitacora ORDER BY id DESC LIMIT 1').get();
const r = { hash_prev: ult ? ult.hash : 'INICIO', fecha: new Date().toISOString(), usuario: 'Sistema', rol: 'Sistema', accion: 'Migración a la nube', entidad: 'sistema', entidad_id: null,
  detalle: JSON.stringify({ destino: 'Cloudflare D1', registros: conteo, claves_temporales: temporales.map(x => x[0]) }), ip: null };
r.hash = crypto.createHash('sha256').update([r.hash_prev, r.fecha, r.usuario, r.rol, r.accion, r.entidad, r.entidad_id ?? '', r.detalle, r.ip ?? ''].join('|')).digest('hex');
sql.push(`INSERT INTO bitacora(fecha,usuario,rol,accion,entidad,entidad_id,detalle,ip,hash_prev,hash) VALUES(${[r.fecha, r.usuario, r.rol, r.accion, r.entidad, r.entidad_id, r.detalle, r.ip, r.hash_prev, r.hash].map(val).join(',')});`);
fs.writeFileSync(destino, sql.join('\n') + '\n');
console.log('Registros:', JSON.stringify(conteo));
console.log('Archivo SQL:', destino, `(${sql.length} instrucciones)`);
for (const [u, c] of temporales) console.log(`CONTRASEÑA TEMPORAL  ${u}: ${c}`);
const ev = db.prepare('SELECT archivo FROM evidencias').all().map(x => x.archivo);
fs.writeFileSync(destino.replace(/\.sql$/, '') + '-evidencias.json', JSON.stringify(ev));
console.log('Archivos de evidencia a subir:', ev.length);
