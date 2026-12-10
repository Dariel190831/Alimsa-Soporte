// Genera un .sql con los datos de ejemplo del programa de auditoría (igual que el botón «Cargar ejemplo»)
// y 3 casos de ejemplo del vehículo VEH-01. Uso: node gen-ejemplo.mjs hallazgos.json auditor salida.sql
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as EJ from '../src/ejemplo-aud.js';
const AUD = createRequire(import.meta.url)('../../public/auditoria.js');

const [, , hzFile, auditor, salida] = process.argv;
const raw = JSON.parse(fs.readFileSync(hzFile, 'utf8').replace(/^﻿/, ''));
const hz = (Array.isArray(raw) ? raw[0].results : raw.results);
const q = v => v == null ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
const ahora = new Date().toISOString(), POR = 'Datos de ejemplo';
const sql = [];
const cont = {};
const crear = (tipo, d0) => {
  const T = AUD.TIPOS[tipo]; cont[tipo] = (cont[tipo] || 0) + 1;
  const d = { ...AUD.limpiar(T.campos, d0), ejemplo: true };
  sql.push(`INSERT INTO aud_items(tipo,codigo,datos,creado,creado_por) VALUES(${q(tipo)},${q(T.prefijo + String(cont[tipo]).padStart(2, '0'))},${q(JSON.stringify(d))},${q(ahora)},${q(POR)});`);
};
const pr = r => ({ Alto: 'Alta', Medio: 'Media', Bajo: 'Baja' }[r] || 'Media');
AUD.SUGERIDOS.forEach((s, i) => crear('control', { ...s, ...(EJ.CONTROLES[i] || {}) }));
EJ.PRUEBAS.forEach(p => crear('eval', p));
hz.filter(h => !h.cumple).forEach(h => crear('riesgo', { escenario: h.efecto || h.hallazgo, hallazgo: h.codigo, prioridad: pr(h.riesgo), tratamiento: 'Sin definir', estado: 'Abierto', ...(EJ.RIESGOS[h.codigo] || {}) }));
hz.forEach(h => crear('accion', { accion: h.sol, hallazgo: h.codigo, naturaleza: 'Recomendación de mejora', prioridad: pr(h.riesgo), plazo: { Alto: '0-30 días', Medio: '0-60 días', Bajo: '0-90 días' }[h.riesgo] || '0-90 días', responsable: h.responsable || '', estado: 'Por programar', ...(EJ.ACCIONES[h.codigo] || {}) }));
const meta = { actualizado: ahora, por: auditor, ejemplo: true };
const doc = (k, d) => sql.push(`INSERT INTO kv(k,v) VALUES(${q('aud:' + k)},${q(JSON.stringify(d))}) ON CONFLICT(k) DO UPDATE SET v=excluded.v;`);
doc('plan', { ...AUD.limpiar(AUD.DOCS.plan, EJ.plan(auditor)), ...meta });
doc('conclusion', { ...AUD.limpiar(AUD.DOCS.conclusion, EJ.CONCLUSION), ...meta });
doc('dictamen', { ...AUD.limpiar(AUD.DOCS.dictamen, EJ.dictamen(auditor)), ...meta, emitido: '' });

// Casos de ejemplo del vehículo (ejemplo=1: se quitan con «Borrar casos de ejemplo»)
const QUIEN = 'Analista de sistemas', QID = 5, ASIS = 'Asistente administrativo';
const f = (d, h) => new Date(Date.UTC(2026, d[0] - 1, d[1], h + 6)).toISOString(); // hora local de Honduras (UTC-6)
const veh = [
  { id: 'V-001', cat: 'Frenos', descr: 'Los frenos chillan y el pedal se siente largo al frenar.', fecha: f([10, 14], 8), km: 31250, taller: 'Taller Mecánico Rivera', estado: 'Cerrado', monto: 2400, solucion: 'Cambio de pastillas y rectificado de discos delanteros.', resuelto: f([10, 16], 15), confirmado: 1 },
  { id: 'V-002', cat: 'Llantas', descr: 'Llanta trasera derecha se desinfla cada dos días.', fecha: f([11, 5], 9), km: 33480, taller: 'Llantera El Progreso', estado: 'Cerrado', monto: 6800, solucion: 'Cambio de las dos llantas traseras y balanceo.', resuelto: f([11, 6], 11), confirmado: 1 },
  { id: 'V-003', cat: 'Motor', descr: 'Se enciende la luz de check engine y pierde fuerza en subida.', fecha: f([12, 3], 7), km: 35010, taller: 'Taller Mecánico Rivera', estado: 'En atención', monto: 0, solucion: null, resuelto: null, confirmado: 0 }
];
sql.push(`DELETE FROM historial WHERE caso IN (SELECT id FROM casos WHERE ambito='veh' AND ejemplo=1);`, `DELETE FROM casos WHERE ambito='veh' AND ejemplo=1;`);
for (const k of veh) {
  sql.push(`INSERT INTO casos(id,equipo,descr,cat,quien,quien_id,fecha,estado,prioridad,monto,solucion,resuelto,confirmado,av,ejemplo,ambito,km,taller) VALUES(${[k.id, 'VEH-01', k.descr, k.cat, QUIEN, QID, k.fecha, k.estado, 'Media', k.monto, k.solucion, k.resuelto, k.confirmado, '{}', 1, 'veh', k.km, k.taller].map(q).join(',')});`);
  const h = (fecha, texto, usuario, auto = 0) => sql.push(`INSERT INTO historial(caso,fecha,texto,auto,usuario) VALUES(${q(k.id)},${q(fecha)},${q(texto)},${auto},${q(usuario)});`);
  const mas = m => new Date(new Date(k.fecha).getTime() + m * 60000).toISOString();
  h(k.fecha, 'Falla reportada', QUIEN);
  h(mas(1), 'Automático: aviso de falla de vehículo al asistente administrativo', null, 1);
  h(mas(90), `Enviado al taller ${k.taller} con el informe del vehículo`, ASIS);
  if (k.resuelto) h(k.resuelto, `Reparación registrada (L ${k.monto.toLocaleString('en-US')}): ${k.solucion}`, ASIS);
}
fs.writeFileSync(salida, sql.join('\n') + '\n');
console.log(`${sql.length} sentencias; aud_items: ${JSON.stringify(cont)}`);
