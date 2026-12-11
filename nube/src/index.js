// Alimsa Soporte — versión en la nube (Cloudflare Workers + D1 + KV)
// Misma API que server.js (versión local). Diferencias: base de datos D1 (SQLite), evidencias en KV,
// motor de alertas como tarea programada cada minuto, horas en hora de Honduras (UTC-6) y cifrado con WebCrypto.
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { AsyncLocalStorage } from 'node:async_hooks';
import CAT from '../../public/categorias.js';
import AUD from '../../public/auditoria.js';
import * as EJ from './ejemplo-aud.js';

let DB, EVID, ENV, cfg, SLA;
function configurar(env) {
  ENV = env; DB = env.DB; EVID = env.EVID;
  let sla = { Alta: 24, Media: 48, Baja: 72 }; try { if (env.SLA_HORAS) sla = JSON.parse(env.SLA_HORAS); } catch { }
  cfg = {
    ntfy_servidor: env.NTFY_SERVIDOR || 'https://ntfy.sh', telegram_token: env.TELEGRAM_TOKEN || '',
    push_contacto: env.PUSH_CONTACTO || 'mailto:soporte@alimsa.hn', url_publica: env.URL_PUBLICA || '',
    iter: Number(env.PBKDF2_ITER) || 10000
  };
  SLA = sla;
}
const als = new AsyncLocalStorage();
const fondo = p => { const s = als.getStore(); if (s) s.waitUntil(p.catch(e => console.warn('Tarea en segundo plano:', e && e.message))); };

const ROLES = { asistente: 'Asistente administrativo', gerente: 'Gerente general', auditor: 'Auditor', personal: 'Personal de oficina', proveedor: 'Proveedor (PC Solution)' };
const ADMIN = ['asistente', 'gerente', 'auditor'];
// Perfiles separados: la empresa (asistente y gerente) gestiona TI; el auditor audita y consulta todo en solo lectura.
const GESTION = ['asistente', 'gerente']; // quién modifica los datos de TI de la empresa
const VE_USR = ['gerente', 'auditor']; // quién ve la lista de usuarios (el auditor, como evidencia de accesos)
const ADM_USR = ['gerente']; // quién crea, aprueba y modifica usuarios
const AUD_EDIT = ['auditor']; // quién registra y modifica la auditoría
const CATS = ['Hardware', 'Software', 'Red', 'Impresión', 'Cámaras'];
const CATS_VEH = CAT.FALLAS_VEH;
const esVeh = k => k.ambito === 'veh';
const VE_FICHA = ['asistente', 'gerente', 'auditor', 'proveedor']; // quién ve la ficha técnica completa
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const AREAS = ['Gerencia', 'Subgerencia', 'Administración', 'Sistemas', 'Supervisión', 'Operaciones', 'Auditoría', 'Proveedor externo', 'Otra'];
const ZONA = 'America/Tegucigalpa', DESFASE = 6 * 36e5; // Honduras: UTC-6 todo el año

// ---------- utilidades ----------
const ahoraISO = () => new Date().toISOString();
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const txt = (v, max = 300) => String(v ?? '').trim().slice(0, max);
const horas = (a, b) => (new Date(b) - new Date(a)) / 36e5;
const dur = h => h < 48 ? Math.round(h) + ' h' : (h / 24).toFixed(1).replace('.0', '') + ' días';
const L = n => 'L ' + Number(n || 0).toLocaleString('es-HN');
const p2 = n => String(n).padStart(2, '0');
const local = x => new Date(new Date(x).getTime() - DESFASE); // fecha "de pared" de Honduras, leída con getUTC*
const hoyLocal = () => { const d = local(Date.now()); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); };
const toKey = iso => { const d = local(iso); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1); };
const hex = b => Buffer.from(b).toString('hex');
async function pbkdf2(clave, salt, iter) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveBits']);
  return Buffer.from(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(salt, 'hex'), iterations: iter }, k, 256));
}
async function hashClave(clave) { const salt = crypto.randomBytes(16).toString('hex'); return `pbkdf2$${cfg.iter}$${salt}$${hex(await pbkdf2(clave, salt, cfg.iter))}`; }
async function verClave(clave, guardado) {
  const g = String(guardado);
  if (g.startsWith('pbkdf2$')) {
    const [, it, salt, h] = g.split('$'); const esperado = Buffer.from(h || '', 'hex');
    if (!salt || esperado.length !== 32) return false;
    return crypto.timingSafeEqual(await pbkdf2(clave, salt, Number(it)), esperado);
  }
  const [salt, h] = g.split(':'); if (!salt || !h) return false; // formato antiguo (scrypt) de la versión local
  return crypto.timingSafeEqual(crypto.scryptSync(clave, salt, 64), Buffer.from(h, 'hex'));
}
// "Dariel Mencia" -> "dariel.mencia": así cada persona puede entrar escribiendo su nombre
const normUsuario = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, '.').replace(/[^a-z0-9._-]/g, '').slice(0, 30);
class Err extends Error { constructor(s, m) { super(m); this.s = s; } }
const E = (s, m) => new Err(s, m);
function need(u, roles) { if (!roles.includes(u.rol)) throw E(403, 'No tienes permiso para esta acción'); }

// ---------- base de datos (D1) ----------
const lim = a => a.map(v => v === undefined ? null : v);
const st = (sql, a) => DB.prepare(sql).bind(...lim(a));
const one = (sql, ...a) => st(sql, a).first();
const all = async (sql, ...a) => (await st(sql, a).all()).results;
const run = (sql, ...a) => st(sql, a).run();
const kvGet = async k => { const r = await one('SELECT v FROM kv WHERE k=?', k); return r ? r.v : null; };
const kvSet = (k, v) => run('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, String(v));
async function sig(k, inicio) {
  const r = await one('UPDATE kv SET v=CAST(v AS INTEGER)+1 WHERE k=? RETURNING v', k);
  if (r) return Number(r.v) - 1;
  await run('INSERT OR IGNORE INTO kv(k,v) VALUES(?,?)', k, String(inicio)); return sig(k, inicio);
}

// ---------- bitácora encadenada ----------
function lineaBit(r) { return [r.hash_prev, r.fecha, r.usuario, r.rol, r.accion, r.entidad, r.entidad_id ?? '', r.detalle, r.ip ?? ''].join('|'); }
async function bit(u, accion, entidad, entidadId, detalle, ip) {
  for (let intento = 0; intento < 6; intento++) {
    const prev = await one('SELECT hash FROM bitacora ORDER BY id DESC LIMIT 1');
    const r = {
      hash_prev: prev ? prev.hash : 'INICIO', fecha: ahoraISO(),
      usuario: u ? `${u.nombre} (${u.usuario})` : 'Sistema', rol: u ? (ROLES[u.rol] || u.rol) : 'Sistema',
      accion, entidad: entidad || '', entidad_id: entidadId == null ? null : String(entidadId),
      detalle: typeof detalle === 'string' ? detalle : JSON.stringify(detalle ?? ''), ip: ip || null
    };
    r.hash = sha(lineaBit(r));
    try {
      await run('INSERT INTO bitacora(fecha,usuario,rol,accion,entidad,entidad_id,detalle,ip,hash_prev,hash) VALUES(?,?,?,?,?,?,?,?,?,?)',
        r.fecha, r.usuario, r.rol, r.accion, r.entidad, r.entidad_id, r.detalle, r.ip, r.hash_prev, r.hash);
      return;
    } catch (e) { if (!/UNIQUE/i.test(String(e.message))) throw e; } // otra petición escribió primero: se encadena detrás de ella
  }
  throw E(503, 'El servidor está ocupado; intenta de nuevo');
}
async function verificarBitacora() {
  let prev = 'INICIO', n = 0, desde = 0;
  for (;;) {
    const lote = await all('SELECT * FROM bitacora WHERE id>? ORDER BY id LIMIT 2000', desde);
    for (const r of lote) {
      n++;
      if (r.hash_prev !== prev || sha(lineaBit(r)) !== r.hash) return { ok: false, registros: n, roto_en: r.id, fecha: r.fecha };
      prev = r.hash; desde = r.id;
    }
    if (lote.length < 2000) return { ok: true, registros: n };
  }
}

function prioridadAuto(e, cat) {
  if (e && e.critico) return 'Alta';
  if (cat === 'Red' || cat === 'Cámaras') return 'Alta';
  if (e && e.tipo === 'Impresora') return 'Baja';
  return 'Media';
}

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
// ---------- notificaciones de la app (Web Push, RFC 8291 + VAPID RFC 8292) con WebCrypto ----------
const S = crypto.subtle;
const b64u = b => Buffer.from(b).toString('base64url');
let VAPID = null;
async function vapid() {
  if (VAPID) return VAPID;
  let pem = await kvGet('vapid_priv'), pub = await kvGet('vapid_pub');
  if (!pem || !pub) { // primera vez sin datos migrados: se crean claves nuevas
    const par = await S.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const der = Buffer.from(await S.exportKey('pkcs8', par.privateKey));
    pem = '-----BEGIN PRIVATE KEY-----\n' + der.toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
    pub = b64u(await S.exportKey('raw', par.publicKey));
    await kvSet('vapid_priv', pem); await kvSet('vapid_pub', pub);
  }
  const der = Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ''), 'base64');
  VAPID = { priv: await S.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']), pub };
  return VAPID;
}
async function hkdf(ikm, salt, info, bytes) {
  const k = await S.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return Buffer.from(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, bytes * 8));
}
async function cifrarPush(sub, texto) {
  const uaPub = Buffer.from(sub.p256dh, 'base64url'), authSec = Buffer.from(sub.auth, 'base64url');
  const par = await S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = Buffer.from(await S.exportKey('raw', par.publicKey));
  const ua = await S.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const compartido = Buffer.from(await S.deriveBits({ name: 'ECDH', public: ua }, par.privateKey, 256));
  const ikm = await hkdf(compartido, authSec, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]), 32);
  const salt = crypto.randomBytes(16);
  const cek = await hkdf(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
  const k = await S.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const cuerpo = Buffer.from(await S.encrypt({ name: 'AES-GCM', iv: nonce }, k, Buffer.concat([Buffer.from(texto, 'utf8'), Buffer.from([2])])));
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, cuerpo]);
}
async function jwtVapid(endpoint) {
  const v = await vapid();
  const h = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const p = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: cfg.push_contacto }));
  const firma = await S.sign({ name: 'ECDSA', hash: 'SHA-256' }, v.priv, Buffer.from(h + '.' + p)); // r||s (64 bytes), lo que pide ES256
  return h + '.' + p + '.' + b64u(firma);
}
async function enviarPush(usuarioId, titulo, texto, caso) {
  const subs = await all('SELECT * FROM push_subs WHERE usuario_id=?', usuarioId); let ok = 0;
  const v = await vapid();
  for (const s of subs) {
    try {
      const r = await fetch(s.endpoint, {
        method: 'POST', signal: AbortSignal.timeout(10000), body: await cifrarPush(s, JSON.stringify({ titulo, texto, caso: caso || null })),
        headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high', Authorization: `vapid t=${await jwtVapid(s.endpoint)}, k=${v.pub}` }
      });
      if (r.status === 404 || r.status === 410) await run('DELETE FROM push_subs WHERE id=?', s.id);
      else if (r.ok) ok++;
      else console.warn('Push rechazado', r.status, await r.text().catch(() => ''));
    } catch (e) { console.warn('Push sin conexión:', e.message); }
  }
  return { total: subs.length, ok };
}
async function aviso(rid, dest, texto, caso) {
  const regla = await one('SELECT * FROM reglas WHERE id=?', rid);
  if (!regla || !regla.activa) return false;
  const ids = new Set((dest.usuarios || []).filter(x => x != null));
  for (const rol of dest.roles || []) for (const u of await all('SELECT id FROM usuarios WHERE rol=? AND activo=1', rol)) ids.add(u.id);
  const users = [];
  for (const id of ids) { const u = await one('SELECT * FROM usuarios WHERE id=? AND activo=1', id); if (u) users.push(u); }
  const para = [...(dest.roles || []).map(r => ROLES[r]), ...users.filter(u => !(dest.roles || []).includes(u.rol)).map(u => u.nombre)].join(', ') || '(sin destinatario activo)';
  const a = await run('INSERT INTO avisos(fecha,regla,para,texto,caso) VALUES(?,?,?,?,?)', ahoraISO(), rid, para, texto, caso ?? null);
  const aid = a.meta.last_row_id;
  if (users.length) await DB.batch(users.map(u => st('INSERT INTO notif(aviso_id,usuario_id) VALUES(?,?)', [aid, u.id])));
  for (const u of users) {
    fondo(enviarPush(u.id, regla.nombre, texto, caso));
    if (u.ntfy || u.telegram) fondo(externo(u, regla.nombre, texto).then(res => {
      if (res.length) return run("UPDATE avisos SET externos=COALESCE(externos,'')||? WHERE id=?", `${u.nombre}: ${res.join(', ')}. `, aid);
    }));
  }
  return true;
}
const hist = (caso, texto, usuario, auto = 0) => run('INSERT INTO historial(caso,fecha,texto,auto,usuario) VALUES(?,?,?,?,?)', caso, ahoraISO(), texto, auto, usuario ?? null);
const eqName = async id => { const e = await one('SELECT nombre FROM equipos WHERE id=?', id); return e ? e.nombre : id; };

// ---------- motor de automatización (tarea programada cada minuto) ----------
async function revisarCasos() {
  const now = new Date();
  const abiertos = await all("SELECT * FROM casos WHERE estado NOT IN ('Cerrado','Anulado')"); if (!abiertos.length) return;
  const nombres = Object.fromEntries((await all('SELECT id,nombre FROM equipos')).map(e => [e.id, e.nombre]));
  const N = id => nombres[id] || id;
  for (const k of abiertos) {
    if (esVeh(k)) continue; // los vehículos van al taller: sin tiempos acordados ni escalamientos de TI
    const av = JSON.parse(k.av || '{}'); const antes = JSON.stringify(av);
    const lim = SLA[k.prioridad], h = horas(k.fecha, now);
    let estado = k.estado, cierre = k.cierre_auto;
    if (['Nuevo', 'Orden emitida'].includes(k.estado) && h >= lim / 2 && !av.mitad) {
      av.mitad = true;
      if (h < lim) {
        const aProv = k.estado !== 'Nuevo';
        const t = aProv ? `${k.id} (${N(k.equipo)}) sigue sin atención; quedan ${Math.round(lim - h)} h del tiempo acordado.`
          : `${k.id} (${N(k.equipo)}) sigue sin orden de compra; quedan ${Math.round(lim - h)} h del tiempo acordado.`;
        if (await aviso('R3', { roles: [aProv ? 'proveedor' : 'asistente'] }, t, k.id)) await hist(k.id, `Automático: recordatorio de plazo a ${aProv ? 'PC Solution' : 'Asistente administrativo'}`, null, 1);
      }
    }
    if (!k.resuelto && h > lim && !av.vencido) {
      av.vencido = true;
      if (await aviso('R4', { roles: ['gerente'] }, `${k.id} (${N(k.equipo)}, prioridad ${k.prioridad.toLowerCase()}) superó las ${lim} h acordadas. Estado: ${k.estado}.`, k.id))
        await hist(k.id, 'Automático: escalado a gerencia por tiempo vencido', null, 1);
    }
    if (k.estado === 'Resuelto' && k.resuelto) {
      const hr = horas(k.resuelto, now);
      if (hr >= 48 && !av.c48) {
        av.c48 = true;
        if (await aviso('R5', { usuarios: [k.quien_id], roles: k.quien_id ? [] : ['asistente'] }, `Recordatorio: confirma si ${N(k.equipo)} ya funciona (${k.id}).`, k.id))
          await hist(k.id, 'Automático: recordatorio de confirmación al usuario', null, 1);
      }
      const r5 = await one("SELECT activa FROM reglas WHERE id='R5'");
      if (hr >= 72 && !av.c72 && r5 && r5.activa) {
        av.c72 = true; estado = 'Cerrado'; cierre = 1;
        await aviso('R5', { roles: ['asistente'] }, `${k.id} se cerró automáticamente: el usuario no confirmó en 72 h.`, k.id);
        await hist(k.id, 'Automático: cerrado sin confirmación del usuario (72 h)', null, 1);
        await bit(null, 'Cierre automático sin confirmación', 'caso', k.id, '72 h sin respuesta del usuario');
      }
    }
    if (JSON.stringify(av) !== antes || estado !== k.estado)
      await run('UPDATE casos SET av=?, estado=?, cierre_auto=? WHERE id=?', JSON.stringify(av), estado, cierre, k.id);
  }
}
async function reporteMensual(d) { // d: fecha "de pared" de Honduras
  const m = d.getUTCMonth(); const pm = new Date(Date.UTC(d.getUTCFullYear(), m - 1, 1));
  const key = pm.getUTCFullYear() + '-' + p2(pm.getUTCMonth() + 1);
  const casos = await all("SELECT * FROM casos WHERE estado<>'Anulado' AND COALESCE(ambito,'ti')<>'veh'");
  const rep = casos.filter(k => toKey(k.fecha) === key);
  const res = casos.filter(k => k.resuelto && toKey(k.resuelto) === key);
  const prom = res.length ? res.reduce((s, k) => s + horas(k.fecha, k.resuelto), 0) / res.length : 0;
  const ok = res.filter(k => horas(k.fecha, k.resuelto) <= SLA[k.prioridad]).length;
  const gasto = rep.reduce((s, k) => s + (k.monto || 0), 0);
  const hz = await one('SELECT COUNT(*) n, SUM(cumple) c FROM hallazgos');
  await aviso('R7', { roles: ['gerente', 'auditor'] }, `Reporte de ${MES[pm.getUTCMonth()]}: ${rep.length} fallas reportadas, ${res.length} resueltas, tiempo promedio ${res.length ? dur(prom) : '—'}, ${res.length ? Math.round(ok / res.length * 100) : 0} % dentro del tiempo acordado, gasto ${L(gasto)}. Hallazgos de auditoría cumplidos: ${hz.c || 0} de ${hz.n}.`);
  const trimestral = m % 3 === 0;
  await aviso('R8', { roles: ['asistente'] }, trimestral ? 'Haz la segunda copia del mes en el disco externo y la prueba trimestral de restauración. Anota el resultado.' : 'Haz la segunda copia del mes (informes y rutas) en el disco externo.');
  if (trimestral) await aviso('R9', { roles: ['asistente'] }, 'Toca cambiar la clave de la red Wi-Fi de invitados.');
  if (m % 6 === 0) await aviso('R10', { roles: ['gerente'] }, 'Programa la charla semestral de seguridad y el simulacro de correo falso.');
}
async function revisarCalendario() {
  const ult = await kvGet('ultimoCal'); const ahora = ahoraISO();
  if (!ult) { await kvSet('ultimoCal', ahora); return; }
  await kvSet('ultimoCal', ahora); // primero se marca, para no repetir el reporte si dos tareas coinciden
  const u = local(ult), n = local(ahora);
  const d = new Date(Date.UTC(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), 7)); if (d <= u) d.setUTCDate(d.getUTCDate() + 1);
  while (d <= n) { if (d.getUTCDate() === 1) await reporteMensual(new Date(d)); d.setUTCDate(d.getUTCDate() + 1); }
}
async function revisarHallazgos() {
  for (const h of await all('SELECT * FROM hallazgos WHERE cumple=0 AND avisado=0 AND limite IS NOT NULL AND limite<?', hoyLocal())) {
    await run('UPDATE hallazgos SET avisado=1 WHERE id=?', h.id);
    await aviso('R11', { roles: ['gerente', 'auditor'] }, `El hallazgo ${h.codigo} «${h.hallazgo}» venció el ${h.limite.split('-').reverse().join('/')} y sigue pendiente. Responsable: ${h.responsable || 'sin asignar'}.`);
  }
}
async function limpieza() {
  await run('DELETE FROM sesiones WHERE expira<?', ahoraISO());
  await run("DELETE FROM kv WHERE k LIKE 'lim:%' AND json_extract(v,'$.t')<?", Date.now() - 2 * 36e5);
}
async function motor(minuto) {
  try { await revisarCasos(); await revisarCalendario(); await revisarHallazgos(); if (minuto === 0) await limpieza(); }
  catch (e) { console.error('Error en el motor de automatización:', e); }
}

// ---------- límites de intentos (guardados en la base, porque cada petición puede ir a un servidor distinto) ----------
async function limLeer(k) { const v = await kvGet('lim:' + k); try { return v ? JSON.parse(v) : null; } catch { return null; } }
const limGuardar = (k, o) => kvSet('lim:' + k, JSON.stringify({ ...o, t: Date.now() }));
const limBorrar = k => run('DELETE FROM kv WHERE k=?', 'lim:' + k);

// ---------- consultas ----------
function puedeVerCaso(u, k) {
  if (ADMIN.includes(u.rol)) return true;
  if (u.rol === 'proveedor') return !!k.orden;
  return k.quien_id === u.id;
}
const agrupar = (filas, clave) => { const m = new Map(); for (const f of filas) { const k = f[clave]; if (!m.has(k)) m.set(k, []); m.get(k).push(f); } return m; };
async function casosPara(u) {
  const [c, h, ev] = await DB.batch([
    DB.prepare('SELECT * FROM casos ORDER BY fecha DESC'),
    DB.prepare('SELECT caso,fecha,texto,auto,usuario FROM historial ORDER BY fecha,id'),
    DB.prepare('SELECT id,caso_id,nombre,tipo,tam,subido_por,fecha,sha256 FROM evidencias WHERE caso_id IS NOT NULL ORDER BY id')
  ]);
  const H = agrupar(h.results, 'caso'), EV = agrupar(ev.results, 'caso_id');
  return c.results.filter(k => puedeVerCaso(u, k)).map(k => ({
    ...k, av: JSON.parse(k.av || '{}'), anulado: k.anulado ? JSON.parse(k.anulado) : null,
    hist: (H.get(k.id) || []).map(({ caso, ...x }) => x), evid: (EV.get(k.id) || []).map(({ caso_id, ...x }) => x)
  }));
}
async function listaHallazgos() {
  const [h, ev] = await DB.batch([
    DB.prepare('SELECT * FROM hallazgos ORDER BY codigo'),
    DB.prepare('SELECT id,hallazgo_id,nombre,tipo,tam,subido_por,fecha,sha256 FROM evidencias WHERE hallazgo_id IS NOT NULL ORDER BY id')
  ]);
  const EV = agrupar(ev.results, 'hallazgo_id');
  return h.results.map(x => ({ ...x, evid: (EV.get(x.id) || []).map(({ hallazgo_id, ...e }) => e) }));
}
const yoDe = u => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, area: u.area || '', cambiar_clave: !!u.cambiar_clave, ntfy: u.ntfy || '', telegram: u.telegram || '' });
const SQL_VERSION = "SELECT COALESCE((SELECT MAX(id) FROM bitacora),0)||'.'||COALESCE((SELECT MAX(id) FROM historial),0) v";
const version = async () => (await one(SQL_VERSION)).v;

// ---------- rutas de la API ----------
const rutas = [];
function R(m, p, acc, fn) { rutas.push({ m, re: new RegExp('^' + p.replace(/:(\w+)/g, '([^/]+)') + '$'), acc, fn }); }

R('POST', '/api/login', 'publico', async ({ body, ip, cab }) => {
  const usuario = normUsuario(body.usuario); const clave = String(body.clave || '');
  const key = 'login|' + ip + '|' + usuario; const it = (await limLeer(key)) || { n: 0, hasta: 0 };
  if (it.hasta > Date.now()) throw E(429, 'Demasiados intentos fallidos. Espera 5 minutos.');
  const u = await one('SELECT * FROM usuarios WHERE usuario=?', usuario);
  const valida = u ? await verClave(clave, u.hash) : false;
  if (u && u.solicitud && valida) throw E(400, 'Tu cuenta está pendiente de aprobación. Avisa al gerente general.');
  if (!u || !u.activo || !valida) {
    it.n++; if (it.n >= 5) { it.hasta = Date.now() + 5 * 60e3; it.n = 0; } await limGuardar(key, it);
    await bit({ nombre: 'Intento de acceso', usuario: usuario || '—', rol: '—' }, 'Inicio de sesión fallido', 'usuario', usuario, '', ip);
    throw E(400, 'Usuario o contraseña incorrectos');
  }
  await limBorrar(key);
  const t = crypto.randomBytes(32).toString('hex');
  // Sesión de 12 h como máximo; la cookie no tiene fecha, así que se borra al cerrar el navegador o la app
  await run('INSERT INTO sesiones VALUES(?,?,?)', sha(t), u.id, new Date(Date.now() + 12 * 36e5).toISOString());
  cab.append('Set-Cookie', `sid=${t}; HttpOnly; SameSite=Lax; Path=/; Secure`);
  await bit(u, 'Inicio de sesión', 'usuario', u.usuario, '', ip);
  return { ok: true };
});
R('GET', '/api/areas', 'publico', () => AREAS);
R('POST', '/api/registro', 'publico', async ({ body, ip }) => {
  const key = 'reg|' + ip; const prev = (await limLeer(key)) || { lista: [] };
  const recientes = (prev.lista || []).filter(t => t > Date.now() - 36e5);
  if (recientes.length >= 5) throw E(429, 'Demasiadas solicitudes desde este equipo. Intenta en una hora.');
  const nombre = txt(body.nombre, 80), usuario = normUsuario(body.usuario), clave = String(body.clave || ''), area = AREAS.includes(body.area) ? body.area : null;
  if (!nombre) throw E(400, 'Escribe tu nombre completo');
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw E(400, 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto o guion, sin espacios (ej.: dariel.mencia)');
  if (!area) throw E(400, 'Elige tu área de trabajo');
  if (clave.length < 8) throw E(400, 'La contraseña debe tener al menos 8 caracteres');
  if (await one('SELECT 1 FROM usuarios WHERE usuario=?', usuario)) throw E(409, 'Ese nombre de usuario ya existe; elige otro');
  await run('INSERT INTO usuarios(usuario,nombre,rol,hash,activo,cambiar_clave,area,solicitud,creado) VALUES(?,?,?,?,0,0,?,1,?)',
    usuario, nombre, 'personal', await hashClave(clave), area, ahoraISO());
  recientes.push(Date.now()); await limGuardar(key, { lista: recientes });
  await bit({ nombre, usuario, rol: '—' }, 'Solicitó una cuenta', 'usuario', usuario, { area }, ip);
  await aviso('R12', { roles: ADM_USR }, `${nombre} (${area}) solicitó una cuenta con el usuario «${usuario}». Apruébala en la pestaña Usuarios.`);
  return { msg: 'Solicitud enviada. Podrás entrar cuando el gerente apruebe tu cuenta.' };
});
R('POST', '/api/usuarios/:id/solicitud', ADM_USR, async ({ u, body, params, ip }) => {
  const x = await one('SELECT * FROM usuarios WHERE id=? AND solicitud=1', Number(params[0]));
  if (!x) throw E(404, 'Solicitud no encontrada o ya atendida');
  if (!body.aprobar) {
    await run('UPDATE usuarios SET solicitud=0, activo=0 WHERE id=?', x.id);
    await bit(u, 'Rechazó solicitud de cuenta', 'usuario', x.usuario, { nombre: x.nombre, area: x.area }, ip);
    return { msg: `Solicitud de ${x.nombre} rechazada` };
  }
  const rol = ROLES[body.rol] ? body.rol : 'personal', area = AREAS.includes(body.area) ? body.area : x.area;
  if (u.rol === 'asistente' && ['gerente', 'auditor'].includes(rol)) throw E(403, 'Solo el gerente o el auditor pueden asignar ese rol');
  await run('UPDATE usuarios SET solicitud=0, activo=1, rol=?, area=? WHERE id=?', rol, area, x.id);
  await bit(u, 'Aprobó solicitud de cuenta', 'usuario', x.usuario, { nombre: x.nombre, rol, area }, ip);
  return { msg: `Cuenta de ${x.nombre} aprobada como ${ROLES[rol]}` };
});
R('POST', '/api/logout', 'auth', async ({ u, body, sid, cab, ip }) => {
  if (sid) await run('DELETE FROM sesiones WHERE token=?', sha(sid));
  if (body && body.endpoint) await run('DELETE FROM push_subs WHERE usuario_id=? AND endpoint=?', u.id, txt(body.endpoint, 1000));
  cab.append('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Secure');
  await bit(u, 'Cierre de sesión', 'usuario', u.usuario, '', ip);
});
R('GET', '/api/yo', 'auth', ({ u }) => yoDe(u));
R('POST', '/api/yo/clave', 'auth', async ({ u, body, ip }) => {
  const nueva = String(body.nueva || '');
  if (!await verClave(String(body.actual || ''), u.hash)) throw E(400, 'La contraseña actual no es correcta');
  if (nueva.length < 8) throw E(400, 'La nueva contraseña debe tener al menos 8 caracteres');
  if (nueva === String(body.actual)) throw E(400, 'La nueva contraseña debe ser distinta de la actual');
  await run('UPDATE usuarios SET hash=?, cambiar_clave=0 WHERE id=?', await hashClave(nueva), u.id);
  await bit(u, 'Cambió su contraseña', 'usuario', u.usuario, '', ip);
});
R('POST', '/api/yo/avisos', 'auth', async ({ u, body, ip }) => {
  const ntfy = txt(body.ntfy, 64), tg = txt(body.telegram, 32);
  if (ntfy && !/^[A-Za-z0-9_-]{8,64}$/.test(ntfy)) throw E(400, 'El canal de ntfy debe tener de 8 a 64 letras, números, guiones o guiones bajos');
  if (tg && !/^-?\d{3,20}$/.test(tg)) throw E(400, 'El chat ID de Telegram debe ser un número');
  await run('UPDATE usuarios SET ntfy=?, telegram=? WHERE id=?', ntfy || null, tg || null, u.id);
  await bit(u, 'Configuró avisos al celular', 'usuario', u.usuario, { ntfy: !!ntfy, telegram: !!tg }, ip);
});
R('POST', '/api/yo/prueba', 'auth', async ({ u }) => {
  const x = await one('SELECT * FROM usuarios WHERE id=?', u.id);
  const msg = 'Aviso de prueba. Si lo ves en tu celular, las alertas funcionan.';
  const p = await enviarPush(x.id, 'Prueba', msg);
  const r = await externo(x, 'Prueba', msg);
  if (p.total) r.unshift(`App: ${p.ok} de ${p.total} dispositivo(s)`);
  if (!r.length) throw E(400, 'Activa las notificaciones de la app, o guarda un canal de ntfy o Telegram');
  return { resultado: r };
});
R('GET', '/api/push/clave', 'auth', async () => ({ clave: (await vapid()).pub }));
R('POST', '/api/push/suscribir', 'auth', async ({ u, body, req, ip }) => {
  const ep = txt(body.endpoint, 1000), k = body.keys || {};
  if (!/^https:\/\//.test(ep) || !k.p256dh || !k.auth) throw E(400, 'Suscripción no válida');
  const disp = txt(req.headers.get('user-agent'), 200);
  await run('INSERT INTO push_subs(usuario_id,endpoint,p256dh,auth,dispositivo,creado) VALUES(?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET usuario_id=excluded.usuario_id, p256dh=excluded.p256dh, auth=excluded.auth',
    u.id, ep, txt(k.p256dh, 200), txt(k.auth, 100), disp, ahoraISO());
  await bit(u, 'Activó notificaciones de la app', 'usuario', u.usuario, { dispositivo: disp.slice(0, 80) }, ip);
  return { msg: 'Notificaciones activadas en este dispositivo' };
});
R('POST', '/api/push/quitar', 'auth', async ({ u, body }) => {
  await run('DELETE FROM push_subs WHERE usuario_id=? AND endpoint=?', u.id, txt(body.endpoint, 1000));
});

R('GET', '/api/datos', 'auth', async ({ u }) => {
  const adm = ADMIN.includes(u.rol);
  const [v, eq, rg] = await DB.batch([DB.prepare(SQL_VERSION), DB.prepare('SELECT * FROM equipos ORDER BY id'), DB.prepare('SELECT * FROM reglas ORDER BY orden')]);
  const d = {
    yo: yoDe(u), sla: SLA, roles: ROLES, telegram: !!cfg.telegram_token, url: String(cfg.url_publica || '').replace(/\/+$/, ''), ahora: ahoraISO(), version: v.results[0].v,
    equipos: eq.results.map(e => ({ ...e, sw: JSON.parse(e.sw || '[]'), ficha: VE_FICHA.includes(u.rol) ? JSON.parse(e.ficha || '{}') : {} })),
    casos: await casosPara(u),
    reglas: rg.results
  };
  if (adm) {
    const [av, us, ej] = await DB.batch([
      DB.prepare('SELECT * FROM avisos ORDER BY id DESC LIMIT 1000'),
      DB.prepare("SELECT id,usuario,nombre,rol,area,activo,solicitud,cambiar_clave,creado,(COALESCE(ntfy,'')<>'' OR COALESCE(telegram,'')<>'' OR EXISTS(SELECT 1 FROM push_subs p WHERE p.usuario_id=usuarios.id)) AS celular FROM usuarios ORDER BY rol,nombre"),
      DB.prepare('SELECT COUNT(*) n FROM casos WHERE ejemplo=1')
    ]);
    d.avisos = av.results; d.hallazgos = await listaHallazgos(); d.usuarios = VE_USR.includes(u.rol) ? us.results : []; d.areas = AREAS; d.ejemplos = ej.results[0].n;
    d.aud = await datosAud();
    // La empresa no ve los papeles de trabajo: solo su plan de acción y, cuando el auditor emite el dictamen, el informe final
    if (!AUD_EDIT.includes(u.rol) && d.aud.dictamen.estado !== 'Emitido') d.aud = { items: d.aud.items.filter(x => x.tipo === 'accion'), plan: {}, conclusion: {}, dictamen: {} };
    if (!AUD_EDIT.includes(u.rol)) d.hallazgos = d.hallazgos.map(h => ({ ...h, evid: [] }));
  } else if (u.rol === 'proveedor') {
    d.avisos = await all('SELECT a.* FROM avisos a JOIN notif n ON n.aviso_id=a.id WHERE n.usuario_id=? ORDER BY a.id DESC LIMIT 300', u.id);
  }
  return d;
});
R('GET', '/api/notif', 'auth', async ({ u }) => {
  const [v, n, l] = await DB.batch([
    DB.prepare(SQL_VERSION),
    st('SELECT COUNT(*) n FROM notif WHERE usuario_id=? AND leida=0', [u.id]),
    st('SELECT n.id,n.leida,a.fecha,a.regla,a.texto,a.caso FROM notif n JOIN avisos a ON a.id=n.aviso_id WHERE n.usuario_id=? ORDER BY n.id DESC LIMIT 50', [u.id])
  ]);
  return { version: v.results[0].v, noLeidas: n.results[0].n, lista: l.results };
});
R('POST', '/api/notif/leer', 'auth', async ({ u }) => { await run('UPDATE notif SET leida=1 WHERE usuario_id=?', u.id); });

// --- casos ---
R('POST', '/api/casos', ['asistente', 'gerente', 'personal'], async ({ u, body, ip }) => {
  const e = await one('SELECT * FROM equipos WHERE id=? AND activo=1', txt(body.equipo, 20));
  if (!e) throw E(400, 'Selecciona un equipo válido');
  const veh = e.tipo === 'Vehículo';
  if (!veh && !CAT.cat(e.tipo).it) throw E(400, `${e.id} es un ${e.tipo.toLowerCase()}: sus fallas no se reportan al soporte de informática`);
  if (!(veh ? CATS_VEH : CATS).includes(body.cat)) throw E(400, 'Tipo de falla no válido');
  const descr = txt(body.descr, 500); if (!descr) throw E(400, 'Describe la falla');
  const km = veh && body.km !== '' && body.km != null ? Math.round(Number(body.km)) : null;
  if (km != null && !(km >= 0 && km < 5e6)) throw E(400, 'El kilometraje no es válido');
  const p = veh ? 'Media' : prioridadAuto(e, body.cat), pre = veh ? 'V-' : 'F-'; let id;
  for (let i = 0; ; i++) {
    const max = (await all('SELECT id FROM casos WHERE id LIKE ?', pre + '%')).reduce((m, r) => Math.max(m, Number(r.id.slice(2)) || 0), 0);
    id = pre + String(max + 1).padStart(3, '0');
    try { await run('INSERT INTO casos(id,equipo,descr,cat,quien,quien_id,fecha,estado,prioridad,ambito,km) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id, e.id, descr, body.cat, u.nombre, u.id, ahoraISO(), 'Nuevo', p, veh ? 'veh' : 'ti', km); break; }
    catch (x) { if (i >= 4 || !/UNIQUE|PRIMARY/i.test(String(x.message))) throw x; }
  }
  await hist(id, 'Falla reportada', u.nombre);
  if (veh) {
    const placa = (JSON.parse(e.ficha || '{}').placa || '').trim();
    await bit(u, 'Reportó falla de vehículo', 'caso', id, { equipo: e.id, descr, km }, ip);
    if (await aviso('R1', { roles: ['asistente'] }, `Falla de vehículo ${id}: ${descr} (${e.nombre}${placa ? ', placa ' + placa : ''}). Reportó: ${u.nombre}. Genera el informe para el taller.`, id))
      await hist(id, 'Automático: aviso de falla de vehículo al asistente administrativo', null, 1);
    return { id, msg: `Reporte ${id} registrado. El asistente ya recibió el aviso para enviarlo al taller.` };
  }
  await bit(u, 'Reportó falla', 'caso', id, { equipo: e.id, descr, prioridad: p }, ip);
  if (await aviso('R1', { roles: ['asistente'] }, `Nueva falla ${id}: ${descr} (${e.nombre}). Prioridad ${p.toLowerCase()}, atender en ${SLA[p]} h. Reportó: ${u.nombre}.`, id))
    await hist(id, 'Automático: aviso de nueva falla al asistente administrativo', null, 1);
  return { id, msg: `Reporte ${id} registrado. El asistente ya recibió el aviso.` };
});
R('POST', '/api/casos/:id/accion', 'auth', async ({ u, body, params, ip }) => {
  const k = await one('SELECT * FROM casos WHERE id=?', params[0]);
  if (!k || !puedeVerCaso(u, k)) throw E(404, 'Caso no encontrado');
  const av = JSON.parse(k.av || '{}'); const eqN = await eqName(k.equipo);
  // la condición de estado en el UPDATE evita que dos personas cambien el mismo caso a la vez
  const set = async c => { const ks = Object.keys(c); const r = await run(`UPDATE casos SET ${ks.map(x => x + '=?').join(',')} WHERE id=? AND estado=?`, ...ks.map(x => c[x]), k.id, k.estado);
    if (!r.meta.changes) throw E(409, 'Otra persona cambió este caso hace un momento; recarga la página'); };
  const estadoDebe = (...e) => { if (!e.includes(k.estado)) throw E(409, `El caso está en estado «${k.estado}»; recarga la página`); };
  // los casos de vehículos no pasan por PC Solution: solo se envían al taller, se cierran con la reparación o se anulan
  if (esVeh(k) !== ['taller', 'reparado'].includes(body.tipo) && body.tipo !== 'anular') throw E(400, esVeh(k) ? 'Los casos de vehículos se envían al taller, no a PC Solution' : 'Acción no válida');
  switch (body.tipo) {
    case 'taller': {
      need(u, ['asistente', 'gerente']); estadoDebe('Nuevo');
      const t = txt(body.taller, 80); if (!t) throw E(400, 'Escribe el nombre del taller');
      await set({ taller: t, estado: 'En atención' });
      await hist(k.id, `Enviado al taller ${t} con el informe del vehículo`, u.nombre);
      await bit(u, 'Envió vehículo al taller', 'caso', k.id, { taller: t }, ip);
      return { msg: `${k.id} marcado como enviado a ${t}` };
    }
    case 'reparado': {
      need(u, ['asistente', 'gerente']); estadoDebe('En atención');
      const s = txt(body.solucion, 1000); if (!s) throw E(400, 'Describe la reparación que hizo el taller');
      const monto = Math.max(0, Math.round(Number(body.monto) || 0));
      await set({ solucion: s, monto, resuelto: ahoraISO(), confirmado: 1, estado: 'Cerrado' });
      await hist(k.id, `Reparación registrada (${L(monto)}): ${s}`, u.nombre);
      await bit(u, 'Registró reparación del taller', 'caso', k.id, { solucion: s, monto, taller: k.taller }, ip);
      return { msg: `${k.id} cerrado con la reparación del taller` };
    }
    case 'emitir': {
      need(u, ['asistente']); estadoDebe('Nuevo');
      const pr = ['Alta', 'Media', 'Baja'].includes(body.prioridad) ? body.prioridad : k.prioridad;
      const monto = Math.max(0, Math.round(Number(body.monto) || 0));
      const oc = 'OC-' + String(await sig('ordenSig', 413)).padStart(4, '0');
      await set({ prioridad: pr, orden: oc, monto, estado: 'Orden emitida' });
      await hist(k.id, `Orden de compra ${oc} emitida (${L(monto)})`, u.nombre);
      await bit(u, 'Emitió orden de compra', 'caso', k.id, { orden: oc, monto, prioridad: pr }, ip);
      if (await aviso('R2', { roles: ['proveedor'] }, `Nueva orden ${oc} para ${k.id}: ${k.descr} (${eqN}). Prioridad ${pr.toLowerCase()}: atender en ${SLA[pr]} h.`, k.id))
        await hist(k.id, 'Automático: orden enviada a PC Solution', null, 1);
      return { msg: `Orden ${oc} emitida y enviada a PC Solution` };
    }
    case 'iniciar': {
      need(u, ['proveedor']); estadoDebe('Orden emitida');
      const t = body.atencion === 'AnyDesk' ? 'AnyDesk' : 'Visita'; const a = txt(body.autoriza, 80);
      if (t === 'AnyDesk' && !a) throw E(400, 'Escribe quién autorizó la sesión remota');
      await set({ atencion: t, autoriza: t === 'AnyDesk' ? a : null, estado: 'En atención' });
      await hist(k.id, t === 'AnyDesk' ? `Sesión AnyDesk autorizada por ${a}` : 'PC Solution inició atención (visita)', u.nombre);
      await bit(u, 'Inició atención', 'caso', k.id, { atencion: t, autoriza: a || null }, ip);
      if (t === 'AnyDesk' && await aviso('R6', { roles: ['gerente'] }, `PC Solution abrió una sesión AnyDesk para ${k.id} (${eqN}). Autorizó: ${a}.`, k.id))
        await hist(k.id, 'Automático: aviso de acceso remoto al gerente', null, 1);
      return { msg: 'Atención registrada' };
    }
    case 'resolver': {
      need(u, ['proveedor']); estadoDebe('En atención');
      const s = txt(body.solucion, 1000); if (!s) throw E(400, 'Describe la solución aplicada');
      av.c48 = false; av.c72 = false;
      await set({ solucion: s, resuelto: ahoraISO(), estado: 'Resuelto', av: JSON.stringify(av) });
      await hist(k.id, 'Marcado como resuelto por PC Solution', u.nombre);
      await bit(u, 'Marcó caso como resuelto', 'caso', k.id, { solucion: s }, ip);
      if (await aviso('R5', { usuarios: [k.quien_id], roles: k.quien_id ? [] : ['asistente'] }, `PC Solution marcó como resuelto ${k.id} (${eqN}). Entra al programa y confirma si ya funciona.`, k.id))
        await hist(k.id, `Automático: se pidió confirmación a ${k.quien}`, null, 1);
      return { msg: 'Caso resuelto; se pidió confirmación al usuario' };
    }
    case 'confirmar': case 'rechazar': {
      if (!(u.id === k.quien_id || u.rol === 'asistente')) throw E(403, 'Solo quien reportó o el asistente pueden confirmar');
      estadoDebe('Resuelto');
      if (body.tipo === 'confirmar') {
        await set({ confirmado: 1, estado: 'Cerrado' }); await hist(k.id, 'Usuario confirmó la solución', u.nombre);
        await bit(u, 'Confirmó la solución', 'caso', k.id, '', ip); return { msg: 'Caso cerrado' };
      }
      av.c48 = false; av.c72 = false;
      await set({ resuelto: null, solucion: null, estado: 'En atención', av: JSON.stringify(av) });
      await hist(k.id, 'Usuario indicó que sigue fallando; el caso vuelve a PC Solution', u.nombre);
      await bit(u, 'Rechazó la solución (sigue fallando)', 'caso', k.id, '', ip);
      await aviso('R5', { roles: ['proveedor'] }, `${k.id} (${eqN}) sigue fallando según ${u.nombre}. El caso volvió a «En atención».`, k.id);
      return { msg: 'Caso reabierto y devuelto a PC Solution' };
    }
    case 'anular': {
      need(u, ['asistente', 'gerente']); estadoDebe('Nuevo', 'Orden emitida', 'En atención', 'Resuelto');
      const motivos = ['Reporte duplicado', 'Reportado por error', 'No es una falla de TI', 'No es una falla del vehículo', 'Caso de prueba'];
      if (!motivos.includes(body.motivo)) throw E(400, 'Elige un motivo');
      await set({ estado: 'Anulado', anulado: JSON.stringify({ motivo: body.motivo, quien: u.nombre }) });
      await hist(k.id, `Caso anulado por ${u.nombre}. Motivo: ${body.motivo}`, u.nombre);
      await bit(u, 'Anuló caso', 'caso', k.id, { motivo: body.motivo, estado_anterior: k.estado }, ip);
      return { msg: `${k.id} anulado` };
    }
    default: throw E(400, 'Acción no válida');
  }
});

// --- evidencias (archivos en KV; en la base solo los datos y la huella SHA-256) ---
R('POST', '/api/evidencias', 'auth', async ({ u, body, ip }) => {
  let hid = null, cid = null, ref;
  if (body.hallazgo_id) {
    need(u, AUD_EDIT); const h = await one('SELECT * FROM hallazgos WHERE id=?', Number(body.hallazgo_id));
    if (!h) throw E(404, 'Hallazgo no encontrado'); hid = h.id; ref = h.codigo;
  } else if (body.caso_id) {
    if (u.rol === 'auditor') throw E(403, 'El auditor consulta los casos, pero no los modifica');
    const k = await one('SELECT * FROM casos WHERE id=?', txt(body.caso_id, 20));
    if (!k || !puedeVerCaso(u, k)) throw E(404, 'Caso no encontrado'); cid = k.id; ref = k.id;
  } else throw E(400, 'Falta indicar el hallazgo o el caso');
  const buf = Buffer.from(String(body.datos || ''), 'base64');
  if (!buf.length) throw E(400, 'El archivo está vacío');
  if (buf.length > 10 * 1024 * 1024) throw E(413, 'Máximo 10 MB por archivo');
  const nombre = txt(body.nombre, 150).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_') || 'archivo';
  const m = /\.[a-z0-9]{1,10}$/i.exec(nombre); const ext = m ? m[0].toLowerCase() : '';
  const tipo = /^[\w.+-]+\/[\w.+-]+$/.test(body.tipo || '') ? body.tipo : 'application/octet-stream';
  const archivo = crypto.randomUUID() + ext; const h = hex(await S.digest('SHA-256', buf));
  await EVID.put(archivo, buf, { metadata: { sha256: h, tipo } });
  await run('INSERT INTO evidencias(hallazgo_id,caso_id,nombre,archivo,tipo,tam,sha256,subido_por,fecha) VALUES(?,?,?,?,?,?,?,?,?)',
    hid, cid, nombre, archivo, tipo, buf.length, h, u.nombre, ahoraISO());
  await bit(u, 'Adjuntó evidencia', hid ? 'hallazgo' : 'caso', ref, { archivo: nombre, bytes: buf.length, sha256: h }, ip);
  if (cid) await hist(cid, `Evidencia adjunta: ${nombre}`, u.nombre);
  return { msg: 'Evidencia adjuntada' };
});
R('GET', '/api/evidencias/:id', 'auth', async ({ u, params }) => {
  const ev = await one('SELECT * FROM evidencias WHERE id=?', Number(params[0]));
  if (!ev) throw E(404, 'Evidencia no encontrada');
  if (ev.hallazgo_id) need(u, AUD_EDIT);
  else { const k = await one('SELECT * FROM casos WHERE id=?', ev.caso_id); if (!k || !puedeVerCaso(u, k)) throw E(404, 'Evidencia no encontrada'); }
  const datos = await EVID.get(ev.archivo, 'stream'); if (!datos) throw E(404, 'El archivo ya no existe en el servidor');
  const inline = /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(ev.tipo);
  return new Response(datos, {
    headers: {
      'Content-Type': inline ? ev.tipo : 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(ev.nombre)}`,
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox", 'Cache-Control': 'private, no-store'
    }
  });
});

// --- hallazgos de auditoría ---
const camposH = b => ({
  hallazgo: txt(b.hallazgo, 500), gob: txt(b.gob, 100), riesgo: ['Alto', 'Medio', 'Bajo'].includes(b.riesgo) ? b.riesgo : 'Medio',
  sol: txt(b.sol, 1000), responsable: txt(b.responsable, 100) || null, limite: /^\d{4}-\d{2}-\d{2}$/.test(b.limite || '') ? b.limite : null,
  condicion: txt(b.condicion, 1500) || null, criterio: txt(b.criterio, 1000) || null, causa: txt(b.causa, 1000) || null, efecto: txt(b.efecto, 1000) || null
});
const COLS_H = ['hallazgo', 'gob', 'riesgo', 'sol', 'responsable', 'limite', 'condicion', 'criterio', 'causa', 'efecto'];
async function siguienteCodigoH() {
  return 'H-' + String((await all("SELECT codigo FROM hallazgos WHERE codigo LIKE 'H-%'")).reduce((m, r) => Math.max(m, Number(r.codigo.slice(2)) || 0), 0) + 1).padStart(2, '0');
}
R('POST', '/api/hallazgos', AUD_EDIT, async ({ u, body, ip }) => {
  const c = camposH(body); if (!c.hallazgo || !c.gob || !c.sol) throw E(400, 'Completa el hallazgo, la gobernanza y la solución');
  let codigo;
  for (let i = 0; ; i++) {
    codigo = await siguienteCodigoH();
    try { await run(`INSERT INTO hallazgos(codigo,${COLS_H.join(',')},creado,creado_por) VALUES(?,${COLS_H.map(() => '?').join(',')},?,?)`, codigo, ...COLS_H.map(k => c[k]), ahoraISO(), u.nombre); break; }
    catch (x) { if (i >= 4 || !/UNIQUE/i.test(String(x.message))) throw x; }
  }
  await bit(u, 'Registró hallazgo', 'hallazgo', codigo, c, ip);
  return { msg: `Hallazgo ${codigo} registrado` };
});
R('PUT', '/api/hallazgos/:id', AUD_EDIT, async ({ u, body, params, ip }) => {
  const h = await one('SELECT * FROM hallazgos WHERE id=?', Number(params[0])); if (!h) throw E(404, 'Hallazgo no encontrado');
  const c = camposH(body); if (!c.hallazgo || !c.gob || !c.sol) throw E(400, 'Completa el hallazgo, la gobernanza y la solución');
  const cambios = {}; for (const k of Object.keys(c)) if ((h[k] ?? null) !== (c[k] ?? null)) cambios[k] = { antes: h[k], despues: c[k] };
  if (!Object.keys(cambios).length) return { msg: 'Sin cambios' };
  await run(`UPDATE hallazgos SET ${COLS_H.map(k => k + '=?').join(',')},avisado=? WHERE id=?`, ...COLS_H.map(k => c[k]), cambios.limite ? 0 : h.avisado, h.id);
  await bit(u, 'Modificó hallazgo', 'hallazgo', h.codigo, cambios, ip);
  return { msg: 'Hallazgo actualizado' };
});
R('POST', '/api/hallazgos/:id/cumple', AUD_EDIT, async ({ u, body, params, ip }) => {
  const h = await one('SELECT * FROM hallazgos WHERE id=?', Number(params[0])); if (!h) throw E(404, 'Hallazgo no encontrado');
  const c = body.cumple ? 1 : 0;
  await run('UPDATE hallazgos SET cumple=?, fecha_cumple=? WHERE id=?', c, c ? ahoraISO() : null, h.id);
  await bit(u, c ? 'Marcó hallazgo como cumplido' : 'Marcó hallazgo como pendiente', 'hallazgo', h.codigo, { evidencias: (await one('SELECT COUNT(*) n FROM evidencias WHERE hallazgo_id=?', h.id)).n }, ip);
  return { msg: c ? `${h.codigo} marcado como cumplido` : `${h.codigo} marcado como pendiente` };
});

// --- programa de auditoría: controles, evaluación, riesgos, plan de acción y dictamen ---
// Edita el auditor; el asistente y el gerente ven el plan de acción y avanzan el estado de sus acciones.
// Nada se borra: un control pasa a «No existe», una prueba a «No aplica», un riesgo o una acción a «Descartado/a».
const DOC_KV = { plan: 'aud:plan', conclusion: 'aud:conclusion', dictamen: 'aud:dictamen' };
async function datosAud() {
  const items = (await all('SELECT * FROM aud_items ORDER BY tipo, codigo')).map(r => ({ ...JSON.parse(r.datos || '{}'), id: r.id, tipo: r.tipo, codigo: r.codigo, creado: r.creado, creado_por: r.creado_por, actualizado: r.actualizado, actualizado_por: r.actualizado_por }));
  const docs = {};
  for (const [k, key] of Object.entries(DOC_KV)) { try { docs[k] = JSON.parse((await kvGet(key)) || '{}'); } catch { docs[k] = {}; } }
  return { items, ...docs };
}
async function nuevoAud(tipo, datos, u) {
  const T = AUD.TIPOS[tipo];
  for (let i = 0; ; i++) {
    const n = (await all('SELECT codigo FROM aud_items WHERE tipo=?', tipo)).reduce((m, r) => Math.max(m, Number(r.codigo.slice(T.prefijo.length)) || 0), 0) + 1;
    const codigo = T.prefijo + String(n).padStart(2, '0');
    try { await run('INSERT INTO aud_items(tipo,codigo,datos,creado,creado_por) VALUES(?,?,?,?,?)', tipo, codigo, JSON.stringify(datos), ahoraISO(), u.nombre); return codigo; }
    catch (x) { if (i >= 4 || !/UNIQUE/i.test(String(x.message))) throw x; }
  }
}
function validarAud(tipo, d) {
  for (const c of AUD.TIPOS[tipo].campos) if (c.req && !d[c.k]) throw E(400, `Completa el campo «${c.l}»`);
  if (tipo === 'accion' && d.estado === 'Cerrada con evidencia' && !d.evidencia_ref) throw E(400, 'Para cerrar con evidencia, anota la referencia de la evidencia obtenida');
  if (tipo === 'riesgo' && !!d.prob !== !!d.impacto) throw E(400, 'Califica la probabilidad y el impacto juntos, o deja ambos vacíos');
}
R('POST', '/api/aud/doc/:clave', AUD_EDIT, async ({ u, body, params, ip }) => {
  const k = params[0]; if (!DOC_KV[k]) throw E(404, 'Documento no válido');
  let antes = {}; try { antes = JSON.parse((await kvGet(DOC_KV[k])) || '{}'); } catch { }
  const d = { ...AUD.limpiar(AUD.DOCS[k], body), actualizado: ahoraISO(), por: u.nombre };
  if (k === 'dictamen') {
    if (d.estado === 'Emitido' && (d.opinion === 'Sin emitir' || !d.fundamento)) throw E(400, 'Para emitir el dictamen elige el tipo de opinión y escribe su fundamento');
    d.emitido = d.estado === 'Emitido' ? (antes.estado === 'Emitido' && antes.emitido ? antes.emitido : ahoraISO()) : '';
  }
  const cambios = {}; for (const c of AUD.DOCS[k]) if ((antes[c.k] ?? '') !== (d[c.k] ?? '')) cambios[c.k] = { antes: antes[c.k] ?? '', despues: d[c.k] };
  if (!Object.keys(cambios).length) return { msg: 'Sin cambios' };
  await kvSet(DOC_KV[k], JSON.stringify(d));
  const accion = { plan: 'Actualizó la planificación de la auditoría', conclusion: 'Actualizó la conclusión de la evaluación', dictamen: d.estado === 'Emitido' && antes.estado !== 'Emitido' ? 'Emitió el dictamen final' : 'Actualizó el dictamen final' }[k];
  await bit(u, accion, 'auditoría', k, cambios, ip);
  return { msg: accion === 'Emitió el dictamen final' ? 'Dictamen emitido' : 'Guardado' };
});
R('POST', '/api/aud/generar/:tipo', AUD_EDIT, async ({ u, params, ip }) => {
  const t = params[0]; const hz = await all('SELECT * FROM hallazgos ORDER BY codigo');
  const hechos = (await all('SELECT tipo, datos FROM aud_items')).map(r => ({ tipo: r.tipo, ...JSON.parse(r.datos || '{}') }));
  const ya = (tipo, cod) => hechos.some(x => x.tipo === tipo && String(x.hallazgo || '').split(/[,;\s]+/).includes(cod));
  const pr = r => ({ Alto: 'Alta', Medio: 'Media', Bajo: 'Baja' }[r] || 'Media');
  const nuevos = [];
  if (t === 'controles') {
    for (const s of AUD.SUGERIDOS) if (!hechos.some(x => x.tipo === 'control' && x.control === s.control)) nuevos.push(['control', { ...s, diseno: 'Sin evaluar', eficacia: 'No probada' }]);
  } else if (t === 'riesgos') {
    for (const h of hz) if (!h.cumple && !ya('riesgo', h.codigo)) nuevos.push(['riesgo', { escenario: h.efecto || h.hallazgo, hallazgo: h.codigo, prioridad: pr(h.riesgo), tratamiento: 'Sin definir', estado: 'Abierto' }]);
  } else if (t === 'acciones') {
    for (const h of hz) if (!ya('accion', h.codigo)) nuevos.push(['accion', { accion: h.sol, hallazgo: h.codigo, naturaleza: 'Recomendación de mejora', prioridad: pr(h.riesgo), plazo: { Alto: '0-30 días', Medio: '0-60 días', Bajo: '0-90 días' }[h.riesgo] || '0-90 días', responsable: h.responsable || '', estado: h.cumple ? 'Implementada (pendiente de verificar)' : 'Por programar' }]);
  } else throw E(404, 'No válido');
  const cods = [];
  for (const [tipo, d0] of nuevos) cods.push(await nuevoAud(tipo, AUD.limpiar(AUD.TIPOS[tipo].campos, d0), u));
  if (cods.length) await bit(u, 'Generó registros de auditoría', 'auditoría', t, { creados: cods }, ip);
  return { msg: cods.length ? `Se crearon ${cods.length} registros (${cods[0]} a ${cods[cods.length - 1]})` : 'No hay nada nuevo que generar' };
});
// Ejemplo completo para ver cómo se ve el programa lleno. Solo en un programa vacío; todo queda marcado «ejemplo».
R('POST', '/api/aud/ejemplo/cargar', AUD_EDIT, async ({ u, ip }) => {
  const hay = (await one('SELECT COUNT(*) n FROM aud_items')).n;
  const docs = await all("SELECT k FROM kv WHERE k LIKE 'aud:%'");
  if (hay || docs.length) throw E(409, 'El programa ya tiene datos. El ejemplo solo se carga cuando está vacío (puedes borrar antes el ejemplo anterior).');
  const hz = await all('SELECT * FROM hallazgos ORDER BY codigo');
  const pr = r => ({ Alto: 'Alta', Medio: 'Media', Bajo: 'Baja' }[r] || 'Media');
  const crear = (tipo, d0) => nuevoAud(tipo, { ...AUD.limpiar(AUD.TIPOS[tipo].campos, d0), ejemplo: true }, u);
  let n = 0;
  for (const [i, s] of AUD.SUGERIDOS.entries()) { await crear('control', { ...s, ...(EJ.CONTROLES[i] || {}) }); n++; }
  for (const p of EJ.PRUEBAS) { await crear('eval', p); n++; }
  for (const h of hz.filter(h => !h.cumple)) { await crear('riesgo', { escenario: h.efecto || h.hallazgo, hallazgo: h.codigo, prioridad: pr(h.riesgo), tratamiento: 'Sin definir', estado: 'Abierto', ...(EJ.RIESGOS[h.codigo] || {}) }); n++; }
  for (const h of hz) { await crear('accion', { accion: h.sol, hallazgo: h.codigo, naturaleza: 'Recomendación de mejora', prioridad: pr(h.riesgo), plazo: { Alto: '0-30 días', Medio: '0-60 días', Bajo: '0-90 días' }[h.riesgo] || '0-90 días', responsable: h.responsable || '', estado: 'Por programar', ...(EJ.ACCIONES[h.codigo] || {}) }); n++; }
  const meta = { actualizado: ahoraISO(), por: u.nombre, ejemplo: true };
  await kvSet(DOC_KV.plan, JSON.stringify({ ...AUD.limpiar(AUD.DOCS.plan, EJ.plan(u.nombre)), ...meta }));
  await kvSet(DOC_KV.conclusion, JSON.stringify({ ...AUD.limpiar(AUD.DOCS.conclusion, EJ.CONCLUSION), ...meta }));
  await kvSet(DOC_KV.dictamen, JSON.stringify({ ...AUD.limpiar(AUD.DOCS.dictamen, EJ.dictamen(u.nombre)), ...meta, emitido: '' }));
  await bit(u, 'Cargó el ejemplo del programa de auditoría', 'auditoría', 'ejemplo', { registros: n }, ip);
  return { msg: `Ejemplo cargado: ${n} registros, planificación, conclusión y dictamen en borrador` };
});
// Borra solo lo que sigue siendo ejemplo: lo que el auditor ya editó se conserva
R('POST', '/api/aud/ejemplo/borrar', AUD_EDIT, async ({ u, ip }) => {
  const filas = (await all('SELECT id, codigo, datos FROM aud_items')).filter(r => { try { return JSON.parse(r.datos).ejemplo === true; } catch { return false; } });
  for (const r of filas) await run('DELETE FROM aud_items WHERE id=?', r.id);
  const docs = [];
  for (const [k, key] of Object.entries(DOC_KV)) { try { if (JSON.parse((await kvGet(key)) || '{}').ejemplo) { await run('DELETE FROM kv WHERE k=?', key); docs.push(k); } } catch { } }
  if (!filas.length && !docs.length) return { msg: 'No quedan datos de ejemplo' };
  await bit(u, 'Borró el ejemplo del programa de auditoría', 'auditoría', 'ejemplo', { registros: filas.map(r => r.codigo), documentos: docs }, ip);
  return { msg: `Se borraron ${filas.length} registros de ejemplo${docs.length ? ' y ' + docs.length + ' documentos' : ''}` };
});
R('PUT', '/api/aud/item/:id', ADMIN, async ({ u, body, params, ip }) => {
  const r = await one('SELECT * FROM aud_items WHERE id=?', Number(params[0])); if (!r) throw E(404, 'Registro no encontrado');
  const T = AUD.TIPOS[r.tipo], antes = JSON.parse(r.datos || '{}');
  let d;
  if (AUD_EDIT.includes(u.rol)) d = AUD.limpiar(T.campos, { ...antes, ...body }); // lo que no se envía se conserva
  else {
    // el responsable solo avanza el estado de una acción y anota la evidencia; verificar y cerrar (o descartar) lo hace el auditor
    if (r.tipo !== 'accion') throw E(403, 'Solo el auditor puede modificar este registro');
    if (['Cerrada con evidencia', 'Descartada'].includes(antes.estado)) throw E(403, 'Esta acción ya fue cerrada por el auditor');
    if (!AUD.ESTADOS_ACC.slice(0, 4).includes(body.estado)) throw E(403, 'Solo el auditor puede cerrar con evidencia o descartar una acción');
    d = { ...antes, estado: body.estado, evidencia_ref: AUD.limpiar([{ k: 'evidencia_ref', t: 'texto', max: 300 }], body).evidencia_ref };
  }
  validarAud(r.tipo, d);
  const cambios = {}; for (const k of Object.keys(d)) if (JSON.stringify(antes[k] ?? '') !== JSON.stringify(d[k] ?? '')) cambios[k] = { antes: antes[k] ?? '', despues: d[k] };
  if (!Object.keys(cambios).length) return { msg: 'Sin cambios' };
  await run('UPDATE aud_items SET datos=?, actualizado=?, actualizado_por=? WHERE id=?', JSON.stringify(d), ahoraISO(), u.nombre, r.id);
  await bit(u, `Modificó ${T.nombre.toLowerCase()} de auditoría`, 'auditoría', r.codigo, cambios, ip);
  return { msg: `${r.codigo} actualizado` };
});
R('POST', '/api/aud/:tipo', AUD_EDIT, async ({ u, body, params, ip }) => {
  const tipo = params[0]; if (!AUD.TIPOS[tipo]) throw E(404, 'Tipo no válido');
  const d = AUD.limpiar(AUD.TIPOS[tipo].campos, body); validarAud(tipo, d);
  const codigo = await nuevoAud(tipo, d, u);
  await bit(u, `Registró ${AUD.TIPOS[tipo].nombre.toLowerCase()} de auditoría`, 'auditoría', codigo, d, ip);
  return { msg: `${codigo} registrado`, codigo };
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
R('POST', '/api/equipos', GESTION, async ({ u, body, ip }) => {
  const id = txt(body.id, 15).toUpperCase();
  if (!/^[A-Z0-9-]{2,15}$/.test(id)) throw E(400, 'El código debe tener letras, números o guiones (ej.: PC-06)');
  if (await one('SELECT 1 FROM equipos WHERE id=?', id)) throw E(409, `Ya existe un equipo con el código ${id}`);
  const c = camposE(body); if (!c.nombre) throw E(400, 'Escribe el nombre del equipo');
  await run('INSERT INTO equipos(id,nombre,tipo,ubic,resp,critico,uso,so,sw,compra,activo,ficha) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
    id, c.nombre, c.tipo, c.ubic, c.resp, c.critico, c.uso, c.so, c.sw, c.compra, c.activo, c.ficha);
  await bit(u, 'Agregó equipo al inventario', 'equipo', id, { ...c, sw: JSON.parse(c.sw), ficha: JSON.parse(c.ficha) }, ip);
  return { msg: `Equipo ${id} agregado` };
});
R('PUT', '/api/equipos/:id', GESTION, async ({ u, body, params, ip }) => {
  const e = await one('SELECT * FROM equipos WHERE id=?', params[0]); if (!e) throw E(404, 'Equipo no encontrado');
  const c = camposE(body); if (!c.nombre) throw E(400, 'Escribe el nombre del equipo');
  const cambios = difEquipo(e, c);
  if (!Object.keys(cambios).length) return { msg: 'Sin cambios' };
  await run('UPDATE equipos SET nombre=?,tipo=?,ubic=?,resp=?,critico=?,uso=?,so=?,sw=?,compra=?,activo=?,ficha=? WHERE id=?',
    c.nombre, c.tipo, c.ubic, c.resp, c.critico, c.uso, c.so, c.sw, c.compra, c.activo, c.ficha, e.id);
  await bit(u, 'Modificó equipo', 'equipo', e.id, cambios, ip);
  return { msg: `Equipo ${e.id} actualizado` };
});

// --- reglas ---
R('POST', '/api/reglas/:id', ['asistente', 'gerente'], async ({ u, body, params, ip }) => {
  const r = await one('SELECT * FROM reglas WHERE id=?', params[0]); if (!r) throw E(404, 'Regla no encontrada');
  const a = body.activa ? 1 : 0; await run('UPDATE reglas SET activa=? WHERE id=?', a, r.id);
  await bit(u, a ? 'Activó regla automática' : 'Desactivó regla automática', 'regla', r.id, r.nombre, ip);
  return { msg: `${r.nombre}: ${a ? 'activada' : 'desactivada'}` };
});

// --- usuarios ---
R('POST', '/api/usuarios', ADM_USR, async ({ u, body, ip }) => {
  const usuario = normUsuario(body.usuario), nombre = txt(body.nombre, 80), rol = body.rol, clave = String(body.clave || ''), area = AREAS.includes(body.area) ? body.area : null;
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw E(400, 'El usuario debe tener de 3 a 30 letras minúsculas, números, punto o guion');
  if (!nombre) throw E(400, 'Escribe el nombre');
  if (!ROLES[rol]) throw E(400, 'Rol no válido');
  if (u.rol === 'asistente' && ['gerente', 'auditor'].includes(rol)) throw E(403, 'Solo el gerente o el auditor pueden crear usuarios con ese rol');
  if (clave.length < 8) throw E(400, 'La contraseña inicial debe tener al menos 8 caracteres');
  if (await one('SELECT 1 FROM usuarios WHERE usuario=?', usuario)) throw E(409, 'Ese nombre de usuario ya existe');
  await run('INSERT INTO usuarios(usuario,nombre,rol,hash,area,creado) VALUES(?,?,?,?,?,?)', usuario, nombre, rol, await hashClave(clave), area, ahoraISO());
  await bit(u, 'Creó usuario', 'usuario', usuario, { nombre, rol, area }, ip);
  return { msg: `Usuario ${usuario} creado. Deberá cambiar la contraseña al entrar.` };
});
R('PUT', '/api/usuarios/:id', ADM_USR, async ({ u, body, params, ip }) => {
  const x = await one('SELECT * FROM usuarios WHERE id=?', Number(params[0])); if (!x) throw E(404, 'Usuario no encontrado');
  const nombre = txt(body.nombre, 80) || x.nombre, rol = ROLES[body.rol] ? body.rol : x.rol, activo = body.activo === false ? 0 : 1, area = AREAS.includes(body.area) ? body.area : x.area;
  const usuario = body.usuario === undefined ? x.usuario : normUsuario(body.usuario);
  if (usuario !== x.usuario) {
    if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw E(400, 'El usuario debe tener de 3 a 30 letras, números, punto o guion (ej.: dariel.mencia)');
    if (await one('SELECT 1 FROM usuarios WHERE usuario=? AND id<>?', usuario, x.id)) throw E(409, `El usuario «${usuario}» ya lo usa otra persona`);
  }
  if (x.id === u.id && (rol !== x.rol || !activo)) throw E(400, 'No puedes cambiar tu propio rol ni desactivarte');
  if (u.rol === 'asistente' && (['gerente', 'auditor'].includes(rol) || ['gerente', 'auditor'].includes(x.rol))) throw E(403, 'Solo el gerente o el auditor pueden modificar ese usuario');
  if (body.clave && String(body.clave).length < 8) throw E(400, 'La contraseña debe tener al menos 8 caracteres');
  const cambios = {};
  if (usuario !== x.usuario) cambios.usuario = { antes: x.usuario, despues: usuario };
  if (nombre !== x.nombre) cambios.nombre = { antes: x.nombre, despues: nombre };
  if (rol !== x.rol) cambios.rol = { antes: x.rol, despues: rol };
  if (area !== x.area) cambios.area = { antes: x.area, despues: area };
  if (activo !== x.activo) cambios.activo = { antes: !!x.activo, despues: !!activo };
  await run('UPDATE usuarios SET usuario=?, nombre=?, rol=?, activo=?, area=?, solicitud=0 WHERE id=?', usuario, nombre, rol, activo, area, x.id);
  if (body.clave) {
    await run('UPDATE usuarios SET hash=?, cambiar_clave=1 WHERE id=?', await hashClave(String(body.clave)), x.id);
    cambios.clave = 'restablecida';
  }
  if (!activo || body.clave) await run('DELETE FROM sesiones WHERE usuario_id=?', x.id);
  if (Object.keys(cambios).length) await bit(u, 'Modificó usuario', 'usuario', x.usuario, cambios, ip);
  return { msg: cambios.usuario ? `Usuario actualizado. Ahora entra como «${usuario}» (o escribiendo su nombre).` : 'Usuario actualizado' };
});
R('POST', '/api/ejemplos/borrar', GESTION, async ({ u, ip }) => {
  const ids = (await all('SELECT id FROM casos WHERE ejemplo=1')).map(r => r.id);
  if (!ids.length) return { msg: 'No quedan casos de ejemplo' };
  const q = ids.map(() => '?').join(',');
  const archivos = (await all(`SELECT archivo FROM evidencias WHERE caso_id IN (${q})`, ...ids)).map(r => r.archivo);
  await DB.batch([ // D1 ejecuta el lote como una sola transacción
    st(`DELETE FROM evidencias WHERE caso_id IN (${q})`, ids),
    st(`DELETE FROM notif WHERE aviso_id IN (SELECT id FROM avisos WHERE caso IN (${q}))`, ids),
    st(`DELETE FROM avisos WHERE caso IN (${q})`, ids),
    st(`DELETE FROM historial WHERE caso IN (${q})`, ids),
    st(`DELETE FROM casos WHERE id IN (${q})`, ids)
  ]);
  for (const a of archivos) await EVID.delete(a);
  await bit(u, 'Borró los casos de ejemplo', 'sistema', null, { casos: ids }, ip);
  return { msg: `Se borraron ${ids.length} casos de ejemplo` };
});

// --- bitácora y exportaciones ---
R('GET', '/api/bitacora', ['gerente', 'auditor'], () => all('SELECT id,fecha,usuario,rol,accion,entidad,entidad_id,detalle,ip FROM bitacora ORDER BY id DESC LIMIT 3000'));
R('GET', '/api/bitacora/verificar', ['gerente', 'auditor'], async ({ u, ip }) => {
  const r = await verificarBitacora(); await bit(u, 'Verificó la integridad de la bitácora', 'sistema', null, r, ip); return r;
});
function csv(filas, cols) {
  const q = v => {
    v = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // evita fórmulas en Excel
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  };
  return '﻿' + [cols.map(c => q(c[1])).join(','), ...filas.map(f => cols.map(c => q(typeof c[0] === 'function' ? c[0](f) : f[c[0]])).join(','))].join('\r\n');
}
const fLocal = iso => { if (!iso) return ''; const d = new Date(iso); return d.toLocaleDateString('es-HN', { timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('es-HN', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false }); };
function filtrarCasos(filas, q, eqs) {
  const f = k => { const v = q.get(k); return v && v !== 'todas' ? v : null; };
  const fecha = k => { const v = q.get(k); return /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null; };
  const desde = fecha('desde'), hasta = fecha('hasta'), cat = f('cat'), falla = f('falla'), prio = f('prio');
  const tipo = Object.fromEntries(eqs.map(e => [e.id, e.tipo]));
  const dia = iso => { const d = local(iso); return d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate()); };
  const amb = q.get('ambito');
  const lista = filas.filter(k => { const d = dia(k.fecha); return (amb !== 'ti' || !esVeh(k)) && (amb !== 'veh' || esVeh(k)) && (!desde || d >= desde) && (!hasta || d <= hasta) && (!cat || tipo[k.equipo] === cat) && (!falla || k.cat === falla) && (!prio || k.prioridad === prio); });
  return { lista, sufijo: desde || hasta ? `-${desde || 'inicio'}_${hasta || 'hoy'}` : '' };
}
R('GET', '/api/exportar/:tipo', ADMIN, async ({ u, params, q, ip }) => {
  let filas, cols, sufijo = ''; const t = params[0];
  if (['hallazgos', 'controles', 'evaluacion', 'riesgos'].includes(t)) need(u, AUD_EDIT); // papeles de trabajo del auditor
  if (t === 'hallazgos') {
    filas = await listaHallazgos();
    cols = [['codigo', 'Código'], ['hallazgo', 'Hallazgo encontrado'], [h => AUD.cobitTxt(h.gob), 'Gobernanza (COBIT)'], ['riesgo', 'Riesgo'], ['sol', 'Solución brindada / recomendación'], ['responsable', 'Responsable'],
      ['condicion', 'Condición'], ['criterio', 'Criterio'], ['causa', 'Causa'], ['efecto', 'Efecto'],
      [h => h.limite ? h.limite.split('-').reverse().join('/') : '', 'Fecha límite'], [h => h.cumple ? 'Sí' : 'No', 'Cumple'], [h => fLocal(h.fecha_cumple), 'Fecha de cumplimiento'],
      [h => h.evid.map(e => e.nombre).join(' | '), 'Evidencias'], [h => h.evid.map(e => e.sha256).join(' | '), 'SHA-256 de evidencias'], ['creado_por', 'Registrado por']];
  } else if (t === 'casos') {
    const fc = filtrarCasos(await all('SELECT * FROM casos ORDER BY fecha'), q, await all('SELECT id,tipo FROM equipos')); filas = fc.lista; sufijo = fc.sufijo;
    cols = [['id', 'Caso'], ['equipo', 'Equipo'], ['descr', 'Falla'], ['cat', 'Tipo'], [k => esVeh(k) ? 'Vehículo (taller)' : k.prioridad, 'Prioridad'], ['estado', 'Estado'], ['quien', 'Reportó'], [k => fLocal(k.fecha), 'Reportado'],
      ['orden', 'Orden de compra'], ['monto', 'Monto (L)'], [k => esVeh(k) ? (k.taller ? 'Taller: ' + k.taller : '') : k.atencion, 'Atención'], ['autoriza', 'Autorizó AnyDesk'], ['km', 'Kilometraje'], ['solucion', 'Solución'], [k => fLocal(k.resuelto), 'Resuelto'],
      [k => k.resuelto ? Math.round(horas(k.fecha, k.resuelto)) : '', 'Horas para resolver'], [k => k.resuelto && !esVeh(k) ? (horas(k.fecha, k.resuelto) <= SLA[k.prioridad] ? 'Sí' : 'No') : '', 'Dentro del tiempo acordado'],
      [k => esVeh(k) ? '' : k.confirmado ? 'Sí' : 'No', 'Confirmado por usuario'], [k => k.ejemplo ? 'Sí' : 'No', 'Dato de ejemplo']];
  } else if (t === 'equipos') {
    const cs = CAT.CATEGORIAS.find(c => c.id === q.get('cat'));
    filas = await all("SELECT e.*, (SELECT COUNT(*) FROM casos c WHERE c.equipo=e.id AND c.estado<>'Anulado') AS fallas FROM equipos e" + (cs ? ' WHERE e.tipo=?' : '') + ' ORDER BY e.id', ...(cs ? [cs.id] : []));
    cols = colsEquipos(filas, cs && cs.id); if (cs) sufijo = '-' + cs.prefijo.toLowerCase();
  } else if (t === 'bitacora') {
    need(u, ['gerente', 'auditor']);
    filas = await all('SELECT * FROM bitacora ORDER BY id');
    cols = [['id', 'N.º'], [b => fLocal(b.fecha), 'Fecha'], ['usuario', 'Usuario'], ['rol', 'Rol'], ['accion', 'Acción'], ['entidad', 'Entidad'], ['entidad_id', 'Referencia'], ['detalle', 'Detalle'], ['ip', 'IP'], ['hash', 'Hash SHA-256']];
  } else if (t === 'avisos') {
    filas = await all('SELECT * FROM avisos ORDER BY id');
    cols = [[a => fLocal(a.fecha), 'Fecha'], ['regla', 'Regla'], ['para', 'Para'], ['texto', 'Aviso'], ['caso', 'Caso'], ['externos', 'Entrega al celular']];
  } else if (['controles', 'evaluacion', 'riesgos', 'acciones'].includes(t)) {
    const tipo = { controles: 'control', evaluacion: 'eval', riesgos: 'riesgo', acciones: 'accion' }[t];
    filas = (await all('SELECT * FROM aud_items WHERE tipo=? ORDER BY codigo', tipo)).map(r => ({ ...JSON.parse(r.datos || '{}'), codigo: r.codigo, actualizado: r.actualizado || r.creado, por: r.actualizado_por || r.creado_por }));
    const hzD = new Map((await all('SELECT codigo, hallazgo FROM hallazgos')).map(h => [h.codigo, h.hallazgo]));
    const hzT = v => String(v || '').split(/[,;]/).map(x => x.trim()).filter(Boolean).map(c => hzD.has(c) ? `${c} · ${hzD.get(c)}` : c).join('; ');
    cols = [['codigo', 'Código'], ...AUD.TIPOS[tipo].campos.map(c => [c.t === 'iso' ? (f => (f[c.k] || []).join(', ')) : c.k === 'hallazgo' ? (f => hzT(f.hallazgo)) : c.k === 'cobit' ? (f => AUD.cobitTxt(f.cobit)) : c.k, c.l])];
    if (tipo === 'control') cols.push([f => { const s = AUD.sustento(f); return s == null ? 'Sin evaluar' : s + ' %'; }, 'Sustento']);
    if (tipo === 'riesgo') cols.push([f => { const n = AUD.calificado(f) ? AUD.nivel(f.prob, f.impacto) : null; return n ? `${n.s} (${n.n})` : 'Sin calificar'; }, 'Nivel P×I']);
    cols.push([f => fLocal(f.actualizado), 'Última actualización'], ['por', 'Por']);
  } else throw E(404, 'Exportación no válida');
  await bit(u, 'Exportó datos', 'exportación', t + sufijo, { filas: filas.length }, ip);
  return new Response(csv(filas, cols), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="alimsa-${t}${sufijo}-${hoyLocal()}.csv"`, 'Cache-Control': 'no-store' } });
});

// ---------- atención de peticiones ----------
function cookies(req) { return Object.fromEntries((req.headers.get('cookie') || '').split(';').map(s => s.trim().split('=')).filter(x => x[0])); }
async function sesion(sid) {
  if (!sid) return null;
  const s = await one('SELECT * FROM sesiones WHERE token=?', sha(sid));
  if (!s || new Date(s.expira) < new Date()) return null;
  return one('SELECT * FROM usuarios WHERE id=? AND activo=1', s.usuario_id);
}
const SEGURIDAD = { 'X-Content-Type-Options': 'nosniff', 'Strict-Transport-Security': 'max-age=15552000', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' };
function conSeguridad(resp) {
  const r = new Response(resp.body, resp);
  for (const [k, v] of Object.entries(SEGURIDAD)) if (!r.headers.has(k)) r.headers.set(k, v);
  return r;
}
async function api(req, url) {
  const cab = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  const json = (s, o) => new Response(JSON.stringify(o), { status: s, headers: cab });
  try {
    const p = decodeURIComponent(url.pathname);
    const r = rutas.find(r => r.m === req.method && r.re.test(p));
    if (!r) throw E(404, 'Ruta no encontrada');
    const sid = cookies(req).sid; const u = await sesion(sid);
    if (r.acc !== 'publico') {
      if (!u) throw E(401, 'Inicia sesión');
      if (u.cambiar_clave && !['/api/yo', '/api/yo/clave', '/api/logout'].includes(p)) throw E(403, 'Debes cambiar tu contraseña antes de continuar');
      if (Array.isArray(r.acc) && !r.acc.includes(u.rol)) throw E(403, 'No tienes permiso para esta acción');
    }
    let body = {};
    if (req.method === 'POST' || req.method === 'PUT') {
      if (!(req.headers.get('content-type') || '').startsWith('application/json')) throw E(415, 'Solicitud no válida');
      if (Number(req.headers.get('content-length') || 0) > 15e6) throw E(413, 'Archivo demasiado grande (máximo 10 MB)');
      const t = await req.text(); if (t.length > 15e6) throw E(413, 'Archivo demasiado grande (máximo 10 MB)');
      try { body = t ? JSON.parse(t) : {}; } catch { throw E(400, 'Datos no válidos'); }
      if (!body || typeof body !== 'object') body = {};
    }
    const ip = txt(req.headers.get('cf-connecting-ip') || '', 45);
    const out = await r.fn({ u, body, params: p.match(r.re).slice(1), q: url.searchParams, ip, req, cab, sid });
    if (out instanceof Response) return out;
    return json(200, out ?? { ok: true });
  } catch (e) {
    if (e instanceof Err) return json(e.s, { error: e.message });
    console.error(e); return json(500, { error: 'Error interno del servidor' });
  }
}

export default {
  async fetch(req, env, ctx) {
    configurar(env);
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return conSeguridad(await env.ASSETS.fetch(req));
    return conSeguridad(await als.run(ctx, () => api(req, url)));
  },
  async scheduled(ev, env, ctx) {
    configurar(env);
    await als.run(ctx, () => motor(new Date(ev.scheduledTime).getUTCMinutes()));
  }
};
