// Categorías del inventario y su ficha técnica. Lo usan la app (navegador) y el servidor (validación).
// Tipos de campo: texto, num, opc (lista), fecha (AAAA-MM-DD), sino (Sí / No).
(function (g) {
  'use strict';
  const MARCA = { k: 'marca', l: 'Marca', t: 'texto' }, MODELO = { k: 'modelo', l: 'Modelo', t: 'texto' }, SERIE = { k: 'serie', l: 'Número de serie', t: 'texto' };
  const IP = { k: 'ip', l: 'Dirección IP', t: 'texto', ph: 'Ej.: 192.168.1.20' };
  // Estado de un vehículo de la flota
  const ESTADOS_VEH = ['En uso', 'En taller', 'Fuera de servicio'];
  const CATEGORIAS = [
    { id: 'Computadora', nombre: 'Computadora', icono: '💻', prefijo: 'PC', it: true, desc: 'Laptop, escritorio o servidor', campos: [
      { k: 'subtipo', l: 'Tipo de computadora', t: 'opc', o: ['Laptop', 'Escritorio', 'Todo en uno', 'Servidor'] },
      MARCA, MODELO, SERIE,
      { k: 'procesador', l: 'Procesador', t: 'texto', ph: 'Ej.: Intel Core i5-1135G7' },
      { k: 'ram', l: 'Memoria RAM', t: 'num', u: 'GB' },
      { k: 'disco_tipo', l: 'Tipo de disco', t: 'opc', o: ['SSD', 'NVMe', 'HDD (mecánico)', 'Híbrido'] },
      { k: 'disco_gb', l: 'Capacidad del disco', t: 'num', u: 'GB' },
      { k: 'win_activado', l: 'Windows activado', t: 'opc', o: ['Sí', 'No', 'No aplica'] },
      { k: 'office', l: 'Office', t: 'opc', o: ['Microsoft 365', 'Office 2021', 'Office 2019', 'Office 2016 o anterior', 'LibreOffice', 'No tiene'] },
      { k: 'office_lic', l: 'Licencia de Office', t: 'opc', o: ['Licenciado', 'Sin licencia', 'No se sabe'] },
      { k: 'antivirus', l: 'Antivirus', t: 'opc', o: ['Windows Defender', 'ESET', 'Kaspersky', 'Bitdefender', 'Avast / AVG', 'McAfee', 'Norton', 'Otro', 'No tiene'] },
      { k: 'antivirus_vence', l: 'Licencia del antivirus vence', t: 'fecha' },
      IP,
      { k: 'respaldo', l: 'Tiene respaldo de información', t: 'opc', o: ['Sí', 'No'] }
    ] },
    { id: 'Impresora', nombre: 'Impresora', icono: '🖨️', prefijo: 'IMP', it: true, desc: 'Impresora o multifuncional', campos: [
      { k: 'subtipo', l: 'Tecnología', t: 'opc', o: ['Tinta continua', 'Inyección (cartuchos)', 'Láser', 'Matricial', 'Térmica (etiquetas o recibos)'] },
      MARCA, MODELO, SERIE,
      { k: 'color', l: 'Impresión', t: 'opc', o: ['A color', 'Blanco y negro'] },
      { k: 'funcion', l: 'Función', t: 'opc', o: ['Solo impresora', 'Multifuncional (imprime, copia y escanea)'] },
      { k: 'conexion', l: 'Conexión', t: 'opc', o: ['USB', 'Red (cable)', 'Wi-Fi'] },
      IP
    ] },
    { id: 'Cámaras', nombre: 'Cámaras / grabador', icono: '📹', prefijo: 'CAM', it: true, desc: 'Grabador DVR/NVR o cámara', campos: [
      { k: 'subtipo', l: 'Tipo', t: 'opc', o: ['Grabador (DVR/NVR)', 'Cámara IP', 'Cámara analógica'] },
      MARCA, MODELO, SERIE,
      { k: 'canales', l: 'Canales / cámaras conectadas', t: 'num' },
      { k: 'disco_gb', l: 'Disco de grabación', t: 'num', u: 'GB' },
      { k: 'dias', l: 'Días de grabación que guarda', t: 'num', u: 'días' },
      IP
    ] },
    { id: 'Red', nombre: 'Red e internet', icono: '📶', prefijo: 'RED', it: true, desc: 'Router, switch, Wi-Fi, módem', campos: [
      { k: 'subtipo', l: 'Tipo', t: 'opc', o: ['Router', 'Switch', 'Punto de acceso Wi-Fi', 'Módem', 'Firewall'] },
      MARCA, MODELO, SERIE,
      { k: 'proveedor', l: 'Proveedor de internet', t: 'texto', ph: 'Ej.: Claro, Tigo, Multicable' },
      { k: 'velocidad', l: 'Velocidad contratada', t: 'num', u: 'Mbps' },
      { k: 'puertos', l: 'Puertos', t: 'num' },
      IP
    ] },
    { id: 'UPS', nombre: 'UPS / regulador', icono: '🔋', prefijo: 'UPS', it: true, desc: 'Respaldo de energía', campos: [
      { k: 'subtipo', l: 'Tipo', t: 'opc', o: ['UPS', 'Regulador de voltaje', 'Supresor de picos'] },
      MARCA, MODELO, SERIE,
      { k: 'va', l: 'Capacidad', t: 'num', u: 'VA' },
      { k: 'autonomia', l: 'Autonomía', t: 'num', u: 'minutos' },
      { k: 'bateria_fecha', l: 'Último cambio de batería', t: 'fecha' },
      { k: 'protege', l: 'Equipos que protege', t: 'texto', ph: 'Ej.: PC-03, RED-01' }
    ] },
    { id: 'Teléfono', nombre: 'Teléfono / tablet', icono: '📱', prefijo: 'TEL', it: true, desc: 'Celular, fijo o tablet de la empresa', campos: [
      { k: 'subtipo', l: 'Tipo', t: 'opc', o: ['Celular', 'Teléfono fijo', 'Tablet'] },
      MARCA, MODELO,
      { k: 'imei', l: 'IMEI o número de serie', t: 'texto' },
      { k: 'numero', l: 'Número de teléfono', t: 'texto' },
      { k: 'operador', l: 'Operador', t: 'texto', ph: 'Ej.: Claro, Tigo' }
    ] },
    { id: 'Vehículo', nombre: 'Vehículo', icono: '🚚', prefijo: 'VEH', it: false, desc: 'Automóvil, pick-up, camión o moto', campos: [
      { k: 'estado_v', l: 'Estado', t: 'opc', o: ESTADOS_VEH },
      { k: 'taller_v', l: 'Taller donde está', t: 'texto', ph: 'Ej.: Taller JC' },
      { k: 'obs_v', l: 'Falla u observación actual', t: 'texto', ph: 'Ej.: Cambio de embrague' },
      { k: 'subtipo', l: 'Tipo', t: 'opc', o: ['Automóvil', 'Pick-up', 'Camión', 'Motocicleta', 'Maquinaria', 'Otro'] },
      MARCA, MODELO,
      { k: 'anio', l: 'Año', t: 'num' },
      { k: 'placa', l: 'Placa', t: 'texto' },
      { k: 'chasis', l: 'Número de chasis (VIN)', t: 'texto' },
      { k: 'motor', l: 'Número de motor', t: 'texto' },
      { k: 'color_v', l: 'Color', t: 'texto' },
      { k: 'combustible', l: 'Combustible', t: 'opc', o: ['Gasolina', 'Diésel', 'Híbrido', 'Eléctrico'] },
      { k: 'km', l: 'Kilometraje', t: 'num', u: 'km' },
      { k: 'seguro_vence', l: 'Seguro vence', t: 'fecha' },
      { k: 'matricula_vence', l: 'Matrícula / revisión vence', t: 'fecha' },
      { k: 'conductor', l: 'Conductor asignado', t: 'texto' }
    ] },
    { id: 'Otro', nombre: 'Otro', icono: '📦', prefijo: 'OTR', it: true, desc: 'Monitor, proyector, otro equipo', campos: [
      { k: 'subtipo', l: 'Qué es', t: 'texto', ph: 'Ej.: Monitor, proyector, escáner' },
      MARCA, MODELO, SERIE
    ] }
  ];
  // Campos comunes a todas las categorías (además de ubicación, responsable y fecha de compra)
  const COMUNES = [
    { k: 'costo', l: 'Costo de compra', t: 'num', u: 'L' },
    { k: 'garantia_vence', l: 'Garantía vence', t: 'fecha' }
  ];
  const cat = id => CATEGORIAS.find(c => c.id === id) || CATEGORIAS.find(c => c.id === 'Otro');
  const camposDe = id => [...cat(id).campos, ...COMUNES];

  // Deja solo los campos que existen en la categoría, con el formato correcto
  function limpiarFicha(tipo, f) {
    const out = {}; f = f && typeof f === 'object' ? f : {};
    for (const c of camposDe(tipo)) {
      let v = f[c.k]; if (v === undefined || v === null || v === '') continue;
      if (c.t === 'num') { v = Number(String(v).replace(',', '.')); if (!isFinite(v) || v < 0 || v > 1e9) continue; v = Math.round(v * 100) / 100; }
      else if (c.t === 'opc') { if (!c.o.includes(v)) continue; }
      else if (c.t === 'fecha') { if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v + 'T00:00:00Z')) || new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) !== v) continue; }
      else { v = String(v).trim().slice(0, 120); if (!v) continue; }
      out[c.k] = v;
    }
    return out;
  }
  // Observaciones de auditoría que salen solas de la ficha. Devuelve [{t: texto, n: 'alta'|'info'}]
  function observaciones(e, hoy) {
    const f = e.ficha || {}, o = [], venc = d => d && d < hoy;
    if (e.tipo === 'Computadora') {
      if (f.win_activado === 'No' && !/mac|linux/i.test(e.so || '')) o.push({ t: 'Windows sin activar', n: 'alta' });
      if (f.office_lic === 'Sin licencia') o.push({ t: 'Office sin licencia', n: 'alta' });
      if (f.antivirus === 'No tiene') o.push({ t: 'Sin antivirus', n: 'alta' });
      else if (f.antivirus !== 'Windows Defender' && venc(f.antivirus_vence)) o.push({ t: 'Antivirus vencido', n: 'alta' });
      if (f.respaldo === 'No') o.push({ t: 'Sin respaldo', n: 'alta' });
      if ((e.sw || []).some(s => /sin licencia/i.test(s))) o.push({ t: 'Software sin licencia', n: 'alta' });
      const win = !/mac|linux/i.test(e.so || '') && !/apple/i.test(f.marca || ''); // Windows activado solo aplica a Windows
      const faltan = ['procesador', 'ram', 'disco_gb', ...(win ? ['win_activado'] : []), 'antivirus'].filter(k => !f[k]);
      if (faltan.length) o.push({ t: 'Ficha incompleta', n: 'info' });
    }
    if (e.tipo === 'UPS' && f.bateria_fecha) {
      const tres = new Date(hoy + 'T12:00'); tres.setFullYear(tres.getFullYear() - 3);
      if (new Date(f.bateria_fecha + 'T12:00') < tres) o.push({ t: 'Batería de más de 3 años', n: 'alta' });
    }
    if (e.tipo === 'Vehículo') {
      if (venc(f.seguro_vence)) o.push({ t: 'Seguro vencido', n: 'alta' });
      if (venc(f.matricula_vence)) o.push({ t: 'Matrícula vencida', n: 'alta' });
    }
    if (venc(f.garantia_vence)) o.push({ t: 'Garantía vencida', n: 'info' });
    return o;
  }
  // Resumen de una línea para la tabla (ej.: «i5 · 8 GB · SSD 256 GB · Windows 11 Pro»)
  function resumen(e) {
    const f = e.ficha || {}, p = [];
    const mm = [f.marca, f.modelo].filter(Boolean).join(' ');
    if (e.tipo === 'Computadora') {
      if (f.procesador) p.push(f.procesador); if (f.ram) p.push(f.ram + ' GB RAM');
      if (f.disco_gb) p.push((f.disco_tipo ? f.disco_tipo.split(' ')[0] + ' ' : '') + f.disco_gb + ' GB'); if (e.so) p.push(e.so);
    } else if (e.tipo === 'Impresora') {
      if (f.subtipo) p.push(f.subtipo); if (f.color) p.push(f.color); if (f.funcion) p.push(/Multi/.test(f.funcion) ? 'Multifuncional' : 'Solo impresora');
    } else if (e.tipo === 'Vehículo') {
      if (f.estado_v) p.push(f.estado_v); if (f.placa) p.push('Placa ' + f.placa); if (f.anio) p.push(f.anio); if (f.km) p.push(Number(f.km).toLocaleString('es-HN') + ' km');
    } else if (e.tipo === 'UPS') { if (f.va) p.push(f.va + ' VA'); if (f.autonomia) p.push(f.autonomia + ' min'); }
    else if (e.tipo === 'Red') { if (f.proveedor) p.push(f.proveedor); if (f.velocidad) p.push(f.velocidad + ' Mbps'); }
    else if (e.tipo === 'Cámaras') { if (f.canales) p.push(f.canales + ' canales'); if (f.dias) p.push(f.dias + ' días'); }
    return [mm, ...p].filter(Boolean).join(' · ');
  }
  // Tipos de falla de un vehículo (se mandan al taller, no a PC Solution)
  const FALLAS_VEH = ['Motor', 'Frenos', 'Llantas', 'Sistema eléctrico', 'Suspensión', 'Carrocería', 'Mantenimiento', 'Otro'];
  const api = { ESTADOS_VEH, CATEGORIAS, COMUNES, FALLAS_VEH, cat, camposDe, limpiarFicha, observaciones, resumen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.AlimsaCat = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
