// Definiciones del programa de auditoría (controles, evaluación, riesgos, plan de acción).
// Las usan la app (navegador) y el servidor, para que ambos validen los mismos campos.
(function (g) {
  'use strict';
  const AREAS = ['Gobierno de TI', 'Seguridad de la información', 'Operaciones y soporte', 'Infraestructura y redes', 'Continuidad', 'Activos y licencias'];
  const DISENO = ['Sin evaluar', 'Documentado', 'Declarativo', 'Sin soporte', 'No existe'];
  const EFICACIA = ['No probada', 'Efectiva', 'Parcialmente efectiva', 'No efectiva'];
  const RESULTADO = ['No evaluado', 'Cumple', 'Cumple parcialmente', 'No cumple', 'No aplica'];
  const PRIORIDAD = ['Alta', 'Media', 'Baja'];
  const ESTADOS_ACC = ['Por programar', 'Programada', 'En proceso', 'Implementada (pendiente de verificar)', 'Cerrada con evidencia', 'Descartada'];
  const NIVEL = ['', '1', '2', '3', '4', '5'];


  // COBIT 2019: objetivos de gobierno y gestión, y las prácticas que usa este programa.
  // También reconoce los procesos de COBIT 4.1 (PO, AI, DS, ME) por si un hallazgo los cita.
  const COBIT = {
    EDM01: 'Asegurar el establecimiento y mantenimiento del marco de gobierno', EDM02: 'Asegurar la obtención de beneficios',
    EDM03: 'Asegurar la optimización del riesgo', EDM04: 'Asegurar la optimización de los recursos', EDM05: 'Asegurar el compromiso de las partes interesadas',
    APO01: 'Gestionar el marco de gestión de I&T', APO02: 'Gestionar la estrategia', APO03: 'Gestionar la arquitectura empresarial',
    APO04: 'Gestionar la innovación', APO05: 'Gestionar el portafolio', APO06: 'Gestionar el presupuesto y los costos',
    APO07: 'Gestionar los recursos humanos', APO08: 'Gestionar las relaciones', APO09: 'Gestionar los acuerdos de servicio',
    APO10: 'Gestionar los proveedores', APO11: 'Gestionar la calidad', APO12: 'Gestionar el riesgo', APO13: 'Gestionar la seguridad', APO14: 'Gestionar los datos',
    BAI01: 'Gestionar los programas', BAI02: 'Gestionar la definición de requisitos', BAI03: 'Gestionar la identificación y construcción de soluciones',
    BAI04: 'Gestionar la disponibilidad y la capacidad', BAI05: 'Gestionar el cambio organizativo', BAI06: 'Gestionar los cambios de TI',
    BAI07: 'Gestionar la aceptación y transición de los cambios de TI', BAI08: 'Gestionar el conocimiento', BAI09: 'Gestionar los activos',
    BAI10: 'Gestionar la configuración', BAI11: 'Gestionar los proyectos',
    DSS01: 'Gestionar las operaciones', DSS02: 'Gestionar las peticiones y los incidentes de servicio', DSS03: 'Gestionar los problemas',
    DSS04: 'Gestionar la continuidad', DSS05: 'Gestionar los servicios de seguridad', DSS06: 'Gestionar los controles de los procesos de negocio',
    MEA01: 'Gestionar la supervisión del desempeño y la conformidad', MEA02: 'Gestionar el sistema de control interno',
    MEA03: 'Gestionar el cumplimiento de los requisitos externos', MEA04: 'Gestionar el aseguramiento',
    'APO06.02': 'Priorizar la asignación de recursos', 'APO06.04': 'Modelar y asignar costos', 'APO07.03': 'Mantener las habilidades y competencias del personal',
    'APO10.04': 'Gestionar el riesgo de los proveedores', 'APO10.05': 'Supervisar el desempeño y cumplimiento de los proveedores',
    'APO13.01': 'Establecer y mantener un sistema de gestión de la seguridad de la información (SGSI)', 'APO14.08': 'Gestionar el ciclo de vida de los datos',
    'BAI09.01': 'Identificar y registrar los activos actuales', 'BAI09.05': 'Gestionar las licencias',
    'DSS01.04': 'Gestionar el entorno', 'DSS01.05': 'Gestionar las instalaciones',
    'DSS02.01': 'Definir esquemas de clasificación para incidentes y peticiones', 'DSS02.02': 'Registrar, clasificar y priorizar peticiones e incidentes',
    'DSS02.03': 'Verificar, aprobar y atender las peticiones de servicio', 'DSS02.04': 'Investigar, diagnosticar y asignar incidentes',
    'DSS02.05': 'Resolver incidentes y recuperarse de ellos', 'DSS02.06': 'Cerrar las peticiones de servicio y los incidentes', 'DSS02.07': 'Seguir el estado y elaborar informes',
    'DSS04.07': 'Gestionar las copias de respaldo', 'DSS05.01': 'Proteger contra software malicioso', 'DSS05.02': 'Gestionar la seguridad de la red y las conexiones',
    'DSS05.03': 'Gestionar la seguridad de los puestos de usuario final', 'DSS05.04': 'Gestionar la identidad del usuario y el acceso lógico',
    'DSS05.05': 'Gestionar el acceso físico a los activos de I&T', 'DSS05.07': 'Gestionar las vulnerabilidades y supervisar la infraestructura',
    'MEA01.04': 'Analizar e informar sobre el desempeño',
    PO1: 'Definir un plan estratégico de TI', PO2: 'Definir la arquitectura de la información', PO3: 'Determinar la dirección tecnológica',
    PO4: 'Definir los procesos, la organización y las relaciones de TI', PO5: 'Administrar la inversión en TI', PO6: 'Comunicar las metas y la dirección de la gerencia',
    PO7: 'Administrar los recursos humanos de TI', PO8: 'Administrar la calidad', PO9: 'Evaluar y administrar los riesgos de TI', PO10: 'Administrar proyectos',
    AI1: 'Identificar soluciones automatizadas', AI2: 'Adquirir y mantener el software aplicativo', AI3: 'Adquirir y mantener la infraestructura tecnológica',
    AI4: 'Facilitar la operación y el uso', AI5: 'Adquirir recursos de TI', AI6: 'Administrar cambios', AI7: 'Instalar y acreditar soluciones y cambios',
    DS1: 'Definir y administrar los niveles de servicio', DS2: 'Administrar los servicios de terceros', DS3: 'Administrar el desempeño y la capacidad',
    DS4: 'Garantizar la continuidad del servicio', DS5: 'Garantizar la seguridad de los sistemas', DS6: 'Identificar y asignar costos',
    DS7: 'Educar y entrenar a los usuarios', DS8: 'Administrar la mesa de servicio y los incidentes', DS9: 'Administrar la configuración',
    DS10: 'Administrar los problemas', DS11: 'Administrar los datos', DS12: 'Administrar el ambiente físico', DS13: 'Administrar las operaciones',
    ME1: 'Monitorear y evaluar el desempeño de TI', ME2: 'Monitorear y evaluar el control interno', ME3: 'Garantizar el cumplimiento regulatorio', ME4: 'Proporcionar gobierno de TI'
  };
  const RX_COBIT = /\b(?:(EDM|APO|BAI|DSS|MEA)\s?(\d{2})(?:\.(\d{2}))?|(PO|AI|DS|ME)\s?(\d{1,2})(?:\.(\d{1,2}))?)\b/gi;
  // Descripción de un código: la práctica si está en el catálogo; si no, su objetivo o proceso.
  function cobitDesc(cod) {
    const m = new RegExp(RX_COBIT.source, 'i').exec(String(cod || '').trim()); if (!m) return '';
    if (m[1]) { const o = m[1].toUpperCase() + m[2], p = m[3] ? o + '.' + m[3] : null;
      return (p && COBIT[p]) || COBIT[o] || ''; }
    const o = m[4].toUpperCase() + Number(m[5]);
    return COBIT[o] ? COBIT[o] + (m[6] ? ' (proceso ' + o + ')' : '') : '';
  }
  // Separa un texto como «DSS02.01, DSS02.02» o «DSS01 – DSS04» en [{codigo, desc}] (los rangos se expanden).
  function cobitLista(txt) {
    const s = String(txt || ''), out = [], vistos = new Set();
    const add = c => { if (!vistos.has(c)) { vistos.add(c); out.push({ codigo: c, desc: cobitDesc(c) }); } };
    const toks = []; let m; const rx = new RegExp(RX_COBIT.source, 'gi');
    while ((m = rx.exec(s))) toks.push({ m, i: m.index, f: rx.lastIndex });
    toks.forEach((t, k) => {
      const c = t.m[1] ? t.m[1].toUpperCase() + t.m[2] + (t.m[3] ? '.' + t.m[3] : '') : t.m[4].toUpperCase() + Number(t.m[5]) + (t.m[6] ? '.' + t.m[6] : '');
      const sig = toks[k + 1];
      if (sig && t.m[1] && !t.m[3] && sig.m[1] && !sig.m[3] && t.m[1].toUpperCase() === sig.m[1].toUpperCase() && /^\s*[–—-]\s*$/.test(s.slice(t.f, sig.i))) {
        for (let n = Number(t.m[2]); n < Number(sig.m[2]); n++) add(t.m[1].toUpperCase() + String(n).padStart(2, '0'));
      } else add(c);
    });
    return out;
  }
  const cobitTxt = txt => { const l = cobitLista(txt); return l.length ? l.map(x => x.desc ? x.codigo + ' · ' + x.desc : x.codigo).join('; ') : String(txt || ''); };

  // Controles del Anexo A de ISO/IEC 27001:2022 que usa este programa
  const ISO = {
    'A.5.9': 'Inventario de información y otros activos asociados',
    'A.5.15': 'Control de acceso',
    'A.5.16': 'Gestión de identidades',
    'A.5.17': 'Información de autenticación',
    'A.5.18': 'Derechos de acceso',
    'A.5.20': 'Seguridad de la información en los acuerdos con proveedores',
    'A.5.22': 'Seguimiento y revisión de los servicios de proveedores',
    'A.5.24': 'Planificación y preparación de la gestión de incidentes',
    'A.5.26': 'Respuesta a incidentes de seguridad de la información',
    'A.5.30': 'Preparación de las TIC para la continuidad del negocio',
    'A.5.32': 'Derechos de propiedad intelectual',
    'A.6.3': 'Concienciación, educación y formación en seguridad',
    'A.6.7': 'Trabajo remoto',
    'A.7.7': 'Escritorio y pantalla despejados',
    'A.7.11': 'Servicios de suministro',
    'A.8.1': 'Dispositivos de punto final de usuario',
    'A.8.2': 'Derechos de acceso privilegiado',
    'A.8.5': 'Autenticación segura',
    'A.8.7': 'Protección contra el malware',
    'A.8.13': 'Copias de seguridad de la información',
    'A.8.15': 'Registro de eventos',
    'A.8.20': 'Seguridad de redes',
    'A.8.22': 'Segregación de redes'
  };
  // Temas de seguridad: agrupan controles del Anexo A para leer el sustento por tema
  const TEMAS_ISO = [
    { tema: 'Inventario de activos y licencias', iso: ['A.5.9', 'A.5.32'] },
    { tema: 'Gestión de identidades y derechos de acceso', iso: ['A.5.15', 'A.5.16', 'A.5.18', 'A.8.2'] },
    { tema: 'Autenticación', iso: ['A.5.17', 'A.8.5'] },
    { tema: 'Acceso remoto y seguridad de redes', iso: ['A.6.7', 'A.8.20', 'A.8.22'] },
    { tema: 'Copias de seguridad', iso: ['A.8.13'] },
    { tema: 'Continuidad y suministro eléctrico', iso: ['A.5.30', 'A.7.11'] },
    { tema: 'Gestión de incidentes y soporte', iso: ['A.5.24', 'A.5.26'] },
    { tema: 'Proveedores de servicios de TI', iso: ['A.5.20', 'A.5.22'] },
    { tema: 'Concienciación y formación', iso: ['A.6.3'] },
    { tema: 'Puestos de trabajo y malware', iso: ['A.7.7', 'A.8.1', 'A.8.7'] },
    { tema: 'Registro de eventos', iso: ['A.8.15'] }
  ];

  // Campos de cada tipo de registro. t: texto | largo | opc | iso
  const TIPOS = {
    control: { prefijo: 'C-', nombre: 'Control', campos: [
      { k: 'control', l: 'Control esperado', t: 'texto', req: true, max: 300 },
      { k: 'area', l: 'Área', t: 'opc', o: AREAS },
      { k: 'objetivo', l: 'Objetivo del control', t: 'largo' },
      { k: 'cobit', l: 'COBIT 2019', t: 'texto', max: 80 },
      { k: 'iso', l: 'ISO/IEC 27001:2022 (Anexo A)', t: 'iso' },
      { k: 'prueba', l: 'Prueba de auditoría', t: 'largo' },
      { k: 'diseno', l: 'Sustento del diseño', t: 'opc', o: DISENO },
      { k: 'eficacia', l: 'Eficacia operativa', t: 'opc', o: EFICACIA },
      { k: 'evidencia', l: 'Referencia de evidencia', t: 'texto', max: 200 },
      { k: 'hallazgo', l: 'Hallazgo relacionado', t: 'texto', max: 80 },
      { k: 'nota', l: 'Nota del auditor', t: 'largo' }
    ] },
    eval: { prefijo: 'EV-', nombre: 'Prueba', campos: [
      { k: 'tipo_ev', l: 'Tipo de evaluación', t: 'opc', o: ['Funcional', 'Técnica'] },
      { k: 'aspecto', l: 'Aspecto evaluado', t: 'texto', req: true, max: 200 },
      { k: 'criterio', l: 'Criterio (qué debería pasar)', t: 'largo' },
      { k: 'procedimiento', l: 'Procedimiento (cómo se probó)', t: 'largo' },
      { k: 'resultado', l: 'Resultado', t: 'opc', o: RESULTADO },
      { k: 'observacion', l: 'Observación', t: 'largo' },
      { k: 'evidencia', l: 'Referencia de evidencia', t: 'texto', max: 200 }
    ] },
    riesgo: { prefijo: 'RG-', nombre: 'Riesgo', campos: [
      { k: 'escenario', l: 'Escenario de riesgo', t: 'texto', req: true, max: 300 },
      { k: 'hallazgo', l: 'Hallazgo de origen', t: 'texto', max: 80 },
      { k: 'prioridad', l: 'Prioridad cualitativa', t: 'opc', o: PRIORIDAD },
      { k: 'prob', l: 'Probabilidad (1 a 5)', t: 'opc', o: NIVEL },
      { k: 'impacto', l: 'Impacto (1 a 5)', t: 'opc', o: NIVEL },
      { k: 'justificacion', l: 'Justificación de la calificación', t: 'largo' },
      { k: 'tratamiento', l: 'Tratamiento', t: 'opc', o: ['Sin definir', 'Mitigar', 'Aceptar', 'Transferir', 'Evitar'] },
      { k: 'estado', l: 'Estado', t: 'opc', o: ['Abierto', 'Mitigado', 'Aceptado', 'Descartado'] }
    ] },
    accion: { prefijo: 'PA-', nombre: 'Acción', campos: [
      { k: 'accion', l: 'Acción recomendada', t: 'largo', req: true },
      { k: 'hallazgo', l: 'Hallazgo', t: 'texto', max: 80 },
      { k: 'naturaleza', l: 'Naturaleza', t: 'opc', o: ['Recomendación de verificación', 'Recomendación de mejora', 'Corrección de deficiencia'] },
      { k: 'prioridad', l: 'Prioridad', t: 'opc', o: PRIORIDAD },
      { k: 'responsable', l: 'Responsable propuesto', t: 'texto', max: 100 },
      { k: 'plazo', l: 'Plazo', t: 'opc', o: ['0-30 días', '0-60 días', '0-90 días', 'Más de 90 días'] },
      { k: 'evidencia_cierre', l: 'Evidencia de cierre esperada', t: 'texto', max: 300 },
      { k: 'evidencia_ref', l: 'Evidencia obtenida (referencia)', t: 'texto', max: 300 },
      { k: 'estado', l: 'Estado', t: 'opc', o: ESTADOS_ACC }
    ] }
  };
  // Documentos únicos: planificación, conclusión de la evaluación y dictamen
  const DOCS = {
    plan: [
      { k: 'entidad', l: 'Entidad auditada', t: 'texto', max: 200 },
      { k: 'tipo', l: 'Tipo de auditoría', t: 'texto', max: 200 },
      { k: 'objetivo', l: 'Objetivo general', t: 'largo' },
      { k: 'especificos', l: 'Objetivos específicos', t: 'largo' },
      { k: 'alcance', l: 'Alcance', t: 'largo' },
      { k: 'fuera', l: 'Fuera del alcance', t: 'largo' },
      { k: 'criterios', l: 'Criterios de auditoría', t: 'largo' },
      { k: 'metodologia', l: 'Metodología y técnicas', t: 'largo' },
      { k: 'desde', l: 'Período desde', t: 'fecha' },
      { k: 'hasta', l: 'Período hasta', t: 'fecha' },
      { k: 'equipo', l: 'Equipo auditor', t: 'largo' },
      { k: 'limitaciones', l: 'Limitaciones', t: 'largo' }
    ],
    conclusion: [
      { k: 'calificacion', l: 'Calificación', t: 'opc', o: ['Sin concluir', 'Adecuado', 'Adecuado con observaciones', 'Inadecuado'] },
      { k: 'texto', l: 'Conclusión', t: 'largo' }
    ],
    dictamen: [
      { k: 'opinion', l: 'Tipo de opinión', t: 'opc', o: ['Sin emitir', 'Favorable', 'Favorable con salvedades', 'Desfavorable', 'Abstención de opinión'] },
      { k: 'destinatario', l: 'Dirigido a', t: 'texto', max: 200 },
      { k: 'fundamento', l: 'Fundamento de la opinión', t: 'largo' },
      { k: 'conclusiones', l: 'Conclusiones', t: 'largo' },
      { k: 'recomendaciones', l: 'Recomendaciones generales', t: 'largo' },
      { k: 'lugar', l: 'Lugar y fecha', t: 'texto', max: 200 },
      { k: 'auditor', l: 'Auditor responsable', t: 'texto', max: 200 },
      { k: 'estado', l: 'Estado del dictamen', t: 'opc', o: ['Borrador', 'Emitido'] }
    ]
  };

  // Catálogo sugerido para Alimsa: controles que responden a los hallazgos del informe. Llegan «Sin evaluar».
  const SUGERIDOS = [
    { control: 'Inventario de equipos y software actualizado, con responsable', area: 'Activos y licencias', cobit: 'BAI09', iso: ['A.5.9'], hallazgo: 'A-05' },
    { control: 'Software instalado con licencia válida', area: 'Activos y licencias', cobit: 'BAI09', iso: ['A.5.32'], hallazgo: 'A-05' },
    { control: 'Registro y seguimiento de cada falla reportada', area: 'Operaciones y soporte', cobit: 'DSS02.01, DSS02.02', iso: ['A.5.24', 'A.5.26'], hallazgo: 'A-04' },
    { control: 'Tiempos de atención acordados y medidos con el proveedor de soporte', area: 'Operaciones y soporte', cobit: 'APO10.05', iso: ['A.5.20', 'A.5.22'], hallazgo: 'A-03' },
    { control: 'Copia de respaldo en un segundo medio y prueba de restauración periódica', area: 'Continuidad', cobit: 'DSS04', iso: ['A.8.13'], hallazgo: 'A-02' },
    { control: 'Protección de equipos ante cortes de energía (UPS)', area: 'Continuidad', cobit: 'DSS01', iso: ['A.7.11', 'A.5.30'], hallazgo: 'H-01' },
    { control: 'Red de invitados y de cámaras separada de la red de oficina', area: 'Infraestructura y redes', cobit: 'DSS05.02', iso: ['A.8.20', 'A.8.22'], hallazgo: 'A-01' },
    { control: 'Acceso remoto (AnyDesk) autorizado y registrado', area: 'Seguridad de la información', cobit: 'DSS05.04', iso: ['A.6.7', 'A.5.15'], hallazgo: 'A-06' },
    { control: 'Política de contraseñas definida y aplicada', area: 'Seguridad de la información', cobit: 'APO13', iso: ['A.5.17', 'A.8.5'], hallazgo: 'A-09' },
    { control: 'Bloqueo automático de pantalla en los equipos', area: 'Seguridad de la información', cobit: 'APO13', iso: ['A.7.7', 'A.8.1'], hallazgo: 'A-08' },
    { control: 'Capacitación periódica del personal en seguridad', area: 'Gobierno de TI', cobit: 'APO07.03', iso: ['A.6.3'], hallazgo: 'A-07' },
    { control: 'Acceso a las cámaras limitado y asignado por persona', area: 'Seguridad de la información', cobit: 'APO07', iso: ['A.5.15', 'A.5.18'], hallazgo: 'A-11' },
    { control: 'Cuentas de usuario individuales y revisión de permisos', area: 'Seguridad de la información', cobit: 'DSS05.04', iso: ['A.5.16', 'A.5.18', 'A.8.2'], hallazgo: '' },
    { control: 'Antivirus instalado y vigente en todas las computadoras', area: 'Seguridad de la información', cobit: 'DSS05.01', iso: ['A.8.7'], hallazgo: '' },
    { control: 'Registro de eventos y cambios del sistema de soporte', area: 'Gobierno de TI', cobit: 'MEA01', iso: ['A.8.15'], hallazgo: '' },
    { control: 'Presupuesto de TI y registro del gasto', area: 'Gobierno de TI', cobit: 'EDM04, APO06', iso: [], hallazgo: 'A-10' }
  ];

  const txt = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max || 3000);
  // Deja solo los campos conocidos y con valores válidos
  function limpiar(campos, b) {
    const o = {};
    for (const c of campos) {
      const v = b ? b[c.k] : undefined;
      if (c.t === 'opc') o[c.k] = c.o.includes(String(v)) ? String(v) : c.o[0];
      else if (c.t === 'iso') o[c.k] = [...new Set((Array.isArray(v) ? v : String(v || '').split(/[,;\s]+/)).map(x => String(x).trim().toUpperCase().replace(/^A(\d)/, 'A.$1')).filter(x => ISO[x]))];
      else if (c.t === 'fecha') o[c.k] = /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
      else o[c.k] = txt(v, c.t === 'largo' ? 3000 : c.max || 300);
    }
    return o;
  }
  // Sustento de un control: 100 documentado, 50 declarativo, 0 sin soporte; null si no se ha evaluado
  const PUNTOS = { 'Documentado': 100, 'Declarativo': 50, 'Sin soporte': 0, 'No existe': 0 };
  const sustento = c => (c && c.diseno in PUNTOS) ? PUNTOS[c.diseno] : null;
  function indice(controles) {
    const v = controles.map(sustento).filter(x => x != null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  }
  // Lectura de un tema ISO a partir de sus controles
  function lecturaTema(ctrls) {
    const ev = ctrls.filter(c => sustento(c) != null);
    if (!ctrls.length) return 'Sin controles de auditoría relacionados.';
    if (!ev.length) return 'Controles relacionados sin evaluar.';
    const doc = ev.filter(c => c.diseno === 'Documentado').length, cero = ev.filter(c => sustento(c) === 0).length;
    const efect = ev.filter(c => c.eficacia === 'Efectiva').length, probados = ev.filter(c => c.eficacia !== 'No probada').length;
    const efic = probados ? `eficacia operativa probada en ${probados} de ${ev.length} (${efect} efectiva${efect === 1 ? '' : 's'})` : 'eficacia operativa no probada';
    if (doc === ev.length) return `Diseño documentado para todos los controles evaluados; ${efic}.`;
    if (cero === ev.length) return 'Sin sustento documental en los controles evaluados.';
    return `Sustento mixto: parte del diseño documentado, parte declarativa o sin soporte; ${efic}.`;
  }
  // Nivel de un riesgo calificado (P × I)
  function nivel(p, i) {
    const s = Number(p) * Number(i);
    if (!s) return null;
    return { s, n: s >= 15 ? 'Crítico' : s >= 10 ? 'Alto' : s >= 5 ? 'Medio' : 'Bajo' };
  }
  const calificado = r => !!(Number(r.prob) && Number(r.impacto) && String(r.justificacion || '').trim());

  const api = { COBIT, cobitDesc, cobitLista, cobitTxt, AREAS, DISENO, EFICACIA, RESULTADO, ESTADOS_ACC, ISO, TEMAS_ISO, TIPOS, DOCS, SUGERIDOS, limpiar, sustento, indice, lecturaTema, nivel, calificado };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.AlimsaAud = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
