// Datos de ejemplo del programa de auditoría: muestran cómo se ve todo lleno.
// Se basan en los hallazgos de Alimsa (A-01…A-11, H-01). Cada registro queda marcado «ejemplo»
// y se borra con «Borrar ejemplo»; si el auditor lo edita, deja de ser ejemplo y se conserva.

// Evaluación de los 16 controles sugeridos, en el mismo orden que AUD.SUGERIDOS
export const CONTROLES = [
  { objetivo: 'Saber qué equipos y programas tiene la empresa, dónde están y quién responde por ellos.', prueba: 'Se cotejaron 5 equipos al azar contra su ficha en el inventario del sistema.', diseno: 'Documentado', eficacia: 'Parcialmente efectiva', evidencia: 'Inventario del sistema; fotos de las etiquetas QR', nota: 'Dos fichas sin número de serie.' },
  { objetivo: 'Evitar multas y riesgos de usar programas sin licencia.', prueba: 'Revisión de los programas instalados en 3 computadoras.', diseno: 'Sin soporte', eficacia: 'No efectiva', evidencia: 'Capturas de los programas instalados', nota: 'WinRAR y 7-Zip sin licencia de uso comercial.' },
  { objetivo: 'Que ninguna falla se pierda y que cada una tenga responsable y tiempo.', prueba: 'Se reportó una falla de prueba y se siguió hasta su cierre.', diseno: 'Documentado', eficacia: 'Efectiva', evidencia: 'Caso de prueba en el sistema y su historial', nota: '' },
  { objetivo: 'Que el proveedor atienda dentro de un plazo acordado y medible.', prueba: 'Comparación de los tiempos acordados con los tiempos reales de los casos.', diseno: 'Declarativo', eficacia: 'Parcialmente efectiva', evidencia: 'Reporte de tickets del sistema', nota: 'Los plazos están en el sistema, pero no en un contrato firmado.' },
  { objetivo: 'Poder recuperar la información si se pierde, se borra o la cifra un virus.', prueba: 'Se pidió restaurar un archivo de la copia de respaldo.', diseno: 'Sin soporte', eficacia: 'No probada', evidencia: 'Entrevista con el asistente administrativo', nota: 'No hay segunda copia ni registro de pruebas de restauración.' },
  { objetivo: 'Que un corte de energía no dañe los equipos ni haga perder trabajo.', prueba: 'Inspección física de los equipos de TI.', diseno: 'Documentado', eficacia: 'Efectiva', evidencia: 'Factura de compra y fotos de los UPS instalados', nota: '' },
  { objetivo: 'Que un visitante o una cámara no tenga acceso a las computadoras de la oficina.', prueba: 'Revisión de la configuración del router.', diseno: 'No existe', eficacia: 'No efectiva', evidencia: 'Captura de la configuración del router', nota: 'Una sola red Wi-Fi para todo.' },
  { objetivo: 'Que nadie entre por AnyDesk sin que alguien de Alimsa lo autorice.', prueba: 'Revisión de los casos atendidos por acceso remoto.', diseno: 'Declarativo', eficacia: 'Parcialmente efectiva', evidencia: 'Campo «Autorizó AnyDesk» de los casos', nota: 'El sistema lo registra, pero falta la política escrita.' },
  { objetivo: 'Contraseñas difíciles de adivinar y que no se repitan.', prueba: 'Entrevista y revisión de la política vigente.', diseno: 'Declarativo', eficacia: 'No probada', evidencia: 'Política de contraseñas actual', nota: 'La política no indica largo mínimo ni cambio periódico.' },
  { objetivo: 'Que nadie use una sesión abierta cuando el usuario se levanta.', prueba: 'Observación de 4 puestos de trabajo.', diseno: 'No existe', eficacia: 'No efectiva', evidencia: 'Fotos de pantallas desbloqueadas', nota: '' },
  { objetivo: 'Que el personal reconozca correos falsos y cuide la información.', prueba: 'Entrevista y pedido de constancias de capacitación.', diseno: 'No existe', eficacia: 'No probada', evidencia: 'Entrevista', nota: 'No hay capacitaciones registradas.' },
  { objetivo: 'Que solo las personas autorizadas vean las cámaras.', prueba: 'Revisión de los usuarios de la app de cámaras.', diseno: 'Documentado', eficacia: 'Efectiva', evidencia: 'Capturas de los usuarios de la app de cámaras', nota: '' },
  { objetivo: 'Saber quién hizo cada cosa y que cada quien vea solo lo suyo.', prueba: 'Se entró con cada rol y se comprobó lo que puede ver y hacer.', diseno: 'Documentado', eficacia: 'Efectiva', evidencia: 'Usuarios del sistema y bitácora', nota: '' },
  { objetivo: 'Proteger las computadoras contra virus y programas maliciosos.', prueba: 'Revisión del antivirus en 5 computadoras.', diseno: 'Declarativo', eficacia: 'Parcialmente efectiva', evidencia: 'Fichas del inventario (campo antivirus)', nota: 'Una computadora con el antivirus vencido.' },
  { objetivo: 'Que ningún cambio en el sistema pase sin dejar rastro.', prueba: 'Verificación de la integridad de la bitácora desde el sistema.', diseno: 'Documentado', eficacia: 'Efectiva', evidencia: 'Resultado de «Verificar integridad»', nota: '' },
  { objetivo: 'Planificar el gasto en TI y compararlo con lo presupuestado.', prueba: 'Se pidió el presupuesto y el registro del gasto de TI del año.', diseno: 'Sin soporte', eficacia: 'No probada', evidencia: 'Entrevista con la gerencia', nota: 'El gasto existe en facturas, pero no se lleva un registro.' }
];

export const PRUEBAS = [
  { tipo_ev: 'Funcional', aspecto: 'Reporte de falla desde el QR del equipo', criterio: 'Al escanear el QR se abre el formulario con el equipo ya elegido.', procedimiento: 'Se escaneó la etiqueta de una computadora con el celular y se envió el reporte.', resultado: 'Cumple', observacion: '', evidencia: 'Captura del formulario y del caso creado' },
  { tipo_ev: 'Funcional', aspecto: 'Cálculo automático de la prioridad', criterio: 'La prioridad sale del tipo de falla y del equipo, sin que la elija el usuario.', procedimiento: 'Se reportaron tres fallas de distinto tipo.', resultado: 'Cumple', observacion: '', evidencia: 'Casos de prueba' },
  { tipo_ev: 'Funcional', aspecto: 'Orden de compra al proveedor y aviso inmediato', criterio: 'Al emitir la orden, el proveedor la recibe al instante.', procedimiento: 'El asistente emitió una orden y se revisó la cuenta del proveedor.', resultado: 'Cumple', observacion: '', evidencia: 'Aviso recibido por el proveedor' },
  { tipo_ev: 'Funcional', aspecto: 'Aviso de plazo por vencer y escalamiento a gerencia', criterio: 'Si el plazo se vence, la gerencia recibe un aviso.', procedimiento: 'Se dejó vencer un caso de prioridad alta.', resultado: 'Cumple parcialmente', observacion: 'El aviso llegó a la app, pero no al celular del gerente porque no tenía las notificaciones activadas.', evidencia: 'Registro de avisos enviados' },
  { tipo_ev: 'Funcional', aspecto: 'Confirmación del usuario y cierre automático a las 72 horas', criterio: 'El caso resuelto se cierra cuando el usuario confirma o a las 72 horas.', procedimiento: 'Se resolvió un caso sin confirmarlo y se revisó su estado.', resultado: 'Cumple', observacion: '', evidencia: 'Historial del caso' },
  { tipo_ev: 'Funcional', aspecto: 'Falla de vehículo e informe para el taller', criterio: 'La falla de un vehículo genera un informe imprimible para el taller.', procedimiento: 'Se reportó una falla de un vehículo y se generó su informe.', resultado: 'Cumple', observacion: '', evidencia: 'Informe PDF del caso' },
  { tipo_ev: 'Funcional', aspecto: 'Reportes de tickets y exportación a Excel', criterio: 'Los reportes muestran los indicadores y se pueden exportar.', procedimiento: 'Se filtró un mes y se exportó el archivo.', resultado: 'Cumple', observacion: '', evidencia: 'Archivo exportado' },
  { tipo_ev: 'Técnica', aspecto: 'Contraseñas guardadas con hash', criterio: 'Ninguna contraseña se guarda en texto plano.', procedimiento: 'Revisión de la tabla de usuarios de la base de datos.', resultado: 'Cumple', observacion: 'Se guardan con PBKDF2 y sal.', evidencia: 'Captura de la tabla de usuarios' },
  { tipo_ev: 'Técnica', aspecto: 'Bitácora encadenada con SHA-256', criterio: 'Alterar un registro rompe la cadena y el sistema lo detecta.', procedimiento: 'Se ejecutó «Verificar integridad».', resultado: 'Cumple', observacion: '', evidencia: 'Resultado de la verificación' },
  { tipo_ev: 'Técnica', aspecto: 'Huella SHA-256 de las evidencias', criterio: 'Cada archivo adjunto guarda su huella para probar que no cambió.', procedimiento: 'Se adjuntó un archivo y se comparó su huella con la calculada en la PC.', resultado: 'Cumple', observacion: '', evidencia: 'Huella del archivo' },
  { tipo_ev: 'Técnica', aspecto: 'Permisos por rol', criterio: 'Cada rol ve y hace solo lo que le corresponde.', procedimiento: 'Se entró con los roles personal, proveedor y asistente.', resultado: 'Cumple', observacion: '', evidencia: 'Capturas por rol' },
  { tipo_ev: 'Técnica', aspecto: 'Conexión cifrada (HTTPS) y cabeceras de seguridad', criterio: 'Todo el tráfico va cifrado y el navegador recibe cabeceras de protección.', procedimiento: 'Revisión del certificado y de las cabeceras de respuesta.', resultado: 'Cumple', observacion: '', evidencia: 'Captura del certificado' },
  { tipo_ev: 'Técnica', aspecto: 'Respaldo de la base de datos del sistema', criterio: 'Existe una copia de la base de datos fuera del servicio principal.', procedimiento: 'Se pidió la última copia exportada.', resultado: 'Cumple parcialmente', observacion: 'Cloudflare permite volver a un punto anterior, pero no hay una copia exportada fuera de la nube.', evidencia: 'Entrevista' },
  { tipo_ev: 'Técnica', aspecto: 'Separación de la red de la oficina', criterio: 'Visitantes y cámaras en redes distintas a la de las computadoras.', procedimiento: 'Revisión de la configuración del router.', resultado: 'No cumple', observacion: 'Una sola red para todo (hallazgo A-01).', evidencia: 'Captura del router' }
];

// Calificación de los riesgos por hallazgo; sin prob/impacto queda «pendiente de calificación»
export const RIESGOS = {
  'A-01': { prob: '4', impacto: '4', justificacion: 'Cualquier visitante con la clave Wi-Fi llega a las computadoras y al grabador; la clave no se cambia.', tratamiento: 'Mitigar' },
  'A-02': { prob: '3', impacto: '5', justificacion: 'Una sola copia en la nube; un borrado o un virus que se sincronice dejaría a la empresa sin la información.', tratamiento: 'Mitigar' },
  'A-03': { prob: '4', impacto: '3', justificacion: 'Varios casos superan el plazo acordado; detiene el trabajo de las áreas.', tratamiento: 'Mitigar' },
  'A-04': { prob: '2', impacto: '2', justificacion: 'Con el sistema de reportes ya no se pierden fallas.', tratamiento: 'Mitigar', estado: 'Mitigado' },
  'A-05': { prob: '3', impacto: '4', justificacion: 'Una inspección puede traer multas; los programas sin licencia no reciben actualizaciones.', tratamiento: 'Mitigar' },
  'A-06': { prob: '2', impacto: '4', justificacion: 'Un acceso remoto no autorizado daría control total del equipo.', tratamiento: 'Mitigar' },
  'A-07': { prob: '4', impacto: '3', justificacion: 'El phishing es la forma de ataque más común y el personal no ha sido capacitado.', tratamiento: 'Mitigar' },
  'A-09': { prob: '3', impacto: '4', justificacion: 'Contraseñas repetidas en correo, Dropbox y cámaras: si se filtra una, caen todas.', tratamiento: 'Mitigar' }
};

// Estado del plan de acción por hallazgo
export const ACCIONES = {
  'A-01': { estado: 'En proceso', evidencia_cierre: 'Captura del router con la red de invitados y la de cámaras', evidencia_ref: 'Router nuevo comprado; falta configurarlo' },
  'A-02': { estado: 'Programada', evidencia_cierre: 'Foto del disco externo y acta de la prueba de restauración' },
  'A-03': { estado: 'En proceso', evidencia_cierre: 'Contrato o adenda con los tiempos de atención firmada' },
  'A-04': { estado: 'Implementada (pendiente de verificar)', evidencia_cierre: 'Sistema de reportes en uso', evidencia_ref: 'Casos registrados en Alimsa Soporte y su bitácora' },
  'A-05': { estado: 'Por programar', evidencia_cierre: 'Facturas de licencias o capturas de programas gratuitos instalados' },
  'A-06': { estado: 'Implementada (pendiente de verificar)', evidencia_cierre: 'Política de acceso remoto firmada', evidencia_ref: 'Borrador de la política enviado a gerencia' },
  'A-07': { estado: 'Programada', evidencia_cierre: 'Lista de asistencia de la capacitación' },
  'A-08': { estado: 'Por programar', evidencia_cierre: 'Captura de la configuración de bloqueo en cada equipo' },
  'A-09': { estado: 'Por programar', evidencia_cierre: 'Política de contraseñas actualizada y firmada' },
  'A-10': { estado: 'Por programar', evidencia_cierre: 'Presupuesto de TI aprobado y hoja de gasto' },
  'A-11': { estado: 'Cerrada con evidencia', evidencia_cierre: 'Usuarios individuales en la app de cámaras', evidencia_ref: 'Capturas de los usuarios de la app de cámaras' },
  'H-01': { estado: 'Cerrada con evidencia', evidencia_cierre: 'Factura y fotos de los UPS', evidencia_ref: 'Factura de compra de UPS adjunta en el hallazgo H-01' }
};

export const plan = auditor => ({
  entidad: 'Alimsa, San Pedro Sula',
  tipo: 'Auditoría informática: gestión de TI, soporte y seguridad de la información',
  objetivo: 'Evaluar si la gestión de TI de Alimsa protege su información y mantiene sus equipos funcionando, y proponer mejoras.',
  especificos: '1. Revisar el inventario de equipos y programas.\n2. Evaluar el soporte técnico y sus tiempos de atención.\n3. Evaluar los controles de seguridad de la información.\n4. Probar el sistema Alimsa Soporte (funcional y técnicamente).\n5. Proponer un plan de acción para cada hallazgo.',
  alcance: 'Computadoras, impresoras, red, cámaras, UPS y vehículos de la oficina; servicio de soporte de PC Solution; sistema Alimsa Soporte.',
  fuera: 'Sistemas contables y de planillas de terceros; seguridad física del edificio.',
  criterios: 'COBIT 2019 (gobierno y gestión de TI)\nISO/IEC 27001:2022, Anexo A (controles de seguridad de la información)\nPolíticas y procedimientos internos de Alimsa',
  metodologia: 'Entrevistas, observación directa, revisión documental, inspección de equipos, pruebas funcionales y técnicas del sistema Alimsa Soporte, y análisis de riesgos (probabilidad × impacto).',
  desde: '2026-09-01', hasta: '2026-12-05',
  equipo: auditor + ' (auditor)',
  limitaciones: 'No se tuvo acceso a los contratos firmados con el proveedor de soporte.'
});

export const CONCLUSION = {
  calificacion: 'Adecuado con observaciones',
  texto: 'Se ejecutaron 14 pruebas: 7 funcionales y 7 técnicas. 11 cumplen, 2 cumplen parcialmente y 1 no cumple.\n\nPruebas con observaciones: aviso de plazo vencido al celular del gerente (cumple parcialmente); respaldo de la base de datos fuera de la nube (cumple parcialmente); separación de la red de la oficina (no cumple).\n\nEl sistema funciona en lo esencial, pero las observaciones señaladas deben corregirse para cumplir por completo los criterios definidos.'
};

export const dictamen = auditor => ({
  opinion: 'Favorable con salvedades',
  destinatario: 'Gerencia General de Alimsa',
  fundamento: 'La auditoría se realizó conforme a la planificación, para el período del 01/09/2026 al 05/12/2026, con base en COBIT 2019 e ISO/IEC 27001:2022.\nSe evaluaron 16 controles, con un índice de sustento de 50 %. Se ejecutaron 14 pruebas funcionales y técnicas, de las cuales 11 cumplen; la evaluación se calificó como «Adecuado con observaciones».\nSe documentaron 12 hallazgos (2 cumplidos y 10 abiertos, 3 de riesgo alto).',
  conclusiones: 'La empresa cuenta con un registro confiable de fallas, inventario, cuentas individuales y una bitácora que no se puede alterar sin que se detecte. Las salvedades son: la red única para oficina, cámaras y visitas (A-01), el respaldo en una sola copia sin pruebas (A-02) y los tiempos de soporte sin contrato (A-03).',
  recomendaciones: '• Separar la red de invitados y la de cámaras en los próximos 30 días.\n• Hacer una segunda copia mensual fuera de la oficina y probar su restauración cada 3 meses.\n• Firmar con el proveedor los tiempos de atención que ya mide el sistema.\n• Capacitar al personal en seguridad y actualizar la política de contraseñas.',
  lugar: 'San Pedro Sula, diciembre de 2026',
  auditor,
  estado: 'Borrador'
});
