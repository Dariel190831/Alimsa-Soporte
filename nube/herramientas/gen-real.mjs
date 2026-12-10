// Reemplaza el ejemplo del programa de auditoría por datos reales: los hallazgos levantados en Alimsa
// y las pruebas técnicas ejecutadas sobre el sistema publicado (08/12/2026). Uso: node gen-real.mjs hallazgos.json salida.sql
import fs from 'node:fs';
import { createRequire } from 'node:module';
const AUD = createRequire(import.meta.url)('../../public/auditoria.js');
const [, , hzFile, salida] = process.argv;
const raw = JSON.parse(fs.readFileSync(hzFile, 'utf8').replace(/^\uFEFF/, ''));
const hz = Array.isArray(raw) ? raw[0].results : raw.results;
const H = Object.fromEntries(hz.map(h => [h.codigo, h]));
const q = v => v == null ? 'NULL' : "'" + String(v).replace(/'/g, "''") + "'";
const ahora = new Date().toISOString(), POR = 'Dariel Mencia', AUDITORES = 'Dariel Mencia, Roberto Figueroa, Edgar Paz';
const sql = [
  "DELETE FROM aud_items WHERE json_extract(datos,'$.ejemplo')=1;",
  "DELETE FROM kv WHERE k IN ('aud:plan','aud:conclusion') AND json_extract(v,'$.ejemplo')=1;"
];
const cont = {}, items = { control: [], eval: [], riesgo: [], accion: [] };
const crear = (tipo, d0) => {
  const T = AUD.TIPOS[tipo]; cont[tipo] = (cont[tipo] || 0) + 1; const codigo = T.prefijo + String(cont[tipo]).padStart(2, '0');
  const d = AUD.limpiar(T.campos, d0); items[tipo].push({ ...d, codigo });
  sql.push(`INSERT INTO aud_items(tipo,codigo,datos,creado,creado_por) VALUES(${q(tipo)},${q(codigo)},${q(JSON.stringify(d))},${q(ahora)},${q(POR)});`);
};
const ev = c => (H[c]?.condicion?.match(/\(([^)]*\b[EO]-\d+[^)]*)\)/) || [])[1] || '';

// 1. Controles: se evalúan solo con lo que muestran los hallazgos y las pruebas; lo demás queda «Sin evaluar»
const EVAL = {
  'A-05#1': null,
  'A-05#2': { diseno: 'Sin soporte', eficacia: 'No efectiva' },
  'A-04': { diseno: 'No existe', eficacia: 'No efectiva' },
  'A-03': { diseno: 'No existe', eficacia: 'No efectiva' },
  'A-02': { diseno: 'No existe', eficacia: 'No probada' },
  'H-01': { diseno: 'Declarativo', eficacia: 'No probada', nota: 'El hallazgo H-01 está marcado como cumplido, pero no tiene evidencia adjunta (prueba EV-05).' },
  'A-01': { diseno: 'No existe', eficacia: 'No efectiva' },
  'A-06': { diseno: 'Sin soporte', eficacia: 'No probada' },
  'A-09': { diseno: 'Documentado', eficacia: 'No probada' },
  'A-08': { diseno: 'No existe', eficacia: 'No efectiva' },
  'A-07': { diseno: 'No existe', eficacia: 'No efectiva' },
  'A-11': { diseno: 'Declarativo', eficacia: 'No probada', nota: 'El hallazgo A-11 está marcado como cumplido, pero no tiene evidencia adjunta (prueba EV-05).' },
  'A-10': { diseno: 'No existe', eficacia: 'No efectiva' }
};
let a05 = 0;
for (const s of AUD.SUGERIDOS) {
  let key = s.hallazgo; if (key === 'A-05') key = 'A-05#' + (++a05);
  const e = EVAL[key];
  if (e) {
    const h = H[s.hallazgo];
    crear('control', { ...s, prueba: `Entrevista, observación y revisión documental del trabajo de campo (hallazgo ${s.hallazgo}).`, evidencia: ev(s.hallazgo) || 'Trabajo de campo', nota: e.nota || `Condición encontrada: ${h.condicion || h.hallazgo}`, diseno: e.diseno, eficacia: e.eficacia });
  } else if (/Registro de eventos/.test(s.control)) {
    crear('control', { ...s, prueba: 'Se recalcularon las huellas SHA-256 de toda la bitácora del sistema publicado.', diseno: 'Documentado', eficacia: 'Efectiva', evidencia: 'Prueba EV-03', nota: '141 registros encadenados, ninguno alterado (08/12/2026).' });
  } else crear('control', { ...s, diseno: 'Sin evaluar', eficacia: 'No probada' });
}

// 2. Pruebas técnicas ejecutadas sobre https://alimsa.darielmencia.lat el 08/12/2026
const P = [
  { aspecto: 'Acceso a los datos sin iniciar sesión', criterio: 'Ningún dato ni exportación se entrega sin una sesión válida.', procedimiento: 'Se pidieron /api/datos y /api/exportar/hallazgos sin sesión.', resultado: 'Cumple', observacion: 'Ambas respuestas: 401 «Inicia sesión».', evidencia: 'Respuesta HTTP 401' },
  { aspecto: 'Contraseñas guardadas con hash', criterio: 'Ninguna contraseña se guarda en texto plano.', procedimiento: 'Consulta del formato de la columna hash de la tabla de usuarios.', resultado: 'Cumple', observacion: 'Los 8 usuarios tienen la contraseña con PBKDF2 y sal propia.', evidencia: 'Consulta a la base de datos' },
  { aspecto: 'Bitácora encadenada con SHA-256', criterio: 'Alterar un registro rompe la cadena y se detecta.', procedimiento: 'Se recalculó la huella de cada registro y su enlace con el anterior.', resultado: 'Cumple', observacion: '141 registros verificados (02/12/2026 al 09/12/2026), cadena íntegra.', evidencia: 'Resultado de la verificación' },
  { aspecto: 'Conexión cifrada y cabeceras de seguridad', criterio: 'Todo el tráfico va por HTTPS y el navegador recibe cabeceras de protección.', procedimiento: 'Revisión de las cabeceras de respuesta por HTTPS y por HTTP.', resultado: 'Cumple parcialmente', observacion: 'Tiene HSTS, X-Frame-Options, X-Content-Type-Options y Referrer-Policy; pero http:// responde la página sin redirigir a https:// y no hay Content-Security-Policy.', evidencia: 'Cabeceras HTTP' },
  { aspecto: 'Evidencia de los hallazgos cumplidos', criterio: 'Todo hallazgo marcado como cumplido tiene un archivo que lo demuestre.', procedimiento: 'Conteo de evidencias adjuntas en el sistema.', resultado: 'No cumple', observacion: 'A-11 y H-01 están marcados como cumplidos y el sistema no tiene ninguna evidencia adjunta.', evidencia: 'Consulta a la base de datos' }
];
P.forEach(p => crear('eval', { tipo_ev: 'Técnica', ...p }));

// 3. Riesgos (hallazgos abiertos) y 4. plan de acción (todos los hallazgos)
const pr = r => ({ Alto: 'Alta', Medio: 'Media', Bajo: 'Baja' }[r] || 'Media');
const plazo = r => ({ Alto: '0-30 días', Medio: '0-60 días', Bajo: '0-90 días' }[r] || '0-90 días');
hz.filter(h => !h.cumple).forEach(h => crear('riesgo', { escenario: h.efecto || h.hallazgo, hallazgo: h.codigo, prioridad: pr(h.riesgo), tratamiento: 'Mitigar', estado: 'Abierto' }));
hz.forEach(h => crear('accion', { accion: h.sol, hallazgo: h.codigo, naturaleza: 'Recomendación de mejora', prioridad: pr(h.riesgo), plazo: plazo(h.riesgo), responsable: h.responsable || '', estado: h.cumple ? 'Implementada (pendiente de verificar)' : 'Por programar' }));

// Documentos
const meta = { actualizado: ahora, por: POR };
const doc = (k, d) => sql.push(`INSERT INTO kv(k,v) VALUES(${q('aud:' + k)},${q(JSON.stringify(d))}) ON CONFLICT(k) DO UPDATE SET v=excluded.v;`);
doc('plan', { ...AUD.limpiar(AUD.DOCS.plan, {
  entidad: 'Alimsa, San Pedro Sula', tipo: 'Auditoría informática: gestión de TI, soporte y seguridad de la información',
  objetivo: 'Evaluar si la gestión de TI de Alimsa protege su información y mantiene sus equipos funcionando, y proponer mejoras.',
  especificos: '1. Revisar los equipos, programas y licencias.\n2. Evaluar el soporte técnico y el registro de fallas.\n3. Evaluar los controles de seguridad de la información (red, respaldos, accesos, contraseñas, capacitación).\n4. Probar técnicamente el sistema Alimsa Soporte.\n5. Proponer un plan de acción para cada hallazgo.',
  alcance: 'Computadoras, red, cámaras, respaldos y UPS de la oficina; servicio de soporte de PC Solution; gestión del gasto en TI; sistema Alimsa Soporte.',
  criterios: 'COBIT 2019 (gobierno y gestión de TI)\nISO/IEC 27001:2022, Anexo A (controles de seguridad de la información)\nPolíticas internas de Alimsa (documento 4.4)',
  metodologia: 'Entrevistas (E-01, E-02), observación directa (O-01, O-02), revisión documental y pruebas técnicas del sistema Alimsa Soporte.',
  equipo: AUDITORES + ' (auditores)',
  limitaciones: 'Los controles de inventario, cuentas de usuario y antivirus no se evaluaron por falta de evidencia. No se ejecutaron pruebas funcionales con casos reales: el sistema aún no tiene fallas reales registradas.'
}), ...meta });
const S = n => items.eval.filter(e => e.resultado === n).length;
doc('conclusion', { calificacion: 'Adecuado con observaciones', texto: `Se ejecutaron ${P.length} pruebas técnicas sobre el sistema publicado. ${S('Cumple')} cumplen, ${S('Cumple parcialmente')} cumple parcialmente y ${S('No cumple')} no cumple.\n\nPruebas con observaciones: EV-04 conexión cifrada y cabeceras (http:// no redirige a https:// y falta Content-Security-Policy); EV-05 evidencia de los hallazgos cumplidos (A-11 y H-01 sin archivo adjunto).\n\nEl sistema protege bien el acceso, las contraseñas y la bitácora, pero las observaciones deben corregirse para cumplir por completo los criterios definidos.`, ...meta });
const idx = AUD.indice(items.control), evd = items.control.filter(c => c.diseno !== 'Sin evaluar').length;
const ab = hz.filter(h => !h.cumple), altos = ab.filter(h => h.riesgo === 'Alto');
doc('dictamen', { ...AUD.limpiar(AUD.DOCS.dictamen, {
  opinion: 'Favorable con salvedades', destinatario: 'Gerencia General de Alimsa',
  fundamento: `La auditoría se realizó con base en COBIT 2019, ISO/IEC 27001:2022 y las políticas internas de Alimsa, mediante entrevistas, observación, revisión documental y pruebas técnicas.\nSe documentaron ${hz.length} hallazgos: ${hz.length - ab.length} cumplidos y ${ab.length} abiertos, ${altos.length} de ellos de riesgo alto (${altos.map(h => h.codigo).join(', ')}).\nSe evaluaron ${evd} de ${items.control.length} controles, con un índice de sustento de ${idx == null ? '—' : idx + ' %'}. Se ejecutaron ${P.length} pruebas técnicas: ${S('Cumple')} cumplen, ${S('Cumple parcialmente')} cumple parcialmente y ${S('No cumple')} no cumple.`,
  conclusiones: `Alimsa tiene ya un sistema de soporte con acceso controlado, contraseñas protegidas y una bitácora que no se puede alterar sin que se detecte. Las salvedades son los hallazgos abiertos de riesgo alto: ${altos.map(h => `${h.codigo} (${h.hallazgo.toLowerCase()})`).join('; ')}. Además, los hallazgos A-11 y H-01 figuran como cumplidos sin evidencia que lo demuestre.`,
  recomendaciones: ab.sort((a, b) => ['Alto', 'Medio', 'Bajo'].indexOf(a.riesgo) - ['Alto', 'Medio', 'Bajo'].indexOf(b.riesgo)).map(h => `• ${h.codigo} · ${h.hallazgo}: ${h.sol}`).join('\n') + '\n• Adjuntar en el sistema la evidencia de A-11 y H-01.\n• Redirigir http:// a https:// y agregar la cabecera Content-Security-Policy.',
  lugar: 'San Pedro Sula, diciembre de 2026', auditor: AUDITORES, estado: 'Borrador'
}), ...meta, emitido: '' });
fs.writeFileSync(salida, sql.join('\n') + '\n');
console.log(`${sql.length} sentencias; ${JSON.stringify(cont)}; índice ${idx} %, ${evd} controles evaluados`);
