(function(){
'use strict';
// ---------- utilidades ----------
const $ = s=>document.querySelector(s);
const esc = s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const fmt = iso=>{ if(!iso) return '—'; const d=new Date(iso); return d.toLocaleDateString('es-HN',{day:'2-digit',month:'short',year:'numeric'})+' '+d.toLocaleTimeString('es-HN',{hour:'2-digit',minute:'2-digit'}); };
const fDia = iso=>{ if(!iso) return '—'; const d=new Date(iso.length===10?iso+'T12:00':iso); return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear(); };
const horas = (a,b)=>(new Date(b)-new Date(a))/36e5;
const dur = h=> h<48 ? Math.round(h)+' h' : (h/24).toFixed(1).replace('.0','')+' días';
const L = n=>'L '+Number(n||0).toLocaleString('es-HN');
const kb = n=> n<1024*1024 ? Math.max(1,Math.round(n/1024))+' KB' : (n/1024/1024).toFixed(1)+' MB';
const toKey = iso=>{const d=new Date(iso);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');};
const hoy = ()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const MES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const ADMIN=['asistente','gerente','auditor']; // ven los datos de TI (el auditor, en solo lectura)
const GESTION=['asistente','gerente']; // modifican los datos de TI de la empresa
const gestiona=()=>GESTION.includes(D.yo.rol);
const stClass = {'Nuevo':'s-nuevo','Orden emitida':'s-orden','En atención':'s-atencion','Resuelto':'s-resuelto','Cerrado':'s-cerrado','Anulado':'s-anulado'};
const pill = (t,cls)=>`<span class="pill ${cls}">${esc(t)}</span>`;
const prPill = p=>pill(p,'p-'+p.toLowerCase());
const stPill = s=>pill(s,stClass[s]||'');
const vehPill = ()=>pill('Vehículo · taller','p-baja');
const stPillK = k=>esVeh(k)&&k.estado==='En atención'?pill('En el taller',stClass['En atención']||''):stPill(k.estado);
const rgPill = r=>pill(r,{Alto:'p-alta',Medio:'p-media',Bajo:'p-baja'}[r]||'p-baja');

let D=null, tab=null, preEq=null, noLeidas=0, ver=null;
let filtro={estado:'abiertos',prio:'todas'}, filtroLog='todas', filtroBit='', filtroHz='todos';

const TABS = {
  asistente:[['casos','Bandeja de casos'],['reportar','Reportar falla'],['inventario','Inventario'],['reportes','Reportes'],['auto','Automatizaciones'],['panel','Panel'],['planacc','Plan de acción']],
  gerente:[['panel','Panel'],['casos','Casos'],['reportes','Reportes'],['planacc','Plan de acción'],['bitacora','Bitácora'],['auto','Automatizaciones'],['inventario','Inventario'],['usuarios','Usuarios']],
  // el auditor tiene su propio espacio (Auditoría) y consulta lo de TI de la empresa en solo lectura
  auditor:[['auditoria','Auditoría'],['panel','Panel'],['bitacora','Bitácora'],['casos','Casos'],['reportes','Reportes'],['inventario','Inventario'],['auto','Automatizaciones'],['usuarios','Usuarios']],
  personal:[['reportar','Reportar falla'],['mis','Mis reportes']],
  proveedor:[['asignados','Casos asignados'],['avisos','Avisos recibidos']]
};

// ---------- app instalable (PWA) y notificaciones push ----------
const esApp = ()=>matchMedia('(display-mode: standalone)').matches || navigator.standalone===true;
const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); // iPadOS se presenta como Mac
const esMac = /Macintosh/.test(navigator.userAgent) && !esIOS;
const esSafari = /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(navigator.userAgent);
const pushPosible = ()=>'serviceWorker' in navigator && 'PushManager' in window && window.isSecureContext;
let instalador=window.__bip||null, yaInstalada=false;
if('serviceWorker' in navigator && window.isSecureContext){
  navigator.serviceWorker.register('/sw.js').catch(()=>{});
  navigator.serviceWorker.addEventListener('message',e=>{ if(e.data&&e.data.abrir){ location.hash=e.data.abrir.replace(/^\/?#?/,''); } });
}
window.addEventListener('beforeinstallprompt',e=>{ e.preventDefault(); instalador=e; yaInstalada=false; if(D) render(); });
// ¿La app ya está instalada en este equipo? (Edge/Chrome; usa related_applications del manifiesto)
if(navigator.getInstalledRelatedApps) navigator.getInstalledRelatedApps().then(l=>{ if(l&&l.length&&!instalador){ yaInstalada=true; if(D) render(); } }).catch(()=>{});
window.addEventListener('appinstalled',()=>{ instalador=null; yaInstalada=true; toast('App instalada. Ábrela desde su ícono.'); if(D) render(); });
async function instalarApp(){
  if(instalador){ try{ await instalador.prompt(); const r=await instalador.userChoice; instalador=window.__bip=null; if(r.outcome!=='accepted') toast('Instalación cancelada'); render(); return; }catch{ instalador=window.__bip=null; } }
  if(yaInstalada){ toast(esMac?'La app ya está instalada: ábrela desde el Dock, el Launchpad o la carpeta Aplicaciones':'La app ya está instalada: ábrela desde su ícono en el menú Inicio o el escritorio'); return; }
  if(esMac){ abrirDrawer('Instalar la app en Mac', (esSafari
    ? '<ol style="margin:0;padding-left:20px;line-height:1.9"><li>En la barra de menú de Safari elige <b>Archivo</b> → <b>Agregar al Dock</b>.</li><li>Deja el nombre <b>Alimsa</b> y toca <b>Agregar</b>.</li><li>Abre <b>Alimsa</b> desde el Dock, el Launchpad o la carpeta <b>Aplicaciones</b>: se abre en su propia ventana, sin barra del navegador.</li></ol><p class="hint" style="margin-top:12px">Necesita macOS Sonoma (14) o más reciente. En versiones anteriores usa Chrome o Edge.</p>'
    : '<ol style="margin:0;padding-left:20px;line-height:1.9"><li>En <b>Chrome</b>: ícono de instalar en la barra de direcciones, o menú <b>⋮</b> → <b>Transmitir, guardar y compartir</b> → <b>Instalar página como app</b>.</li><li>En <b>Edge</b>: menú <b>…</b> → <b>Aplicaciones</b> → <b>Instalar este sitio como una aplicación</b>.</li><li>Abre <b>Alimsa</b> desde el Launchpad, el Dock o la carpeta <b>Aplicaciones de Chrome</b>.</li></ol><p class="hint" style="margin-top:12px">Firefox no permite instalar apps web en Mac.</p>')); return; }
  const pc=!/android|mobi/i.test(navigator.userAgent);
  abrirDrawer('Instalar la app', pc&&!esIOS
    ? '<p>El navegador todavía no ofreció la instalación automática. Hazlo así, una sola vez:</p><ol style="margin:0;padding-left:20px;line-height:1.9"><li>En <b>Edge</b>: menú <b>…</b> → <b>Aplicaciones</b> → <b>Instalar este sitio como una aplicación</b>.</li><li>En <b>Chrome</b>: ícono de instalar en la barra de direcciones, o menú <b>⋮</b> → <b>Transmitir, guardar y compartir</b> → <b>Instalar página como app</b>.</li><li>Abre <b>Alimsa</b> desde el menú Inicio o el escritorio.</li></ol>'
    : esIOS
    ? '<ol style="margin:0;padding-left:20px;line-height:1.9"><li>Abre esta página en <b>Safari</b>.</li><li>Toca el botón <b>Compartir</b> (cuadro con flecha hacia arriba).</li><li>Elige <b>Agregar a pantalla de inicio</b> y luego <b>Agregar</b>.</li><li>Abre <b>Alimsa</b> desde su ícono: se verá como una app, sin barra del navegador.</li></ol>'
    : '<ol style="margin:0;padding-left:20px;line-height:1.9"><li>Abre esta página en <b>Chrome</b> (Android) o <b>Edge/Chrome</b> (PC).</li><li>Toca el menú <b>⋮</b> (o <b>…</b> en Edge) y elige <b>Instalar app</b> o <b>Agregar a pantalla de inicio → Instalar</b>.</li><li>Abre <b>Alimsa</b> desde su ícono: se verá como una app, sin barra del navegador.</li></ol>'+
      '<p class="hint" style="margin-top:12px"><b>Para que el QR abra la app (Android):</b> instálala con <b>Chrome</b>. Luego mantén presionado el ícono de Alimsa → <b>Información de la app</b> → <b>Abrir de forma predeterminada</b> → activa <b>Abrir enlaces compatibles</b> y marca <b>alimsa.darielmencia.lat</b>.</p>'+
      (window.isSecureContext?'':'<p class="err" style="margin-top:12px">Esta conexión no es segura (HTTPS), por eso el teléfono no ofrece instalarla como app. Pide al administrador la dirección segura del programa.</p>'));
}
async function suscripcionActual(){ if(!pushPosible()) return null; const reg=await navigator.serviceWorker.ready; return reg.pushManager.getSubscription(); }
async function activarPush(){
  if(!pushPosible()){ toast(window.isSecureContext?'Este navegador no admite notificaciones':'Las notificaciones necesitan la dirección segura (HTTPS)'); return; }
  if(esIOS && !esApp()){ toast('En iPhone primero instala la app (Compartir → Agregar a pantalla de inicio) y actívalas desde ahí'); return; }
  const p=await Notification.requestPermission();
  if(p!=='granted'){ toast('Permiso denegado. Actívalo en los ajustes del teléfono para esta app.'); render(); return; }
  try{
    const {clave}=await api('/api/push/clave'); const reg=await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();
    if(!sub) sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(clave.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))});
    await hacer(()=>api('/api/push/suscribir',{body:sub.toJSON()}));
  }catch(e){ toast('No se pudieron activar: '+e.message); }
}
function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toast._t);toast._t=setTimeout(()=>t.hidden=true,4000);}

// ---------- comunicación con el servidor ----------
class NoAuth extends Error{}
async function api(url,opt={}){
  const r=await fetch(url,{method:opt.method||(opt.body?'POST':'GET'),headers:opt.body?{'Content-Type':'application/json'}:{},body:opt.body?JSON.stringify(opt.body):undefined,credentials:'same-origin'});
  if(r.status===401 && !opt.login){ D=null; vLogin(); throw new NoAuth('Sesión cerrada'); }
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(j.error||('Error '+r.status));
  return j;
}
async function cargar(){ D=await api('/api/datos'); ver=D.version; }
// Ejecuta una acción, muestra el mensaje y vuelve a cargar los datos
async function hacer(fn,despues){
  try{ const r=await fn(); if(r&&r.msg) toast(r.msg); await cargar(); render(); if(despues) despues(r); return r; }
  catch(e){ if(!(e instanceof NoAuth)) toast(e.message); }
}

// ---------- inicio y sesión ----------
async function iniciar(){
  try{
    // App recién abierta (no es una recarga): se cierra la sesión anterior y se pide iniciar sesión otra vez.
    // No se envía el celular, así que las notificaciones siguen llegando con la app cerrada.
    let nueva=true; try{ nueva=!sessionStorage.getItem('alimsa-abierta'); sessionStorage.setItem('alimsa-abierta','1'); }catch{ nueva=false; }
    if(nueva){ try{ await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',credentials:'same-origin'}); }catch{} }
    const yo=await api('/api/yo');
    if(yo.cambiar_clave) return vCambioObligatorio(yo);
    await cargar(); tab=TABS[D.yo.rol][0][0]; const porQR=ruta(); render(); pollStart();
    if(!porQR && !guiaVista()) setTimeout(abrirGuia,400);
  }catch(e){ if(!(e instanceof NoAuth)) $('#view').innerHTML=`<div class="err">No se pudo conectar con el servidor: ${esc(e.message)}</div>`; }
}
function vLogin(msg){
  $('#hdr').hidden=true; cerrar(); clearInterval(pollStart.t); const bn=$('#banner'); if(bn) bn.innerHTML='';
  $('#view').innerHTML=`<div class="login"><div class="card">
    <div class="brand"><div class="logo" aria-hidden="true">A</div><div><h1>Alimsa Soporte</h1><small>Gestión de fallas, equipos y auditoría</small></div></div>
    <form id="fLogin">
      ${msg?`<div class="err">${esc(msg)}</div>`:''}
      <label class="f">Usuario<small>Tu usuario o tu nombre, por ejemplo: Dariel Mencia</small><input name="usuario" autocomplete="username" autocapitalize="none" required autofocus></label>
      <label class="f">Contraseña<input name="clave" type="password" autocomplete="current-password" required></label>
      <button class="btn" type="submit">Entrar</button>
      <p class="hint">Si olvidaste tu contraseña, pide al asistente o al gerente que la restablezca.</p>
    </form>
    <div style="border-top:1px solid var(--line);margin-top:18px;padding-top:14px;text-align:center"><span class="hint">¿No tienes cuenta?</span> <button class="btn sm ghost" id="irReg" type="button">Crear cuenta</button></div>
    </div></div>`;
  $('#irReg').onclick=()=>vRegistro();
  $('#fLogin').onsubmit=async e=>{e.preventDefault(); const f=new FormData(e.target);
    try{ await api('/api/login',{body:{usuario:f.get('usuario'),clave:f.get('clave')},login:true}); iniciar(); }
    catch(err){ vLogin(err.message); }
  };
}
const normUsuario=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,'.').replace(/[^a-z0-9._-]/g,'').slice(0,30);
async function vRegistro(){
  let areas=[]; try{ areas=await api('/api/areas'); }catch{}
  $('#view').innerHTML=`<div class="login"><div class="card">
    <div class="brand"><div class="logo" aria-hidden="true">A</div><div><h1>Crear cuenta</h1><small>Alimsa Soporte</small></div></div>
    <form id="fReg">
      <div class="err" id="regErr" hidden></div>
      <label class="f">Nombre completo<input name="nombre" required maxlength="80" autocomplete="name" placeholder="Ej.: Dariel Mencia"></label>
      <label class="f">Usuario<small>Con este nombre vas a entrar. Minúsculas y sin espacios.</small><input name="usuario" required autocapitalize="none" autocomplete="username" placeholder="Ej.: dariel.mencia"></label>
      <label class="f">Área de trabajo<select name="area" required><option value="">Elige tu área</option>${areas.map(a=>`<option>${esc(a)}</option>`).join('')}</select></label>
      <label class="f">Contraseña<small>Mínimo 8 caracteres</small><input name="clave" type="password" minlength="8" required autocomplete="new-password"></label>
      <label class="f">Repite la contraseña<input name="rep" type="password" minlength="8" required autocomplete="new-password"></label>
      <button class="btn" type="submit">Enviar solicitud</button>
      <p class="hint">Tu cuenta quedará pendiente hasta que el gerente, el auditor o el asistente administrativo la aprueben y te asignen un rol. Así queda registrado quién autorizó cada acceso.</p>
      <button class="btn ghost" type="button" id="volverLogin">Volver a iniciar sesión</button>
    </form></div></div>`;
  const nom=$('[name=nombre]'), usr=$('[name=usuario]'); let tocado=false;
  usr.oninput=()=>{tocado=true;};
  nom.oninput=()=>{ if(!tocado) usr.value=normUsuario(nom.value); };
  usr.onblur=()=>{ usr.value=normUsuario(usr.value); };
  $('#volverLogin').onclick=()=>vLogin();
  $('#fReg').onsubmit=async e=>{e.preventDefault(); const f=new FormData(e.target); const er=$('#regErr');
    if(f.get('clave')!==f.get('rep')){er.textContent='Las contraseñas no coinciden';er.hidden=false;return;}
    try{ const r=await api('/api/registro',{body:{nombre:f.get('nombre'),usuario:f.get('usuario'),area:f.get('area'),clave:f.get('clave')},login:true});
      $('#view').innerHTML=`<div class="login"><div class="card"><h2 style="margin-top:0">Solicitud enviada</h2><div class="okbox">${esc(r.msg)}</div>
        <p class="hint" style="margin-top:12px">Tu usuario es <b class="code">${esc(f.get('usuario'))}</b>.</p><div style="margin-top:14px"><button class="btn" id="aLogin" type="button">Ir a iniciar sesión</button></div></div></div>`;
      $('#aLogin').onclick=()=>vLogin();
    }catch(err){ er.textContent=err.message; er.hidden=false; }
  };
}
function vCambioObligatorio(yo){
  $('#hdr').hidden=true;
  $('#view').innerHTML=`<div class="login"><div class="card">
    <h2 style="margin-top:0">Hola, ${esc(yo.nombre)}</h2>
    <p class="sub">Por seguridad, cambia la contraseña inicial antes de continuar. Usa al menos 8 caracteres y no la compartas.</p>
    <form id="fCl" class="stack">
      <div class="err" id="clErr" hidden></div>
      <label class="f">Contraseña actual<input name="actual" type="password" autocomplete="current-password" required></label>
      <label class="f">Nueva contraseña<input name="nueva" type="password" minlength="8" autocomplete="new-password" required></label>
      <label class="f">Repite la nueva contraseña<input name="rep" type="password" minlength="8" autocomplete="new-password" required></label>
      <button class="btn" type="submit">Guardar y entrar</button>
      <button class="btn ghost" type="button" id="clSalir">Salir</button>
    </form></div></div>`;
  $('#clSalir').onclick=salir;
  $('#fCl').onsubmit=async e=>{e.preventDefault(); const f=new FormData(e.target); const er=$('#clErr');
    if(f.get('nueva')!==f.get('rep')){er.textContent='Las contraseñas nuevas no coinciden';er.hidden=false;return;}
    try{ await api('/api/yo/clave',{body:{actual:f.get('actual'),nueva:f.get('nueva')}}); toast('Contraseña actualizada'); iniciar(); }
    catch(err){ er.textContent=err.message; er.hidden=false; }
  };
}
async function salir(){ if(guia){ const g=$('#guia'); if(g) g.remove(); guia=null; } let endpoint=null; try{ const s=await suscripcionActual(); endpoint=s&&s.endpoint; }catch{}
  try{ await api('/api/logout',{body:{endpoint}}); }catch{} D=null; const b=$('#banner'); if(b) b.innerHTML=''; vLogin(); }

// ---------- avisos (campana + celular) ----------
function pollStart(){
  clearInterval(pollStart.t);
  const tick=async()=>{
    try{
      const n=await api('/api/notif');
      if(n.noLeidas>noLeidas && n.lista[0] && !n.lista[0].leida){ toast('Nuevo aviso: '+n.lista[0].texto); }
      noLeidas=n.noLeidas; pintarCampana();
      const ocupado=document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      if(n.version!==ver && !ocupado && $('#drawer').hidden && !['informe','infinal','etiquetas','bitacora','cuenta'].includes(tab)){ await cargar(); render(); }
    }catch{}
  };
  tick(); pollStart.t=setInterval(tick,30000);
}
function pintarCampana(){ const b=$('#bellN'); if(!b) return; b.textContent=noLeidas>99?'99+':noLeidas; b.hidden=!noLeidas; }
async function abrirAvisos(){
  try{
    const n=await api('/api/notif');
    abrirDrawer('Avisos', `<p class="hint">Los últimos 50 avisos que el sistema te envió.</p>
      <div>${n.lista.map(a=>`<div class="notif ${a.leida?'':'nueva'}"><time>${fmt(a.fecha)} · ${esc(a.regla)}</time>${esc(a.texto)}${a.caso?` <a href="#" data-caso="${esc(a.caso)}">Ver ${esc(a.caso)}</a>`:''}</div>`).join('')||'<p class="empty">Todavía no tienes avisos.</p>'}</div>`,
      v=>v.querySelectorAll('[data-caso]').forEach(a=>a.onclick=e=>{e.preventDefault(); abrirCaso(a.dataset.caso);}));
    if(n.noLeidas){ await api('/api/notif/leer',{body:{}}); noLeidas=0; pintarCampana(); }
  }catch(e){ if(!(e instanceof NoAuth)) toast(e.message); }
}


// ---------- guía para quienes usan la app por primera vez ----------
const GUIA_VER='v3'; // v3: perfiles separados (empresa y auditor)
const guiaVista=()=>{ try{ return localStorage.getItem('alimsa-guia-'+GUIA_VER+'-'+D.yo.id)==='1'; }catch{ return true; } };
const guiaMarcar=()=>{ try{ localStorage.setItem('alimsa-guia-'+GUIA_VER+'-'+D.yo.id,'1'); }catch{} };
function pasosGuia(){
  const rol=D.yo.rol, nom=D.yo.nombre.split(' ')[0], tiene=t=>TABS[rol].some(x=>x[0]===t);
  const P={
    bienvenida:{t:'Bienvenido, '+nom,x:'<b>Alimsa Soporte</b> sirve para reportar las fallas de los equipos de la oficina, seguirlas hasta que se resuelvan y llevar el control de la auditoría informática.<br><br>Esta guía te muestra en un minuto lo que te toca hacer como <b>'+D.roles[rol]+'</b>. Puedes saltarla y volver a verla cuando quieras.'},
    reportar:{tab:'reportar',t:'Reportar una falla',x:'Elige el <b>equipo</b>, el <b>tipo de falla</b> y describe qué pasa. La <b>prioridad se calcula sola</b> y el asistente administrativo recibe el aviso al instante.<br><br><b>Atajo:</b> escanea con la cámara del celular la <b>etiqueta QR</b> pegada en el equipo: se abre este formulario con el equipo ya elegido.'},
    mis:{tab:'mis',t:'Mis reportes',x:'Aquí sigues tus fallas: <b>Nuevo → Orden emitida → En atención → Resuelto → Cerrado</b>.<br><br>Cuando el proveedor la marque como resuelta te llega un aviso: entra y <b>confirma si ya funciona</b> o indica que <b>sigue fallando</b>. Si no respondes en 72 horas, el caso se cierra solo.'},
    casosAsis:{tab:'casos',t:'Bandeja de casos',x:'Todas las fallas reportadas. Abre un caso para <b>emitir la orden de compra</b> a PC Solution (la recibe al instante), ver su historial y <b>adjuntar evidencias</b>.<br><br>El color del tiempo te dice si va dentro del plazo acordado. Si se vence, el sistema avisa solo a gerencia.'},
    casosVer:{tab:'casos',t:'Casos',x:'Todas las fallas con su estado, prioridad, tiempos y costo. Abre un caso para ver su historial completo y sus evidencias.'+(rol==='gerente'?' Puedes <b>anular</b> un caso indicando el motivo (no se borra: queda registrado).':'')},
    reportarAdm:{tab:'reportar',t:'Reportar una falla',x:'Tú también puedes reportar fallas. Escaneando la <b>etiqueta QR</b> del equipo con el celular, el formulario se abre con el equipo ya elegido.'},
    inventario:{tab:'inventario',t:'Inventario por categorías',x:'Cada equipo con su <b>ficha técnica</b> según lo que es: computadoras (procesador, RAM, disco, Windows, Office, antivirus), impresoras, cámaras, red, UPS, teléfonos y vehículos. Toca un equipo para ver su ficha y su historial de fallas.'+(ADMIN.includes(rol)?'<br><br>Al <b>Agregar equipo</b> primero eliges qué es y solo se piden los datos que aplican. Las <b>observaciones</b> (Windows sin activar, sin antivirus, seguro vencido…) salen solas. Con <b>Etiquetas QR</b> imprimes una etiqueta para cada equipo.':'')},
    comoEquipo:{tab:'inventario',foco:'#nuevoEq',t:'Cómo agregar un equipo',x:'1. Toca <b>Agregar equipo</b>.<br>2. Responde <b>¿Qué equipo es?</b>: computadora, impresora, cámaras, red, UPS, teléfono, vehículo u otro.<br>3. Llena la ficha: solo aparecen los datos de esa categoría y el código se sugiere solo (PC-06, IMP-02…).<br>4. Toca <b>Guardar</b>.<br><br>Para cambiar algo, toca <b>Editar</b> en la fila del equipo. Con <b>Etiquetas QR</b> imprimes su etiqueta para pegarla en el equipo.'},
    comoHallazgo:{tab:'auditoria',sub:'hallazgos',foco:'#nuevoHz',t:'Cómo agregar un hallazgo',x:'1. Toca <b>Nuevo hallazgo</b>.<br>2. Escribe el hallazgo, su dominio <b>COBIT</b>, el riesgo, la condición, el criterio, la causa, el efecto y la solución.<br>3. Indica el <b>responsable</b> y la <b>fecha límite</b>, y toca <b>Guardar</b>.<br><br>Cuando se resuelva: toca el hallazgo, <b>adjunta la evidencia</b> (foto, acta, factura) y activa el interruptor <b>Cumple</b>.'},
    comoUsuario:{tab:'usuarios',foco:'#nuevoU',t:'Cómo agregar un usuario',x:'1. Toca <b>Nuevo usuario</b>.<br>2. Escribe el <b>nombre completo</b>: el usuario se arma solo (ej.: dariel.mencia).<br>3. Elige el <b>rol</b> y el <b>área</b>, y pon una contraseña inicial de al menos 8 caracteres.<br>4. Toca <b>Guardar</b>. La persona deberá cambiar la contraseña la primera vez que entre.<br><br>Si alguien pidió cuenta desde «Crear cuenta», aparece arriba para <b>Aprobar</b> o <b>Rechazar</b>.'},
    reportes:{tab:'reportes',t:'Reportes de tickets',x:'Indicadores de los casos por período: cuántos llegan, cuánto tardan, <b>cumplimiento del tiempo acordado</b> por prioridad, tipo de falla, equipos con más tickets, quién reporta y gasto.<br><br>Fíltralo por fechas, categoría o prioridad y usa <b>Imprimir o guardar PDF</b> para entregarlo.'},
    auto:{tab:'auto',t:'Automatizaciones',x:'El sistema revisa todo <b>cada minuto</b> y avisa solo: plazos por vencer, escalamientos a gerencia, confirmaciones, reporte mensual, respaldos y hallazgos vencidos. Aquí ves cada regla y la lista de avisos enviados.'},
    panel:{tab:'panel',t:'Panel (dashboard)',x:'El tablero de la gerencia: indicadores principales y gráficos de los últimos 12 meses (tickets, <b>resueltos a tiempo</b> y gasto), equipos con más fallas, hallazgos por riesgo, inventario y desempeño de PC Solution.<br><br>Pasa el mouse o toca una barra o un punto para ver el detalle.'},
    auditoria:{tab:'auditoria',sub:'resumen',t:'Auditoría',x:'El programa completo, de arriba abajo: <b>Resumen ejecutivo</b>, <b>Planificación y alcance</b>, <b>Matriz de controles</b> (con el <b>índice de sustento</b>), <b>Evaluación funcional y técnica</b> con su conclusión, <b>Seguridad ISO/IEC 27001</b>, <b>Hallazgos</b>, <b>Matriz de riesgos</b> (mapa de calor), <b>Plan de acción</b> y <b>Dictamen final</b>, que arma el informe final en PDF.<br><br>En <b>Hallazgos</b> va cada hallazgo con su dominio <b>COBIT</b>, condición, criterio, causa, efecto, responsable y fecha límite.<br><br>Adjunta la <b>evidencia</b> (se guarda con su huella SHA-256) y marca <b>Cumple</b> cuando se resuelva. El botón <b>Informe de auditoría</b> arma el informe listo para imprimir o guardar en PDF, y <b>Exportar a Excel</b> descarga la tabla.'},
    bitacora:{tab:'bitacora',t:'Bitácora',x:'El registro de <b>todo lo que se hace</b> en el programa: quién, qué, cuándo y desde dónde. Nadie puede editarla.<br><br>El botón <b>Verificar integridad</b> comprueba que ningún registro fue alterado: cada uno está encadenado al anterior.'},
    planacc:{tab:'planacc',t:'Plan de acción',x:'Las acciones que el <b>auditor</b> recomendó para corregir cada hallazgo, con su responsable y su plazo. Toca una acción para <b>avanzar su estado</b> y anotar la evidencia; el auditor la verifica y la cierra.<br><br>Cuando el auditor emita el dictamen, aquí aparece el botón del <b>informe final</b>.'},
    soloLectura:{t:'Lo de TI, en solo lectura',x:'Como auditor ves los <b>casos</b>, el <b>inventario</b>, los <b>reportes</b>, las <b>automatizaciones</b> y los <b>usuarios</b> de Alimsa para obtener evidencia, pero <b>no los modificas</b>: eso le toca a la empresa. Así quedan separadas la gestión de TI y la auditoría.'},
    usuarios:{tab:'usuarios',t:'Usuarios',x:'Aquí <b>apruebas las cuentas</b> que la gente pide desde «Crear cuenta», creas usuarios, cambias su rol, restableces contraseñas o desactivas a quien ya no trabaja. Cada persona entra con su propio nombre, así la bitácora sabe quién hizo cada cosa.'},
    asignados:{tab:'asignados',t:'Casos asignados',x:'Aquí llegan las <b>órdenes de compra</b> de Alimsa. En cada caso:<br>1. <b>Inicia la atención</b>: visita o AnyDesk (en ese caso, escribe quién de Alimsa lo autorizó).<br>2. Al terminar, márcalo como <b>Resuelto</b> y describe la solución.<br><br>El tiempo acordado se cuenta desde el reporte; el sistema te recuerda cuando va por la mitad.'},
    avisos:{tab:'avisos',t:'Avisos recibidos',x:'La lista de todos los avisos que el sistema te ha enviado: órdenes nuevas, recordatorios de plazo y casos que siguen fallando.'},
    campana:{foco:'#bell',t:'Tus avisos',x:'La <b>campana</b> muestra tus avisos nuevos. Toca un aviso para abrir el caso.<br><br>Si instalas la app y activas las notificaciones, también te llegan al celular aunque la app esté cerrada.'},
    cuenta:{foco:'#miCuenta',t:'Mi cuenta',x:'En <b>Mi cuenta</b> puedes:<br>• <b>Instalar la app</b> en el celular o la computadora.<br>• <b>Activar las notificaciones</b> y enviarte una prueba.<br>• <b>Cambiar tu contraseña</b>.'},
    fin:{foco:'#guiaBtn',t:'¡Listo!',x:'Ya conoces lo principal. Si necesitas repasar, toca el botón <b>Guía</b> de arriba cuando quieras.'}
  };
  const orden={
    personal:['bienvenida','reportar','mis','campana','cuenta','fin'],
    asistente:['bienvenida','casosAsis','reportarAdm','inventario','comoEquipo','reportes','auto','planacc','campana','cuenta','fin'],
    gerente:['bienvenida','panel','casosVer','reportes','planacc','bitacora','auto','usuarios','comoUsuario','campana','cuenta','fin'],
    auditor:['bienvenida','auditoria','comoHallazgo','soloLectura','panel','bitacora','casosVer','reportes','inventario','campana','cuenta','fin'],
    proveedor:['bienvenida','asignados','avisos','campana','cuenta','fin']
  }[rol]||['bienvenida','campana','cuenta','fin'];
  return orden.map(k=>P[k]).filter(p=>!p.tab||tiene(p.tab));
}
let guia=null; // {pasos, i, tabAntes}
function abrirGuia(){ cerrar(); guia={pasos:pasosGuia(),i:0,tabAntes:tab}; pintarGuia(); }
function cerrarGuia(fin){
  guiaMarcar(); const g=$('#guia'); if(g) g.remove(); document.removeEventListener('keydown',teclaGuia);
  const antes=guia&&guia.tabAntes; guia=null; quitarFoco();
  if(antes&&!fin){ tab=antes; render(); } else render();
}
function teclaGuia(e){ if(!guia) return; if(e.key==='Escape') cerrarGuia(); else if(e.key==='ArrowRight') moverGuia(1); else if(e.key==='ArrowLeft') moverGuia(-1); }
function moverGuia(d){ const n=guia.i+d; if(n<0) return; if(n>=guia.pasos.length) return cerrarGuia(true); guia.i=n; pintarGuia(); }
function quitarFoco(){ document.querySelectorAll('.guia-foco').forEach(e=>e.classList.remove('guia-foco')); }
function focoGuia(){
  quitarFoco(); if(!guia) return; const p=guia.pasos[guia.i];
  const el=p.foco?$(p.foco):(p.tab?$('#tabs [data-tab="'+p.tab+'"]'):null);
  if(el){ el.classList.add('guia-foco'); el.scrollIntoView({block:'nearest',inline:'center'}); }
}
function pintarGuia(){
  const p=guia.pasos[guia.i], n=guia.pasos.length, ult=guia.i===n-1;
  if(p.tab&&(tab!==p.tab||(p.sub&&subAud!==p.sub))){ tab=p.tab; if(p.sub) subAud=p.sub; render(); window.scrollTo(0,0); }
  let g=$('#guia');
  if(!g){ g=document.createElement('section'); g.id='guia'; g.setAttribute('role','dialog'); g.setAttribute('aria-modal','false'); g.setAttribute('aria-labelledby','guiaT'); document.body.appendChild(g); document.addEventListener('keydown',teclaGuia); }
  g.innerHTML=`<div class="guia-top"><span class="guia-paso">Paso ${guia.i+1} de ${n}</span><button type="button" class="guia-x" id="guiaSaltar" aria-label="Cerrar la guía">Saltar guía</button></div>
    <h3 id="guiaT">${esc(p.t)}</h3><div class="guia-txt">${p.x}</div>
    <div class="guia-puntos" aria-hidden="true">${guia.pasos.map((_,i)=>`<span class="${i===guia.i?'on':''}"></span>`).join('')}</div>
    <div class="guia-bot">${guia.i?'<button type="button" class="btn sm ghost" id="guiaAnt">Anterior</button>':'<span></span>'}<button type="button" class="btn sm" id="guiaSig">${ult?'Terminar':'Siguiente'}</button></div>`;
  $('#guiaSaltar').onclick=()=>cerrarGuia(); $('#guiaSig').onclick=()=>moverGuia(1); const a=$('#guiaAnt'); if(a) a.onclick=()=>moverGuia(-1);
  $('#guiaSig').focus({preventScroll:true});
  focoGuia();
}

// ---------- estructura ----------
function render(){
  if(!D) return;
  const h=$('#hdr'); h.hidden=false;
  h.innerHTML=`<div class="topin"><div class="brandrow">
    <div class="brand"><div class="logo" aria-hidden="true">A</div><div><h1>Alimsa Soporte</h1><small>Gestión de fallas, equipos y auditoría</small></div></div>
    <div class="userbox">
      <div class="who"><b>${esc(D.yo.nombre)}</b>${esc(D.roles[D.yo.rol])}${D.yo.area?' · '+esc(D.yo.area):''}</div>
      <button class="bell" id="bell" type="button" aria-label="Avisos"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg><span class="badge" id="bellN" hidden></span></button>
      <button class="btn sm ghost" id="guiaBtn" type="button" title="Ver la guía de uso">Guía</button>
      <button class="btn sm ghost" id="miCuenta" type="button">Mi cuenta</button>
      <button class="btn sm ghost" id="salir" type="button">Salir</button>
    </div></div>
    <nav class="tabs" role="tablist" id="tabs">${TABS[D.yo.rol].map(([k,n])=>`<button role="tab" type="button" aria-selected="${k===tab||(['informe','infinal'].includes(tab)&&(k==='auditoria'||k==='planacc'))||(tab==='etiquetas'&&k==='inventario')||(tab==='infveh'&&k==='casos')}" data-tab="${k}">${n}</button>`).join('')}</nav></div>`;
  h.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render();window.scrollTo(0,0);});
  $('#bell').onclick=abrirAvisos; $('#miCuenta').onclick=()=>{tab='cuenta';render();}; $('#salir').onclick=salir; $('#guiaBtn').onclick=abrirGuia;
  pintarCampana();
  pintarBanner();
  const v=$('#view');
  ({panel:vPanel,casos:vCasos,reportar:vReportar,inventario:vInventario,reportes:vReportes,mis:vMis,asignados:vAsignados,auto:vAuto,avisos:vAvisos,
    auditoria:vAuditoria,planacc:vPlanAcc,informe:vInforme,infinal:vInfFinal,etiquetas:vEtiquetas,infveh:vInfVeh,bitacora:vBitacora,usuarios:vUsuarios,cuenta:vCuenta}[tab]||vPanel)(v);
  if(guia) focoGuia();
}
async function pintarBanner(){
  let b=$('#banner'); if(!b){ b=document.createElement('div'); b.id='banner'; $('#main').prepend(b); }
  let html='';
  if(!esApp()&&yaInstalada) html=`<div class="demo"><span>La app ya está instalada en este equipo: ábrela desde su ícono (menú Inicio o escritorio) para usarla sin el navegador.</span></div>`;
  else if(!esApp()) html=`<div class="demo" style="justify-content:space-between"><span>Usa Alimsa Soporte como app: se abre a pantalla completa, sin barra del navegador.</span><button class="btn sm" id="bInst" type="button">Instalar app</button></div>`;
  else if(pushPosible() && Notification.permission==='default') html=`<div class="demo" style="justify-content:space-between"><span>Activa las notificaciones para recibir los avisos aunque la app esté cerrada.</span><button class="btn sm" id="bPush" type="button">Activar notificaciones</button></div>`;
  b.innerHTML=html;
  const i=$('#bInst'); if(i) i.onclick=instalarApp;
  const p=$('#bPush'); if(p) p.onclick=activarPush;
}
function abrirDrawer(titulo,html,bind){
  const d=$('#drawer'); d.hidden=false;
  d.innerHTML=`<div class="overlay" id="ov"><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dt">
    <div class="hd"><h3 id="dt">${titulo}</h3><button class="x" id="cerrar" type="button" aria-label="Cerrar">×</button></div>${html}</aside></div>`;
  $('#cerrar').onclick=cerrar; $('#ov').onclick=ev=>{if(ev.target.id==='ov')cerrar();};
  document.onkeydown=ev=>{if(ev.key==='Escape')cerrar();};
  if(bind) bind(d);
  $('#cerrar').focus();
}
function cerrar(){const d=$('#drawer'); d.hidden=true; d.innerHTML=''; document.onkeydown=null;}

// ---------- evidencias ----------
function listaEvid(evs){
  if(!evs||!evs.length) return '<p class="hint">Sin evidencias adjuntas.</p>';
  return `<ul class="evlist">${evs.map(e=>`<li><a href="/api/evidencias/${e.id}" target="_blank" rel="noopener">${esc(e.nombre)}</a><small>${kb(e.tam)} · ${esc(e.subido_por)} · ${fmt(e.fecha)}</small><span class="mono" title="Huella SHA-256 para comprobar que el archivo no cambió">SHA-256 ${esc(e.sha256.slice(0,16))}…</span></li>`).join('')}</ul>`;
}
function formEvid(id){
  return `<label class="f">Adjuntar evidencia<small>Foto, PDF o documento, máximo 10 MB. Queda registrado quién la subió y cuándo.</small>
    <input type="file" id="${id}" accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt,.csv"></label>`;
}
async function subir(input,destino,despues){
  const f=input.files[0]; if(!f) return;
  if(f.size>10*1024*1024){toast('El archivo supera 10 MB');input.value='';return;}
  input.disabled=true; toast('Subiendo '+f.name+'…');
  const datos=await new Promise((ok,mal)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]||'');r.onerror=mal;r.readAsDataURL(f);});
  await hacer(()=>api('/api/evidencias',{body:{...destino,nombre:f.name,tipo:f.type||'application/octet-stream',datos}}),despues);
}

// ---------- gráficos del panel (SVG, una serie por gráfico, detalle al pasar el mouse) ----------
const GW=380;
const barPath=(x,y,w,h)=>{const r=Math.min(4,w/2,h); return `M${x} ${y+h}V${y+r}Q${x} ${y} ${x+r} ${y}H${x+w-r}Q${x+w} ${y} ${x+w} ${y+r}V${y+h}Z`;};
function grafBarras(datos,{alto=170,fmtV=v=>String(v),etq='todas',nombre=''}={}){
  const H=alto,ml=4,mr=4,mt=18,mb=22,n=datos.length,max=Math.max(1,...datos.map(d=>d.v));
  const bw=(GW-ml-mr)/n, gap=Math.max(2,Math.min(10,bw*0.28)), Y=v=>mt+(H-mt-mb)*(1-v/max);
  const conEtq=(d,i)=>d.v&&(etq==='todas'||(etq==='sel'&&(d.v===max||i===n-1)));
  return `<svg class="graf" viewBox="0 0 ${GW} ${H}" role="img" aria-label="${esc(nombre)}">
    <line class="g-eje" x1="${ml}" x2="${GW-mr}" y1="${H-mb}" y2="${H-mb}"/>
    ${datos.map((d,i)=>{const x=ml+i*bw+gap/2,w=bw-gap,h=(H-mb)-Y(d.v); return `<g class="g-pt"><title>${esc(d.tip||d.l+': '+fmtV(d.v))}</title>
      <rect class="g-hit" x="${ml+i*bw}" y="0" width="${bw}" height="${H}"/>${d.v?`<path class="g-bar" d="${barPath(x,Y(d.v),w,h)}"/>`:''}
      ${conEtq(d,i)?`<text class="g-val" x="${x+w/2}" y="${Y(d.v)-5}" text-anchor="middle">${esc(fmtV(d.v))}</text>`:''}
      <text class="g-lab" x="${x+w/2}" y="${H-6}" text-anchor="middle">${esc(d.l)}</text></g>`;}).join('')}
  </svg>`;
}
// Línea de 0 a 100 %; los meses sin datos quedan en blanco (no se inventa un valor)
function grafLinea(datos,{alto=170,nombre=''}={}){
  const H=alto,ml=30,mr=8,mt=14,mb=22,n=datos.length,step=(GW-ml-mr)/Math.max(1,n-1);
  const X=i=>ml+i*step, Y=v=>mt+(H-mt-mb)*(1-v/100);
  let d='', pluma=false; datos.forEach((p,i)=>{ if(p.v==null){pluma=false;return;} d+=(pluma?'L':'M')+X(i).toFixed(1)+' '+Y(p.v).toFixed(1); pluma=true; });
  return `<svg class="graf" viewBox="0 0 ${GW} ${H}" role="img" aria-label="${esc(nombre)}">
    ${[0,50,100].map(v=>`<line class="g-grid" x1="${ml}" x2="${GW-mr}" y1="${Y(v)}" y2="${Y(v)}"/><text class="g-lab" x="${ml-6}" y="${Y(v)+4}" text-anchor="end">${v} %</text>`).join('')}
    <path class="g-line" d="${d}"/>
    ${datos.map((p,i)=>`<g class="g-pt"><title>${esc(p.tip)}</title><rect class="g-hit" x="${X(i)-step/2}" y="0" width="${step}" height="${H}"/>
      ${p.v==null?'':`<circle class="g-dot" cx="${X(i)}" cy="${Y(p.v)}" r="4"/>`}
      ${i%2===(n-1)%2?`<text class="g-lab" x="${X(i)}" y="${H-6}" text-anchor="middle">${esc(p.l)}</text>`:''}</g>`).join('')}
  </svg>`;
}

// ---------- Panel (dashboard para la gerencia) ----------
// Fallas de vehículos: van al taller, no a PC Solution, y no cuentan en los indicadores de TI
const esVeh=k=>k.ambito==='veh';
function vigentes(){ return D.casos.filter(k=>k.estado!=='Anulado'&&!esVeh(k)); }
function slaInfo(k){
  if(esVeh(k)){ if(k.estado==='Anulado'||(k.estado==='Cerrado'&&!k.resuelto)) return {h:0,dentro:true,txt:'—',cls:''};
    const h=horas(k.fecha,k.resuelto||new Date()); return {h,dentro:true,txt:dur(h)+(k.resuelto?'':' en curso'),cls:''}; }
  const lim=D.sla[k.prioridad];
  if(k.resuelto){const h=horas(k.fecha,k.resuelto);return {h,dentro:h<=lim,txt:dur(h),cls:h<=lim?'sla-ok':'sla-bad'};}
  if(['Cerrado','Anulado'].includes(k.estado)) return {h:0,dentro:true,txt:'—',cls:''};
  const h=horas(k.fecha,new Date());
  return {h,dentro:h<=lim,abierto:true,txt:dur(h)+(h>lim?' (vencido)':''),cls:h>lim?'sla-bad':'sla-run'};
}
const eqName = id=>{const e=D.equipos.find(x=>x.id===id);return e?e.nombre:id;};
function resumenHz(){
  const hz=D.hallazgos||[]; const ok=hz.filter(h=>h.cumple).length;
  const venc=hz.filter(h=>!h.cumple&&h.limite&&h.limite<hoy());
  return {hz,ok,venc,pct:hz.length?Math.round(ok/hz.length*100):0};
}
function vPanel(v){
  const ahora=new Date(); const casos=vigentes();
  const resueltos=casos.filter(k=>k.resuelto); const abiertos=casos.filter(k=>!k.resuelto&&k.estado!=='Cerrado');
  const prom=resueltos.reduce((s,k)=>s+horas(k.fecha,k.resuelto),0)/Math.max(1,resueltos.length);
  const dentro=resueltos.filter(k=>slaInfo(k).dentro).length;
  const anio=ahora.getFullYear();
  const gasto=casos.filter(k=>new Date(k.fecha).getFullYear()===anio).reduce((s,k)=>s+(k.monto||0),0);
  const pcs=casos.filter(k=>k.orden); const pcsR=pcs.filter(k=>k.resuelto);
  const promPC=pcsR.reduce((s,k)=>s+horas(k.fecha,k.resuelto),0)/Math.max(1,pcsR.length);
  // últimos 12 meses
  const mk=[]; for(let i=11;i>=0;i--) mk.push(new Date(anio,ahora.getMonth()-i,1));
  const nomMes=d=>MES[d.getMonth()].slice(0,3), mesLargo=d=>MES[d.getMonth()]+' '+d.getFullYear();
  const delMesK=d=>casos.filter(k=>toKey(k.fecha)===toKey(d));
  const serieTickets=mk.map(d=>{const l=delMesK(d); return {l:nomMes(d),v:l.length,tip:`${mesLargo(d)}: ${l.length} ticket${l.length===1?'':'s'}`};});
  const serieGasto=mk.map(d=>{const l=delMesK(d), g=l.reduce((s,k)=>s+(k.monto||0),0); return {l:nomMes(d),v:g,tip:`${mesLargo(d)}: ${L(g)} en ${l.filter(k=>k.orden).length} órdenes`};});
  const serieSLA=mk.map(d=>{const l=resueltos.filter(k=>toKey(k.resuelto)===toKey(d)), a=l.filter(k=>slaInfo(k).dentro).length;
    return {l:nomMes(d),v:l.length?Math.round(a/l.length*100):null,tip:l.length?`${mesLargo(d)}: ${a} de ${l.length} resueltos a tiempo (${Math.round(a/l.length*100)} %)`:`${mesLargo(d)}: sin casos resueltos`};});
  const porEq={}; casos.forEach(k=>porEq[k.equipo]=(porEq[k.equipo]||0)+1);
  const top=Object.entries(porEq).sort((a,b)=>b[1]-a[1]).slice(0,5); const tmax=top.length?top[0][1]:1;
  const mesKey=toKey(ahora); const delMes=(D.avisos||[]).filter(a=>toKey(a.fecha)===mesKey); const cnt=id=>delMes.filter(a=>a.regla===id).length;
  const R=resumenHz();
  const activos=D.equipos.filter(e=>e.activo), conObs=activos.filter(e=>CAT.observaciones(e,hoy()).some(o=>o.n==='alta'));
  const porCat=CAT.CATEGORIAS.map(c=>({c,n:activos.filter(e=>e.tipo===c.id).length})).filter(x=>x.n); const cmax=Math.max(1,...porCat.map(x=>x.n));
  const riesgos=['Alto','Medio','Bajo'].map(r=>{const l=R.hz.filter(h=>h.riesgo===r); return {r,ok:l.filter(h=>h.cumple).length,n:l.length};}).filter(x=>x.n);
  v.innerHTML=`<h2>Panel de soporte</h2>
  <p class="sub">Tablero para la gerencia con datos reales al ${fmt(ahora.toISOString())}. Pasa el mouse (o toca) sobre las barras y puntos para ver el detalle. El día 1 de cada mes el gerente y el auditor reciben el reporte mensual.</p>
  <div class="grid kpis panel-kpis">
    <div class="card kpi"><div class="lab">Casos abiertos</div><div class="val">${abiertos.length}</div><div class="note ${abiertos.some(k=>slaInfo(k).h>D.sla[k.prioridad])?'sla-bad':''}">${abiertos.filter(k=>slaInfo(k).h>D.sla[k.prioridad]).length} fuera del tiempo acordado</div></div>
    <div class="card kpi"><div class="lab">Tiempo promedio de solución</div><div class="val">${resueltos.length?dur(prom):'—'}</div><div class="note">Meta: ${D.sla.Alta} a ${D.sla.Baja} h según prioridad</div></div>
    <div class="card kpi"><div class="lab">Resueltos a tiempo</div><div class="val">${resueltos.length?Math.round(dentro/resueltos.length*100)+' %':'—'}</div><div class="note">${dentro} de ${resueltos.length} casos resueltos</div></div>
    <div class="card kpi"><div class="lab">Gasto en soporte ${anio}</div><div class="val">${L(gasto)}</div><div class="note">Suma de órdenes de compra</div></div>
    <div class="card kpi"><div class="lab">Hallazgos cumplidos</div><div class="val">${R.pct} %</div><div class="note ${R.venc.length?'sla-bad':''}">${R.ok} de ${R.hz.length}${R.venc.length?` · ${R.venc.length} vencido${R.venc.length>1?'s':''}`:''}</div></div>
    <div class="card kpi"><div class="lab">Equipos con observaciones</div><div class="val ${conObs.length?'sla-bad':''}">${conObs.length}</div><div class="note">de ${activos.length} equipos activos</div></div>
  </div>
  <div class="grid two">
    <div class="card"><h3>Tickets por mes</h3><p class="hint g-sub">Últimos 12 meses</p>${grafBarras(serieTickets,{nombre:'Tickets por mes, últimos 12 meses'})}</div>
    <div class="card"><h3>Resueltos a tiempo por mes</h3><p class="hint g-sub">% de los casos resueltos dentro del tiempo acordado</p>${resueltos.length?grafLinea(serieSLA,{nombre:'Porcentaje de casos resueltos a tiempo por mes'}):'<p class="hint">Todavía no hay casos resueltos.</p>'}</div>
    <div class="card"><h3>Gasto en soporte por mes</h3><p class="hint g-sub">Órdenes de compra a PC Solution, en lempiras</p>${grafBarras(serieGasto,{etq:'sel',fmtV:x=>L(x),nombre:'Gasto en soporte por mes'})}</div>
    <div class="card"><h3>Equipos con más fallas</h3>
      ${top.map(([id,n])=>`<div class="hrow" title="${esc(id)} ${esc(eqName(id))}: ${n} fallas"><span><span class="code">${esc(id)}</span> ${esc(eqName(id))}</span><div class="track"><div class="fill" style="width:${n/tmax*100}%"></div></div><span class="n">${n}</span></div>`).join('')||'<p class="hint">Sin fallas registradas.</p>'}
      <p class="hint" style="margin-top:8px">Un equipo que se repite aquí es candidato a reemplazo.</p></div>
    <div class="card"><h3>Hallazgos de auditoría por riesgo</h3>
      <div class="stk-ley"><span><i class="ok"></i>Cumplidos</span><span><i class="pend"></i>Pendientes</span></div>
      ${riesgos.map(x=>`<div class="stk-fila" title="Riesgo ${x.r.toLowerCase()}: ${x.ok} cumplidos de ${x.n}"><span>${rgPill(x.r)}</span><div class="stk">${x.ok?`<div class="ok" style="flex:${x.ok}"></div>`:''}${x.n-x.ok?`<div class="pend" style="flex:${x.n-x.ok}"></div>`:''}</div><span class="n">${x.ok} de ${x.n}</span></div>`).join('')||'<p class="hint">Sin hallazgos registrados.</p>'}
      ${R.venc.length?`<p class="sla-bad" style="margin:10px 0 0;font-size:14px">Vencidos: ${R.venc.map(h=>esc(h.codigo)).join(', ')}</p>`:'<p class="hint" style="margin-top:10px">Ningún hallazgo vencido.</p>'}
      <button class="btn sm ghost" id="irAud" type="button" style="margin-top:10px">Ver seguimiento</button></div>
    <div class="card"><h3>Desempeño de PC Solution</h3>
      <dl class="meta">
        <dt>Casos atendidos</dt><dd>${pcs.length}</dd>
        <dt>Tiempo promedio</dt><dd class="${promPC>D.sla.Baja?'sla-bad':'sla-ok'}">${pcsR.length?dur(promPC):'—'}</dd>
        <dt>Tiempo acordado</dt><dd>${D.sla.Alta} h (alta) · ${D.sla.Media} h (media) · ${D.sla.Baja} h (baja)</dd>
        <dt>Sesiones AnyDesk</dt><dd>${casos.filter(k=>k.atencion==='AnyDesk').length} (${casos.filter(k=>k.atencion==='AnyDesk'&&(!k.autoriza||k.autoriza.startsWith('('))).length} sin autorización registrada)</dd>
      </dl>
      <p class="hint" style="margin-top:12px">Con estos datos la gerencia puede exigir los tiempos del contrato antes de renovarlo o cambiar de proveedor.</p></div>
    <div class="card"><h3>Inventario</h3>
      ${porCat.map(x=>`<div class="hrow" title="${esc(x.c.nombre)}: ${x.n} activos"><span><span aria-hidden="true">${x.c.icono}</span> ${esc(x.c.nombre)}</span><div class="track"><div class="fill" style="width:${x.n/cmax*100}%"></div></div><span class="n">${x.n}</span></div>`).join('')||'<p class="hint">Sin equipos registrados.</p>'}
      <p class="hint" style="margin-top:8px">${conObs.length?`<span class="sla-bad">${conObs.length} con observaciones</span> (sin licencia, sin antivirus, vencidos…).`:'Ningún equipo con observaciones.'}</p>
      <button class="btn sm ghost" id="irInv" type="button" style="margin-top:4px">Ver inventario</button></div>
    <div class="card"><h3>Automatizaciones de ${MES[ahora.getMonth()]}</h3>
      <dl class="meta">
        <dt>Avisos enviados</dt><dd>${delMes.length}</dd>
        <dt>Escalamientos</dt><dd class="${cnt('R4')?'sla-bad':''}">${cnt('R4')}</dd>
        <dt>Recordatorios de plazo</dt><dd>${cnt('R3')}</dd>
        <dt>Cierres automáticos</dt><dd>${casos.filter(k=>k.cierre_auto&&k.hist.length&&toKey(k.hist[k.hist.length-1].fecha)===mesKey).length}</dd>
      </dl>
      <p class="hint" style="margin-top:12px">Ninguno de estos avisos requiere que alguien se acuerde de enviarlo.</p></div>
    <div class="card"><h3>Casos sin confirmar por el usuario</h3>
      ${casos.filter(k=>k.resuelto&&!k.confirmado).map(k=>`<div class="hrow" style="grid-template-columns:auto 1fr"><span class="code">${k.id}</span><span>${esc(k.descr)}${k.cierre_auto?' <small>(cerrado automáticamente)</small>':''}</span></div>`).join('')||'<p class="hint">Todos los casos resueltos fueron confirmados.</p>'}</div>
  </div>`;
  $('#irAud').onclick=()=>{tab=esAud()?'auditoria':'planacc';render();};
  const ii=$('#irInv'); if(ii) ii.onclick=()=>{ const t=TABS[D.yo.rol].some(x=>x[0]==='inventario'); if(t){tab='inventario';render();} };
  if(!TABS[D.yo.rol].some(x=>x[0]==='inventario')&&ii) ii.remove();
}

// ---------- Casos ----------
function tablaCasos(lista){
  if(!lista.length) return '<div class="tablewrap"><p class="empty">No hay casos con estos filtros.</p></div>';
  return `<div class="tablewrap"><table><thead><tr><th>Caso</th><th>Equipo</th><th>Falla</th><th>Prioridad</th><th>Estado</th><th>Reportado</th><th>Tiempo</th></tr></thead><tbody>
  ${lista.map(k=>{const s=slaInfo(k);return `<tr class="click" data-id="${esc(k.id)}" tabindex="0"><td class="code">${esc(k.id)}${k.ejemplo?'<br><small class="hint">ejemplo</small>':''}</td><td><span class="code">${esc(k.equipo)}</span><br><small>${esc(eqName(k.equipo))}</small></td><td>${esc(k.descr)}</td><td>${esVeh(k)?vehPill():prPill(k.prioridad)}</td><td>${stPillK(k)}${k.av.vencido&&!k.resuelto&&!['Cerrado','Anulado'].includes(k.estado)?'<br><small class="sla-bad">Escalado</small>':''}</td><td>${fmt(k.fecha)}</td><td class="${s.cls}">${s.txt}</td></tr>`;}).join('')}
  </tbody></table></div>`;
}
function bindRows(v){v.querySelectorAll('tr.click').forEach(r=>{r.onclick=()=>abrirCaso(r.dataset.id);r.onkeydown=e=>{if(e.key==='Enter')abrirCaso(r.dataset.id);};});}
function vCasos(v){
  let lista=[...D.casos];
  if(filtro.estado==='abiertos') lista=lista.filter(k=>!['Cerrado','Anulado'].includes(k.estado));
  else if(filtro.estado!=='todos') lista=lista.filter(k=>k.estado===filtro.estado);
  if(filtro.prio==='veh') lista=lista.filter(esVeh);
  else if(filtro.prio!=='todas') lista=lista.filter(k=>k.prioridad===filtro.prio&&!esVeh(k));
  v.innerHTML=`<h2>${D.yo.rol==='asistente'?'Bandeja de casos':'Casos'}</h2>
  <p class="sub">Todas las fallas en un solo lugar. La prioridad se asigna sola según el equipo; los casos vencidos se escalan solos a gerencia.</p>
  <div class="toolbar">
    <select id="fEstado" aria-label="Filtrar por estado">${[['abiertos','Abiertos'],['todos','Todos'],['Nuevo','Nuevos'],['Orden emitida','Con orden emitida'],['En atención','En atención'],['Resuelto','Resueltos sin confirmar'],['Cerrado','Cerrados'],['Anulado','Anulados']].map(([a,b])=>`<option value="${a}" ${filtro.estado===a?'selected':''}>${b}</option>`).join('')}</select>
    <select id="fPrio" aria-label="Filtrar por prioridad">${['todas','Alta','Media','Baja','veh'].map(p=>`<option value="${p}" ${filtro.prio===p?'selected':''}>${p==='todas'?'Todas las prioridades':p==='veh'?'Vehículos (taller)':'Prioridad '+p.toLowerCase()}</option>`).join('')}</select>
    <span class="sp"></span><a class="btn sm ghost" href="/api/exportar/casos">Exportar a Excel</a>
  </div>
  ${tablaCasos(lista)}
  <div class="legend"><span class="sla-ok">Verde: dentro del tiempo acordado</span><span class="sla-run">Ámbar: abierto, en plazo</span><span class="sla-bad">Rojo: fuera de plazo</span></div>`;
  $('#fEstado').onchange=e=>{filtro.estado=e.target.value;render();};
  $('#fPrio').onchange=e=>{filtro.prio=e.target.value;render();};
  bindRows(v);
}
function vMis(v){
  v.innerHTML=`<h2>Mis reportes</h2><p class="sub">Tus reportes y su estado. Cuando PC Solution marque uno como resuelto, recibirás un aviso para confirmar si ya funciona.</p>${tablaCasos(D.casos)}`;
  bindRows(v);
}
function vAsignados(v){
  const act=D.casos.filter(k=>['Orden emitida','En atención'].includes(k.estado));
  const otros=D.casos.filter(k=>!['Orden emitida','En atención'].includes(k.estado));
  v.innerHTML=`<h2>Casos asignados a PC Solution</h2><p class="sub">Casos con orden de compra. Registra cómo atendiste (visita o AnyDesk) y la solución aplicada; puedes adjuntar fotos como evidencia.</p>
  <h3 style="font-size:15px">Pendientes</h3>${tablaCasos(act)}
  <h3 style="font-size:15px;margin-top:20px">Resueltos y cerrados</h3>${tablaCasos(otros)}`;
  bindRows(v);
}

function abrirCaso(id){
  const k=D.casos.find(x=>x.id===id); if(!k){toast('No tienes acceso a ese caso');return;}
  const e=D.equipos.find(x=>x.id===k.equipo)||{id:k.equipo,nombre:k.equipo,ubic:''}; const s=slaInfo(k);
  abrirDrawer(`<span class="code" style="font-size:13px;display:block">${esc(k.id)}</span>${esc(k.descr)}`, `
    <div style="display:flex;gap:8px;flex-wrap:wrap">${esVeh(k)?vehPill():prPill(k.prioridad)} ${stPillK(k)} ${e.critico&&!esVeh(k)?'<span class="crit">Equipo crítico</span>':''}${k.ejemplo?' <span class="pill p-baja">Dato de ejemplo</span>':''}</div>
    <dl class="meta">
      <dt>Equipo</dt><dd><span class="code">${esc(e.id)}</span> ${esc(e.nombre)}${e.ubic?' · '+esc(e.ubic):''}</dd>
      ${e.uso?`<dt>Uso</dt><dd>${esc(e.uso)}</dd>`:''}
      <dt>Categoría</dt><dd>${esc(k.cat)}</dd>
      <dt>Reportó</dt><dd>${esc(k.quien)}</dd>
      <dt>Fecha</dt><dd>${fmt(k.fecha)}</dd>
      ${esVeh(k)?`${k.km!=null?`<dt>Kilometraje</dt><dd>${Number(k.km).toLocaleString('es-HN')} km</dd>`:''}
      <dt>Tiempo</dt><dd>${s.txt}</dd>
      ${k.taller?`<dt>Taller</dt><dd>${esc(k.taller)}</dd>`:''}
      ${k.resuelto?`<dt>Costo de reparación</dt><dd>${L(k.monto)}</dd>`:''}`
      :`<dt>Tiempo</dt><dd class="${s.cls}">${s.txt} · acordado ${D.sla[k.prioridad]} h</dd>`}
      ${k.orden?`<dt>Orden de compra</dt><dd class="code">${esc(k.orden)} · ${L(k.monto)}</dd>`:''}
      ${k.atencion?`<dt>Atención</dt><dd>${esc(k.atencion)}${k.atencion==='AnyDesk'?` · autorizó: ${esc(k.autoriza||'(sin registro)')}`:''}</dd>`:''}
      ${k.solucion?`<dt>${esVeh(k)?'Reparación':'Solución'}</dt><dd>${esc(k.solucion)}</dd>`:''}
      ${k.cierre_auto?'<dt>Cierre</dt><dd>Automático, sin confirmación del usuario</dd>':''}
      ${k.anulado?`<dt>Anulado</dt><dd>${esc(k.anulado.motivo)} · por ${esc(k.anulado.quien)}</dd>`:''}
    </dl>
    ${acciones(k)}
    <div><h4 style="margin:0 0 8px;font-size:14px">Evidencias</h4>${listaEvid(k.evid)}${k.estado!=='Anulado'&&D.yo.rol!=='auditor'?formEvid('evCaso'):''}</div>
    <div><h4 style="margin:0 0 10px;font-size:14px">Historial</h4><div class="timeline">${k.hist.map(h=>`<div class="${h.auto?'auto':''}"><time>${fmt(h.fecha)}${h.usuario?' · '+esc(h.usuario):''}</time>${esc(h.texto)}</div>`).join('')}</div>
    <p class="hint" style="margin-top:10px">Los puntos azules son acciones automáticas del sistema.</p></div>`,
    d=>bindAcciones(k,d));
}
function accionesVeh(k){
  const r=D.yo.rol, gestiona=r==='asistente'||r==='gerente'; let h='';
  if(ADMIN.includes(r) && k.estado!=='Anulado') h+=`<div class="actions"><h4>Informe para el taller</h4>
    <p class="hint">Datos del vehículo, la falla y el kilometraje, listo para imprimir o guardar en PDF y enviarlo al taller por WhatsApp o correo.</p>
    <div><button class="btn ghost" id="vInforme" type="button">Ver informe para el taller</button></div></div>`;
  if(gestiona && k.estado==='Nuevo') h+=`<div class="actions"><h4>Enviar al taller</h4>
    <label class="f">Taller<input id="vTall" maxlength="80" placeholder="Nombre del taller"></label>
    <div><button class="btn" id="vTaller" type="button">Marcar como enviado al taller</button></div>
    <p class="hint">Primero genera el informe y mándalo; luego marca el envío para que quede en el historial.</p></div>`;
  if(gestiona && k.estado==='En atención') h+=`<div class="actions"><h4>Registrar la reparación</h4>
    <label class="f">Qué hizo el taller<textarea id="vSol" rows="3" maxlength="1000" placeholder="Ej.: cambio de pastillas de freno delanteras"></textarea></label>
    <label class="f">Costo (L)<input id="vMonto" type="number" min="0" step="50" value="0"></label>
    <div><button class="btn" id="vRep" type="button">Registrar y cerrar el caso</button></div></div>`;
  return h+anularHTML(k);
}
function anularHTML(k){
  const r=D.yo.rol; if(!((r==='asistente'||r==='gerente') && !['Cerrado','Anulado'].includes(k.estado))) return '';
  return `<details class="box"><summary>Anular caso</summary>
    <p class="hint">Los casos no se borran: quedan anulados en el historial como evidencia y dejan de contar en los indicadores.</p>
    <label class="f">Motivo<select id="aMotivo"><option>Reporte duplicado</option><option>Reportado por error</option><option>${esVeh(k)?'No es una falla del vehículo':'No es una falla de TI'}</option><option>Caso de prueba</option></select></label>
    <div style="margin-top:10px"><button class="btn ghost" id="aAnular" type="button">Anular caso</button></div></details>`;
}
function acciones(k){
  if(esVeh(k)) return accionesVeh(k);
  const r=D.yo.rol; let h='';
  if(r==='asistente' && k.estado==='Nuevo') h+=`<div class="actions"><h4>Emitir orden de compra a PC Solution</h4>
    <div class="row2"><label class="f">Prioridad<select id="aPrio">${['Alta','Media','Baja'].map(p=>`<option ${p===k.prioridad?'selected':''}>${p}</option>`).join('')}</select></label>
    <label class="f">Monto estimado (L)<input id="aMonto" type="number" min="0" step="50" value="500"></label></div>
    <div><button class="btn" id="aEmitir" type="button">Emitir orden y avisar al proveedor</button></div></div>`;
  if(r==='proveedor' && k.estado==='Orden emitida') h+=`<div class="actions"><h4>Registrar atención</h4>
    <label class="f">Tipo de atención<select id="pTipo"><option>Visita</option><option>AnyDesk</option></select></label>
    <label class="f" id="pAutL" hidden>¿Quién autorizó la sesión remota?<small>Obligatorio para AnyDesk; el gerente recibe un aviso</small><input id="pAut" placeholder="Nombre de quien autorizó"></label>
    <div><button class="btn" id="pIniciar" type="button">Iniciar atención</button></div></div>`;
  if(r==='proveedor' && k.estado==='En atención') h+=`<div class="actions"><h4>Marcar como resuelto</h4>
    <label class="f">Solución aplicada<textarea id="pSol" rows="3" placeholder="Qué se hizo para resolver la falla"></textarea></label>
    <div><button class="btn" id="pResolver" type="button">Marcar resuelto</button></div>
    <p class="hint">El sistema le pedirá confirmación a quien reportó.</p></div>`;
  if(k.estado==='Resuelto' && (D.yo.id===k.quien_id || r==='asistente')) h+=`<div class="actions"><h4>Confirmar la solución</h4>
    <p class="hint">Si nadie confirma, el sistema recuerda a las 48 h y cierra el caso solo a las 72 h.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="uOk" type="button">Sí, funciona</button><button class="btn ghost" id="uNo" type="button">Sigue fallando</button></div></div>`;
  return h+anularHTML(k);
}
function bindAcciones(k,d){
  const on=(id,fn)=>{const el=d.querySelector('#'+id); if(el) el.onclick=fn;};
  const acc=body=>hacer(()=>api(`/api/casos/${encodeURIComponent(k.id)}/accion`,{body}),()=>abrirCaso(k.id));
  on('aEmitir',()=>acc({tipo:'emitir',prioridad:$('#aPrio').value,monto:$('#aMonto').value}));
  const t=d.querySelector('#pTipo'); if(t) t.onchange=()=>{$('#pAutL').hidden=t.value!=='AnyDesk';};
  on('pIniciar',()=>acc({tipo:'iniciar',atencion:$('#pTipo').value,autoriza:($('#pAut')||{}).value}));
  on('pResolver',()=>acc({tipo:'resolver',solucion:$('#pSol').value}));
  on('uOk',()=>acc({tipo:'confirmar'}));
  on('uNo',()=>acc({tipo:'rechazar'}));
  on('vInforme',()=>{ cerrar(); infVeh=k.id; tab='infveh'; render(); window.scrollTo(0,0); });
  on('vTaller',()=>acc({tipo:'taller',taller:$('#vTall').value.trim()}));
  on('vRep',()=>acc({tipo:'reparado',solucion:$('#vSol').value.trim(),monto:$('#vMonto').value}));
  on('aAnular',()=>{ if(confirm(`¿Anular el caso ${k.id}? Esta acción queda registrada en la bitácora.`)) acc({tipo:'anular',motivo:$('#aMotivo').value}); });
  const ev=d.querySelector('#evCaso'); if(ev) ev.onchange=()=>subir(ev,{caso_id:k.id},()=>abrirCaso(k.id));
}

// ---------- Reportar ----------
function prioridadAuto(e,cat){ if(e&&e.critico) return 'Alta'; if(cat==='Red'||cat==='Cámaras') return 'Alta'; if(e&&e.tipo==='Impresora') return 'Baja'; return 'Media'; }
function vReportar(v){
  const eqs=D.equipos.filter(e=>e.activo&&(AlimsaCat.cat(e.tipo).it||e.tipo==='Vehículo'));
  const FALLAS_TI=['Hardware','Software','Red','Impresión','Cámaras'];
  v.innerHTML=`<h2>Reportar una falla</h2>
  <p class="sub">Toma menos de un minuto: el sistema calcula la prioridad, registra el caso y avisa al asistente administrativo.</p>
  ${preEq?`<div class="okbox" style="max-width:640px;margin-bottom:14px">Abriste este formulario con el código QR ${(D.equipos.find(x=>x.id===preEq)||{}).tipo==='Vehículo'?'del vehículo':'del equipo'} <b>${esc(preEq)}</b>. Solo describe la falla y envía.</div>`:''}
  <form class="stack" id="fRep">
    <div class="row2">
      <label class="f">Equipo<select id="rEq" required><option value="">Selecciona el equipo</option>${eqs.map(e=>`<option value="${esc(e.id)}" ${preEq===e.id?'selected':''}>${esc(e.id)} · ${esc(e.nombre)}${e.ubic?` (${esc(e.ubic)})`:''}</option>`).join('')}</select></label>
      <label class="f">Tipo de falla<select id="rCat">${FALLAS_TI.map(x=>`<option>${x}</option>`).join('')}</select></label>
    </div>
    <label class="f" id="rKmL" hidden>Kilometraje actual<small>Lo que marca el tablero, si lo sabes</small><input id="rKm" type="number" min="0" step="1" inputmode="numeric" placeholder="Ej.: 85400"></label>
    <label class="f">¿Qué pasa?<small>Describe la falla con tus palabras</small><textarea id="rDesc" rows="3" required maxlength="500" placeholder="Ej.: la computadora no enciende desde esta mañana"></textarea></label>
    <p class="hint">Reporta: <b>${esc(D.yo.nombre)}</b></p>
    <p class="hint" id="rPrio">La prioridad se calcula al elegir el equipo.</p>
    <div><button class="btn" type="submit">Enviar reporte</button></div>
  </form>`;
  let vehAntes=false;
  const upd=()=>{const e=eqs.find(x=>x.id===$('#rEq').value), veh=!!e&&e.tipo==='Vehículo';
    if(veh!==vehAntes){ vehAntes=veh; $('#rCat').innerHTML=(veh?CAT.FALLAS_VEH:FALLAS_TI).map(x=>`<option>${x}</option>`).join(''); $('#rKmL').hidden=!veh;
      $('#rDesc').placeholder=veh?'Ej.: los frenos chillan y el pedal se siente suave':'Ej.: la computadora no enciende desde esta mañana'; }
    if(!e){$('#rPrio').textContent='La prioridad se calcula al elegir el equipo.';return;}
    if(veh){$('#rPrio').innerHTML=`${vehPill()} El asistente administrativo recibe el aviso y envía el informe al taller.`;return;}
    const p=prioridadAuto(e,$('#rCat').value); $('#rPrio').innerHTML=`Prioridad asignada: ${prPill(p)} · tiempo acordado ${D.sla[p]} h${e.critico?' · equipo crítico':''}`;};
  $('#rEq').onchange=upd; $('#rCat').onchange=upd; upd();
  $('#fRep').onsubmit=ev=>{ev.preventDefault();
    const body={equipo:$('#rEq').value,cat:$('#rCat').value,descr:$('#rDesc').value.trim()};
    if(vehAntes) body.km=$('#rKm').value;
    if(!body.equipo||!body.descr){toast('Elige el equipo y describe la falla');return;}
    hacer(()=>api('/api/casos',{body}),()=>{preEq=null; if(location.hash) history.replaceState(null,'',location.pathname);});
  };
}

// ---------- Inventario ----------
const CAT=window.AlimsaCat;
let filtroInv='todas', buscaInv='', filtroVeh='';
const VEH_CLS={'En uso':'s-resuelto','En taller':'s-orden','Fuera de servicio':'s-anulado'};
const estVeh=e=>(e.ficha||{}).estado_v||'';
const vehPillE=e=>{const x=estVeh(e); return x?`<span class="pill ${VEH_CLS[x]}">${esc(x)}</span>`:'<span class="pill s-cerrado">Sin estado</span>';};
// Cambia el estado de un vehículo (en uso / en taller / fuera de servicio) sin abrir el formulario completo
function cambiarEstadoVeh(e,estado,extra){
  const ficha={...(e.ficha||{}),estado_v:estado,...(extra||{})};
  if(estado==='En uso'){ delete ficha.taller_v; }
  return hacer(()=>api(`/api/equipos/${encodeURIComponent(e.id)}`,{method:'PUT',body:{...e,ficha}}));
}
const catDe=e=>CAT.cat(e.tipo);
const obsDe=e=>CAT.observaciones(e,hoy());
const fallasDe=id=>D.casos.filter(k=>k.equipo===id&&k.estado!=='Anulado');
const fmtDia=d=>d?d.split('-').reverse().join('/'):'';
function valorFicha(c,v){
  if(v===undefined||v===null||v==='') return '';
  if(c.t==='fecha') return fmtDia(v);
  if(c.t==='num') return (c.k==='anio'?String(v):Number(v).toLocaleString('es-HN'))+(c.u?(c.u==='L'?'':' '+c.u):'');
  return String(v);
}
function vInventario(v){
  const adm=ADMIN.includes(D.yo.rol), ges=gestiona();
  if(filtroInv==='Vehículo') return vFlota(v,adm,ges);
  const cats=CAT.CATEGORIAS.filter(c=>D.equipos.some(e=>e.tipo===c.id));
  if(filtroInv!=='todas'&&!cats.some(c=>c.id===filtroInv)) filtroInv='todas';
  const q=buscaInv.trim().toLowerCase();
  const lista=D.equipos.filter(e=>(filtroInv==='todas'||e.tipo===filtroInv)&&(!q||[e.id,e.nombre,e.ubic,e.resp,CAT.resumen(e),...Object.values(e.ficha||{})].join(' ').toLowerCase().includes(q)));
  const conObs=D.equipos.filter(e=>e.activo&&obsDe(e).some(o=>o.n==='alta'));
  const incompletas=D.equipos.filter(e=>e.activo&&obsDe(e).some(o=>o.t==='Ficha incompleta')).length;
  v.innerHTML=`<h2>Inventario de equipos</h2>
  <p class="sub">Cada equipo tiene su ficha técnica según lo que es: computadora, impresora, vehículo… El conteo de fallas se actualiza solo con cada caso y todos los cambios quedan en la bitácora.</p>
  ${adm?`<div class="grid kpis" style="margin-bottom:14px">
    <div class="card kpi"><div class="lab">Equipos activos</div><div class="val">${D.equipos.filter(e=>e.activo).length}</div><div class="note">${D.equipos.filter(e=>!e.activo).length} dados de baja</div></div>
    <div class="card kpi"><div class="lab">Con observaciones</div><div class="val ${conObs.length?'sla-bad':''}">${conObs.length}</div><div class="note">Sin licencia, sin antivirus, vencidos…</div></div>
    <div class="card kpi"><div class="lab">Fichas incompletas</div><div class="val">${incompletas}</div><div class="note">Computadoras sin todos sus datos</div></div>
    <div class="card kpi"><div class="lab">Valor registrado</div><div class="val">${L(D.equipos.filter(e=>e.activo).reduce((s,e)=>s+(Number((e.ficha||{}).costo)||0),0))}</div><div class="note">Suma del costo de compra</div></div>
  </div>`:''}
  <div class="chips" role="group" aria-label="Filtrar por categoría">
    <button type="button" class="chip ${filtroInv==='todas'?'on':''}" data-cat="todas">Todos <b>${D.equipos.length}</b></button>
    ${cats.map(c=>`<button type="button" class="chip ${filtroInv===c.id?'on':''}" data-cat="${esc(c.id)}"><span aria-hidden="true">${c.icono}</span> ${esc(c.nombre)} <b>${D.equipos.filter(e=>e.tipo===c.id).length}</b></button>`).join('')}
    ${ges?`<button type="button" class="chip chip-add" id="chipAdd">＋ Agregar ${filtroInv==='todas'?'equipo':esc(CAT.cat(filtroInv).nombre.toLowerCase())}</button>`:''}
  </div>
  <div class="toolbar">${ges?'<button class="btn sm" id="nuevoEq" type="button">Agregar equipo</button><button class="btn sm ghost" id="etqTodas" type="button">Etiquetas QR</button>':''}
    <input id="buscaInv" type="search" placeholder="Buscar: código, marca, placa, serie…" value="${esc(buscaInv)}" aria-label="Buscar en el inventario" style="min-width:220px">
    <span class="sp"></span>${adm?`<a class="btn sm ghost" href="/api/exportar/equipos${filtroInv==='todas'?'':'?cat='+encodeURIComponent(filtroInv)}">Exportar a Excel${filtroInv==='todas'?'':' ('+esc(CAT.cat(filtroInv).nombre.toLowerCase())+')'}</a>`:''}</div>
  ${lista.length?`<div class="tablewrap"><table><thead><tr><th>Código</th><th>Equipo</th><th>Ubicación / responsable</th>${adm?'<th>Observaciones</th>':''}<th>Fallas</th>${ges?'<th></th>':''}</tr></thead><tbody>
  ${lista.map(e=>{const c=catDe(e),r=CAT.resumen(e),o=adm?obsDe(e):[];return `<tr class="click" data-ficha="${esc(e.id)}" tabindex="0">
    <td class="code">${esc(e.id)}</td>
    <td><b style="font-weight:600">${esc(e.nombre)}</b><br><small><span aria-hidden="true">${c.icono}</span> ${esc(c.nombre)}${e.ficha&&e.ficha.subtipo?' · '+esc(e.ficha.subtipo):''}</small>${r?`<br><small class="hint">${esc(r)}</small>`:''}${e.tipo==='Vehículo'?'<br>'+vehPillE(e):''}${e.critico?'<br><span class="crit">Crítico</span>':''}${e.activo?'':'<br><span class="pill s-anulado">De baja</span>'}</td>
    <td>${esc(e.ubic||'—')}<br><small>${esc(e.resp||'')}</small></td>
    ${adm?`<td>${o.map(x=>`<span class="pill ${x.n==='alta'?'p-alta':'p-baja'}">${esc(x.t)}</span>`).join(' ')||'<span class="sla-ok" style="font-size:13px">Sin observaciones</span>'}</td>`:''}
    <td class="code">${fallasDe(e.id).length}</td>
    ${ges?`<td style="white-space:nowrap"><button class="btn sm ghost" data-eq="${esc(e.id)}" type="button">Editar</button> <button class="btn sm ghost" data-qr="${esc(e.id)}" type="button" ${e.activo?'':'disabled'}>QR</button></td>`:''}</tr>`;}).join('')}
  </tbody></table></div>`:'<div class="tablewrap"><p class="empty">No hay equipos con este filtro.</p></div>'}
  <p class="hint" style="margin-top:10px">Toca un equipo para ver su ficha técnica completa y su historial de fallas.${adm?' Las observaciones salen solas de la ficha (Windows sin activar, Office sin licencia, sin antivirus, seguro vencido…) y sirven como evidencia para la auditoría.':''}</p>`;
  v.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{filtroInv=b.dataset.cat;render();});
  const bi=$('#buscaInv'); bi.oninput=()=>{buscaInv=bi.value; const p=bi.selectionStart; render(); const n=$('#buscaInv'); n.focus(); n.setSelectionRange(p,p);};
  v.querySelectorAll('tr[data-ficha]').forEach(r=>{const ab=ev=>{if(ev.target.closest('button'))return; verFicha(r.dataset.ficha);}; r.onclick=ab; r.onkeydown=ev=>{if(ev.key==='Enter')ab(ev);};});
  const ca=$('#chipAdd'); if(ca) ca.onclick=()=>filtroInv==='todas'?formEquipo(null):pintarFormEquipo(null,filtroInv,null);
  if(ges){ $('#nuevoEq').onclick=()=>formEquipo(null); v.querySelectorAll('[data-eq]').forEach(b=>b.onclick=()=>formEquipo(D.equipos.find(e=>e.id===b.dataset.eq)));
    $('#etqTodas').onclick=()=>{ etqSel=null; tab='etiquetas'; render(); window.scrollTo(0,0); };
    v.querySelectorAll('[data-qr]').forEach(b=>b.onclick=()=>{ etqSel=[b.dataset.qr]; tab='etiquetas'; render(); window.scrollTo(0,0); }); }
}
// Flota vehicular: estado de cada vehículo (en uso, en taller, fuera de servicio) y sus fallas
function vFlota(v,adm,ges){
  const todos=D.equipos.filter(e=>e.tipo==='Vehículo'), q=buscaInv.trim().toLowerCase();
  const n=x=>todos.filter(e=>estVeh(e)===x).length;
  const lista=todos.filter(e=>(!filtroVeh||(filtroVeh==='-'?!estVeh(e):estVeh(e)===filtroVeh))&&(!q||[e.id,e.nombre,e.ubic,e.resp,...Object.values(e.ficha||{})].join(' ').toLowerCase().includes(q)));
  const otros=CAT.CATEGORIAS.filter(c=>c.id!=='Vehículo'&&D.equipos.some(e=>e.tipo===c.id));
  v.innerHTML=`<h2>Flota vehicular</h2>
  <p class="sub">Estado de cada vehículo: si está <b>en uso</b>, <b>en el taller</b> o <b>fuera de servicio</b>, con su falla actual y su historial de reparaciones. Cada cambio queda en la bitácora.</p>
  <div class="chips" role="group" aria-label="Filtrar por categoría">
    <button type="button" class="chip" data-cat="todas">Todos <b>${D.equipos.length}</b></button>
    ${otros.map(c=>`<button type="button" class="chip" data-cat="${esc(c.id)}"><span aria-hidden="true">${c.icono}</span> ${esc(c.nombre)} <b>${D.equipos.filter(e=>e.tipo===c.id).length}</b></button>`).join('')}
    <button type="button" class="chip on" data-cat="Vehículo"><span aria-hidden="true">🚚</span> Vehículo <b>${todos.length}</b></button>
    ${ges?'<button type="button" class="chip chip-add" id="chipAdd">＋ Agregar vehículo</button>':''}
  </div>
  <div class="grid kpis accs" style="margin:6px 0 14px">
    ${CAT.ESTADOS_VEH.map(x=>`<button type="button" class="card kpi kbtn ${filtroVeh===x?'on':''}" data-fv="${esc(x)}"><div class="lab">${esc(x)}</div><div class="val">${n(x)}</div><div class="note">${Math.round(n(x)/Math.max(1,todos.length)*100)} % de la flota</div></button>`).join('')}
    ${n('')?`<button type="button" class="card kpi kbtn ${filtroVeh==='-'?'on':''}" data-fv="-"><div class="lab">Sin estado</div><div class="val">${n('')}</div><div class="note">por registrar</div></button>`:''}
  </div>
  <div class="toolbar"><input id="buscaInv" type="search" placeholder="Buscar: placa, conductor, falla…" value="${esc(buscaInv)}" aria-label="Buscar vehículo" style="min-width:220px">
    ${filtroVeh?'<button class="btn sm ghost" id="fvTodos" type="button">Ver toda la flota</button>':''}
    <span class="sp"></span>${ges?'<button class="btn sm ghost" id="etqVeh" type="button">Etiquetas QR</button>':''}${adm?'<a class="btn sm ghost" href="/api/exportar/equipos?cat=Veh%C3%ADculo">Exportar a Excel</a>':''}</div>
  ${lista.length?`<div class="tablewrap"><table><thead><tr><th>Código</th><th>Vehículo</th><th>Placa</th><th>Asignado a</th><th>Estado</th><th>Falla u observación</th><th>Fallas</th>${ges?'<th></th>':''}</tr></thead><tbody>
  ${lista.map(e=>{const f=e.ficha||{};return `<tr class="click" data-ficha="${esc(e.id)}" tabindex="0">
    <td class="code">${esc(e.id)}</td>
    <td><b style="font-weight:600">${esc(e.nombre)}</b><br><small class="hint">${esc([f.subtipo,f.marca,f.modelo,f.anio].filter(Boolean).join(' · '))}</small></td>
    <td class="code">${esc(f.placa||'—')}</td>
    <td>${esc(f.conductor||'—')}</td>
    <td>${ges?`<select class="selveh" data-sv="${esc(e.id)}" aria-label="Estado de ${esc(e.nombre)}"><option value="">Sin estado</option>${CAT.ESTADOS_VEH.map(x=>`<option ${x===f.estado_v?'selected':''}>${esc(x)}</option>`).join('')}</select>`:vehPillE(e)}${f.estado_v==='En taller'&&f.taller_v?`<br><small>${esc(f.taller_v)}</small>`:''}</td>
    <td class="wrap">${esc(f.obs_v||'—')}</td>
    <td class="code">${fallasDe(e.id).length}</td>
    ${ges?`<td style="white-space:nowrap"><button class="btn sm ghost" data-eq="${esc(e.id)}" type="button">Editar</button> <button class="btn sm ghost" data-qr="${esc(e.id)}" type="button" ${e.activo?'':'disabled'}>QR</button></td>`:''}</tr>`;}).join('')}
  </tbody></table></div>`:'<div class="tablewrap"><p class="empty">No hay vehículos con este filtro.</p></div>'}
  <p class="hint" style="margin-top:10px">Toca un vehículo para ver su ficha y sus fallas.${ges?' Cambia el estado directamente en la columna «Estado».':''}</p>`;
  v.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{filtroInv=b.dataset.cat;filtroVeh='';render();});
  v.querySelectorAll('[data-fv]').forEach(b=>b.onclick=()=>{filtroVeh=filtroVeh===b.dataset.fv?'':b.dataset.fv; render();});
  const ft=$('#fvTodos'); if(ft) ft.onclick=()=>{filtroVeh='';render();};
  const bi=$('#buscaInv'); bi.oninput=()=>{buscaInv=bi.value; const p=bi.selectionStart; render(); const nn=$('#buscaInv'); nn.focus(); nn.setSelectionRange(p,p);};
  v.querySelectorAll('tr[data-ficha]').forEach(r=>{const ab=ev=>{if(ev.target.closest('button,select'))return; verFicha(r.dataset.ficha);}; r.onclick=ab; r.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.target.closest('select'))ab(ev);};});
  if(ges){
    $('#chipAdd').onclick=()=>pintarFormEquipo(null,'Vehículo',null);
    $('#etqVeh').onclick=()=>{ etqSel=todos.filter(e=>e.activo).map(e=>e.id); tab='etiquetas'; render(); window.scrollTo(0,0); };
    v.querySelectorAll('[data-eq]').forEach(b=>b.onclick=()=>formEquipo(D.equipos.find(e=>e.id===b.dataset.eq)));
    v.querySelectorAll('[data-qr]').forEach(b=>b.onclick=()=>{ etqSel=[b.dataset.qr]; tab='etiquetas'; render(); window.scrollTo(0,0); });
    v.querySelectorAll('[data-sv]').forEach(sel=>sel.onchange=()=>{ const e=D.equipos.find(x=>x.id===sel.dataset.sv); const st=sel.value;
      if(st==='En taller'){ const t=prompt('¿En qué taller está?',(e.ficha||{}).taller_v||'Taller JC'); if(t===null){render();return;} const o=prompt('Falla u observación (opcional)',(e.ficha||{}).obs_v||''); cambiarEstadoVeh(e,st,{taller_v:t.trim(),...(o!==null?{obs_v:o.trim()}:{})}); }
      else cambiarEstadoVeh(e,st); });
  }
}
// Ficha técnica completa de un equipo, con sus observaciones y su historial de fallas
function verFicha(id){
  const e=D.equipos.find(x=>x.id===id); if(!e) return;
  const adm=ADMIN.includes(D.yo.rol), ges=gestiona(), c=catDe(e), f=e.ficha||{}, o=adm?obsDe(e):[], casos=fallasDe(e.id);
  const fila=(l,v)=>v===''||v==null?'':`<dt>${esc(l)}</dt><dd>${esc(v)}</dd>`;
  const tecnica=CAT.camposDe(e.tipo).filter(x=>!['estado_v','taller_v','obs_v'].includes(x.k)).map(x=>fila(x.l,valorFicha(x,f[x.k]))).join('');
  const gasto=casos.reduce((s,k)=>s+(k.monto||0),0);
  abrirDrawer(`<span class="code" style="font-size:13px;display:block">${esc(e.id)} · ${c.icono} ${esc(c.nombre)}</span>${esc(e.nombre)}`,`
    <div style="display:flex;gap:8px;flex-wrap:wrap">${e.critico?'<span class="crit">Equipo crítico</span>':''}${e.activo?'<span class="pill s-resuelto">Activo</span>':'<span class="pill s-anulado">De baja</span>'}</div>
    ${e.tipo==='Vehículo'?`<div class="vehest"><div><b>Estado:</b> ${vehPillE(e)}${f.estado_v==='En taller'&&f.taller_v?` · ${esc(f.taller_v)}`:''}${f.obs_v?`<br><small>${esc(f.obs_v)}</small>`:''}</div>${ges?`<div class="vehbtn">${CAT.ESTADOS_VEH.filter(x=>x!==f.estado_v).map(x=>`<button type="button" class="btn sm ghost" data-est="${esc(x)}">Marcar ${esc(x.toLowerCase())}</button>`).join('')}</div>`:''}</div>`:''}
    ${o.length?`<div class="obsbox"><b>Observaciones de auditoría</b><ul>${o.map(x=>`<li class="${x.n==='alta'?'sla-bad':''}">${esc(x.t)}</li>`).join('')}</ul></div>`:''}
    ${(()=>{const a=fila('Ubicación',e.ubic)+fila(c.id==='Vehículo'?'Área responsable':'Responsable',e.resp)+fila('Para qué se usa',e.uso)+fila('Compra (año-mes)',e.compra); return a?`<div><h4 class="fs-t">Asignación</h4><dl class="meta">${a}</dl></div>`:'';})()}
    ${adm||D.yo.rol==='proveedor'?`<div><h4 class="fs-t">Ficha técnica</h4>${tecnica||e.so?`<dl class="meta">${e.tipo==='Computadora'?fila('Sistema operativo',e.so):''}${tecnica}</dl>`:'<p class="hint">Todavía no se han llenado los datos técnicos.</p>'}
      ${e.tipo==='Computadora'?`<h4 class="fs-t" style="margin-top:12px">Software instalado</h4>${(e.sw||[]).length?`<ul class="swlist">${e.sw.map(x=>`<li class="${/sin licencia/i.test(x)?'sla-bad':''}">${esc(x)}</li>`).join('')}</ul>`:'<p class="hint">Sin registrar.</p>'}`:''}</div>`:''}
    ${c.it||e.tipo==='Vehículo'?`<div><h4 class="fs-t">${e.tipo==='Vehículo'?'Fallas y reparaciones':'Historial de fallas'} (${casos.length})</h4>
      ${casos.length?`<div class="tablewrap"><table><thead><tr><th>Caso</th><th>Falla</th><th>Estado</th><th>Fecha</th></tr></thead><tbody>${casos.map(k=>`<tr class="click" data-caso="${esc(k.id)}" tabindex="0"><td class="code">${esc(k.id)}</td><td>${esc(k.descr)}</td><td>${stPill(k.estado)}</td><td>${fmt(k.fecha)}</td></tr>`).join('')}</tbody></table></div>
        <p class="hint" style="margin-top:6px">Gasto en reparaciones: <b>${L(gasto)}</b>${f.costo?` · ${Math.round(gasto/f.costo*100)} % del costo del equipo`:''}</p>`:'<p class="hint">Sin fallas registradas.</p>'}</div>`:''}
    ${ges?`<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="fEditar" type="button">Editar</button>${e.activo?'<button class="btn ghost" id="fQR" type="button">Etiqueta QR</button>':''}</div>`:''}`,
    d=>{ d.querySelectorAll('[data-caso]').forEach(r=>{r.onclick=()=>abrirCaso(r.dataset.caso); r.onkeydown=ev=>{if(ev.key==='Enter')abrirCaso(r.dataset.caso);};});
      d.querySelectorAll('[data-est]').forEach(b=>b.onclick=()=>{ const st=b.dataset.est; let extra;
        if(st==='En taller'){ const t=prompt('¿En qué taller está?',f.taller_v||'Taller JC'); if(t===null) return; const ob=prompt('Falla u observación (opcional)',f.obs_v||''); extra={taller_v:t.trim(),...(ob!==null?{obs_v:ob.trim()}:{})}; }
        cambiarEstadoVeh(e,st,extra).then(()=>verFicha(e.id)); });
      const ed=d.querySelector('#fEditar'); if(ed) ed.onclick=()=>formEquipo(e);
      const qr=d.querySelector('#fQR'); if(qr) qr.onclick=()=>{ cerrar(); etqSel=[e.id]; tab='etiquetas'; render(); window.scrollTo(0,0); }; });
}
// Código sugerido: prefijo de la categoría + el siguiente número libre (PC-06, IMP-02…)
function codigoSugerido(c){
  const re=new RegExp('^'+c.prefijo+'-(\\d+)$'); const max=D.equipos.reduce((m,e)=>{const r=re.exec(e.id); return r?Math.max(m,Number(r[1])):m;},0);
  return c.prefijo+'-'+String(max+1).padStart(2,'0');
}
// Agregar o editar: primero «¿Qué equipo es?», después solo los campos que aplican a esa categoría
function formEquipo(e){
  if(e) return pintarFormEquipo(e,e.tipo,null);
  abrirDrawer('Agregar equipo',`<p style="margin:0;font-weight:600;font-size:16px">¿Qué equipo es?</p>
    <p class="hint" style="margin:-6px 0 0">Según lo que elijas, el formulario pide solo los datos que corresponden.</p>
    <div class="catpick">${CAT.CATEGORIAS.map(c=>`<button type="button" class="catbtn" data-pick="${esc(c.id)}"><span class="ic" aria-hidden="true">${c.icono}</span><b>${esc(c.nombre)}</b><small>${esc(c.desc)}</small></button>`).join('')}</div>`,
    d=>d.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>pintarFormEquipo(null,b.dataset.pick,null)));
  const p=document.querySelector('[data-pick]'); if(p) p.focus();
}
function campoHTML(c,v){
  const lab=`<span>${esc(c.l)}${c.u?` <small style="display:inline">(${esc(c.u)})</small>`:''}</span>`;
  const n=`name="f_${c.k}"`;
  if(c.t==='opc') return `<label class="f">${lab}<select ${n}><option value="">—</option>${c.o.map(o=>`<option ${o===v?'selected':''}>${esc(o)}</option>`).join('')}</select></label>`;
  if(c.t==='num') return `<label class="f">${lab}<input ${n} type="number" min="0" step="${c.k==='anio'||c.k==='ram'||c.k==='canales'||c.k==='puertos'?'1':'any'}" inputmode="decimal" value="${esc(v??'')}"></label>`;
  if(c.t==='fecha') return `<label class="f">${lab}<input ${n} type="date" value="${esc(v||'')}"></label>`;
  return `<label class="f">${lab}<input ${n} maxlength="120" value="${esc(v??'')}" ${c.ph?`placeholder="${esc(c.ph)}"`:''}></label>`;
}
const SO_LISTA=['Windows 11 Pro','Windows 11 Home','Windows 10 Pro','Windows 10 Home','Windows Server 2022','Windows Server 2019','macOS','Linux'];
function pintarFormEquipo(e,tipo,previo){
  const c=CAT.cat(tipo), x=previo||e||{id:codigoSugerido(c),nombre:'',ubic:'',resp:'',critico:0,uso:'',so:'',sw:[],compra:'',activo:1,ficha:{}};
  const f=x.ficha||{}, esPC=c.id==='Computadora';
  const idVal=e?e.id:(previo?previo.id:codigoSugerido(c));
  abrirDrawer(e?`Editar ${esc(e.id)}`:`Agregar ${esc(c.nombre.toLowerCase())}`,`<form id="fEq" class="stack" novalidate>
    <div class="catsel"><span class="ic" aria-hidden="true">${c.icono}</span><div><b>${esc(c.nombre)}</b><small>${esc(c.desc)}</small></div><button type="button" class="btn sm ghost" id="cambiarCat">Cambiar</button></div>
    <div class="row2"><label class="f">Código<small>Sugerido según la categoría</small><input name="id" value="${esc(idVal)}" ${e?'disabled':''} required maxlength="15" style="text-transform:uppercase"></label>
      <label class="f">Nombre o descripción<small>Si lo dejas vacío se arma con marca y modelo</small><input name="nombre" value="${esc(x.nombre)}" maxlength="100"></label></div>
    <fieldset class="fs"><legend>Ficha técnica · ${esc(c.nombre)}</legend><div class="campos">
      ${c.campos.map(k=>campoHTML(k,f[k.k])).join('')}
      ${esPC?`<label class="f">Sistema operativo<input name="so" list="soLista" value="${esc(x.so||'')}" placeholder="Ej.: Windows 11 Pro"><datalist id="soLista">${SO_LISTA.map(s=>`<option value="${esc(s)}">`).join('')}</datalist></label>`:''}
    </div>
    ${esPC?`<label class="f" style="margin-top:12px">Software instalado<small>Separado por comas. Escribe «(sin licencia)» junto al programa que no tenga licencia.</small><textarea name="sw" rows="2">${esc((x.sw||[]).join(', '))}</textarea></label>`:''}
    </fieldset>
    <fieldset class="fs"><legend>${c.id==='Vehículo'?'Asignación':'Ubicación y uso'}</legend><div class="campos">
      <label class="f">${c.id==='Vehículo'?'Dónde se guarda':'Ubicación'}<input name="ubic" value="${esc(x.ubic||'')}" maxlength="80" placeholder="${c.id==='Vehículo'?'Ej.: Plantel principal':'Ej.: Administración'}"></label>
      <label class="f">${c.id==='Vehículo'?'Área responsable':'Responsable'}<input name="resp" value="${esc(x.resp||'')}" maxlength="80"></label>
    </div>
    <label class="f" style="margin-top:12px">Para qué se usa<input name="uso" value="${esc(x.uso||'')}" maxlength="200"></label>
    ${c.it?`<label class="chk" style="margin-top:10px"><input type="checkbox" name="critico" ${x.critico?'checked':''}> Equipo crítico (sus fallas son prioridad alta)</label>`:''}
    </fieldset>
    <fieldset class="fs"><legend>Compra y garantía</legend><div class="campos">
      <label class="f">Compra (año-mes)<input name="compra" type="month" value="${esc(x.compra||'')}"></label>
      ${CAT.COMUNES.map(k=>campoHTML(k,f[k.k])).join('')}
    </div></fieldset>
    ${e?`<label class="chk"><input type="checkbox" name="baja" ${x.activo?'':'checked'}> Dado de baja${c.it?' (ya no se puede reportar)':''}</label>`:''}
    ${c.it?'':'<p class="hint">Este tipo de equipo se lleva en el inventario, pero sus fallas no se reportan al soporte de informática.</p>'}
    <div><button class="btn" type="submit">Guardar</button></div></form>`,
    d=>{
      const leer=()=>{ const fd=new FormData(d.querySelector('#fEq')); const ficha={};
        for(const k of CAT.camposDe(c.id)){ const v=fd.get('f_'+k.k); if(v!==null&&v!=='') ficha[k.k]=v; }
        return {id:e?e.id:String(fd.get('id')||'').trim().toUpperCase(),nombre:String(fd.get('nombre')||'').trim(),ubic:fd.get('ubic'),resp:fd.get('resp'),uso:fd.get('uso'),
          so:fd.get('so')||'',sw:String(fd.get('sw')||'').split(',').map(s=>s.trim()).filter(Boolean),compra:fd.get('compra'),critico:!!fd.get('critico'),activo:!fd.get('baja'),ficha}; };
      d.querySelector('#cambiarCat').onclick=()=>{ const actual=leer();
        abrirDrawer('Cambiar categoría',`<p style="margin:0;font-weight:600;font-size:16px">¿Qué equipo es?</p>
          <p class="hint" style="margin:-6px 0 0">Se conservan el nombre, la ubicación, la marca, el modelo y la serie; los datos que no aplican a la nueva categoría se descartan al guardar.</p>
          <div class="catpick">${CAT.CATEGORIAS.map(k=>`<button type="button" class="catbtn ${k.id===c.id?'on':''}" data-pick="${esc(k.id)}"><span class="ic" aria-hidden="true">${k.icono}</span><b>${esc(k.nombre)}</b><small>${esc(k.desc)}</small></button>`).join('')}</div>`,
          dd=>dd.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{ const nc=CAT.cat(b.dataset.pick);
            if(!e&&actual.id===codigoSugerido(c)) actual.id=codigoSugerido(nc);
            pintarFormEquipo(e,nc.id,{...actual,ficha:{...actual.ficha,subtipo:nc.id===c.id?actual.ficha.subtipo:undefined}}); })); };
      d.querySelector('#fEq').onsubmit=ev=>{ ev.preventDefault(); const b=leer();
        if(!b.nombre) b.nombre=[b.ficha.subtipo,b.ficha.marca,b.ficha.modelo].filter(Boolean).join(' ');
        if(!b.nombre){ toast('Escribe el nombre o al menos la marca y el modelo'); return; }
        if(!e&&!/^[A-Z0-9-]{2,15}$/.test(b.id)){ toast('El código debe tener letras, números o guiones (ej.: PC-06)'); return; }
        b.tipo=c.id;
        hacer(()=>api(e?`/api/equipos/${encodeURIComponent(e.id)}`:'/api/equipos',{method:e?'PUT':'POST',body:b}),()=>verFicha(b.id)); };
      const p=d.querySelector(e?'[name=nombre]':'[name=f_subtipo],[name=f_marca]'); if(p) p.focus();
    });
}

// ---------- Reportes de tickets ----------
let filtroRep={periodo:'mes',desde:'',hasta:'',cat:'todas',falla:'todas',prio:'todas'};
const diaDe=iso=>{const d=new Date(iso);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const PERIODOS=[['mes','Este mes'],['mesant','Mes anterior'],['3m','Últimos 3 meses'],['6m','Últimos 6 meses'],['anio','Este año'],['todo','Todo'],['pers','Elegir fechas…']];
function rangoRep(){
  const h=new Date(), d=x=>diaDe(x.toISOString?x:new Date(x)), y=h.getFullYear(), m=h.getMonth(), f=filtroRep;
  if(f.periodo==='mes') return [d(new Date(y,m,1)),hoy()];
  if(f.periodo==='mesant') return [d(new Date(y,m-1,1)),d(new Date(y,m,0))];
  if(f.periodo==='3m') return [d(new Date(y,m-2,1)),hoy()];
  if(f.periodo==='6m') return [d(new Date(y,m-5,1)),hoy()];
  if(f.periodo==='anio') return [y+'-01-01',hoy()];
  if(f.periodo==='pers') return [f.desde||'2000-01-01',f.hasta||hoy()];
  return ['2000-01-01','2999-12-31'];
}
function casosRep(){
  const [a,b]=rangoRep(), f=filtroRep;
  const veh=f.cat==='Vehículo';
  return D.casos.filter(k=>{ if(esVeh(k)!==veh) return false; const dd=diaDe(k.fecha); if(dd<a||dd>b) return false;
    if(f.cat!=='todas'){ const e=D.equipos.find(x=>x.id===k.equipo); if(!e||e.tipo!==f.cat) return false; }
    if(f.falla!=='todas'&&k.cat!==f.falla) return false;
    if(!veh&&f.prio!=='todas'&&k.prioridad!==f.prio) return false;
    return true; });
}
// Barras horizontales de una sola serie: etiqueta, barra, cantidad y un dato extra (tooltip al pasar el mouse)
function barrasH(filas,vacio){
  if(!filas.length) return `<p class="hint">${vacio||'Sin datos en este período.'}</p>`;
  const max=Math.max(...filas.map(r=>r.n),1);
  return filas.map(r=>`<div class="hrow rep" title="${esc(r.tip||(r.l+': '+r.n))}"><span>${r.html||esc(r.l)}</span><div class="track"><div class="fill" style="width:${r.n/max*100}%"></div></div><span class="n">${r.n}</span>${r.extra!==undefined?`<span class="x">${r.extra}</span>`:''}</div>`).join('');
}
const pct=(a,b)=>b?Math.round(a/b*100)+' %':'—';
function vReportes(v){
  const f=filtroRep, [desde,hasta]=rangoRep(), todos=casosRep(), veh=f.cat==='Vehículo';
  const anul=todos.filter(k=>k.estado==='Anulado'), cs=todos.filter(k=>k.estado!=='Anulado');
  const res=cs.filter(k=>k.resuelto), abiertos=cs.filter(k=>!k.resuelto&&k.estado!=='Cerrado');
  const aTiempo=res.filter(k=>slaInfo(k).dentro).length, vencidos=abiertos.filter(k=>slaInfo(k).h>D.sla[k.prioridad]);
  const prom=res.reduce((s,k)=>s+horas(k.fecha,k.resuelto),0)/Math.max(1,res.length);
  const gasto=cs.reduce((s,k)=>s+(k.monto||0),0);
  const agrupar=(fn)=>{const m=new Map(); cs.forEach(k=>{const g=fn(k); if(g==null) return; if(!m.has(g)) m.set(g,[]); m.get(g).push(k);}); return [...m.entries()].sort((a,b)=>b[1].length-a[1].length);};
  const promDe=l=>{const r=l.filter(k=>k.resuelto); return r.length?dur(r.reduce((s,k)=>s+horas(k.fecha,k.resuelto),0)/r.length):'—';};
  // por mes (máx. 12 columnas)
  const meses=[]; { let d0=new Date(desde==='2000-01-01'?(cs.length?Math.min(...cs.map(k=>+new Date(k.fecha))):Date.now()):desde+'T12:00'); d0=new Date(d0.getFullYear(),d0.getMonth(),1);
    const d1=new Date((hasta>hoy()?hoy():hasta)+'T12:00'); while(d0<=d1){ meses.push(new Date(d0)); d0.setMonth(d0.getMonth()+1); } }
  const mesesV=meses.slice(-12), porMes=mesesV.map(d=>cs.filter(k=>toKey(k.fecha)===toKey(d))), maxM=Math.max(1,...porMes.map(l=>l.length));
  const catEq=k=>{const e=D.equipos.find(x=>x.id===k.equipo); return e?e.tipo:'Otro';};
  const prov=cs.filter(k=>k.atencion), anyd=prov.filter(k=>k.atencion==='AnyDesk'), sinAut=anyd.filter(k=>!k.autoriza||k.autoriza.startsWith('('));
  const confirmados=res.filter(k=>k.confirmado).length, autoCierre=res.filter(k=>k.cierre_auto).length;
  const nombreRango=f.periodo==='todo'?'Todo el historial':desde==='2000-01-01'?`Desde el inicio hasta el ${fmtDia(hasta)}`:`Del ${fmtDia(desde)} al ${fmtDia(hasta)}`;
  const filtrosTxt=[f.cat!=='todas'?'Equipos: '+CAT.cat(f.cat).nombre:'',f.falla!=='todas'?'Falla: '+f.falla:'',!veh&&f.prio!=='todas'?'Prioridad '+f.prio.toLowerCase():''].filter(Boolean).join(' · ');
  const qs=new URLSearchParams({desde,hasta,ambito:veh?'veh':'ti',...(f.cat!=='todas'?{cat:f.cat}:{}),...(f.falla!=='todas'?{falla:f.falla}:{}),...(!veh&&f.prio!=='todas'?{prio:f.prio}:{})});
  const enTaller=cs.filter(k=>k.estado==='En atención').length;
  v.innerHTML=`<div class="noprint">
    <h2>${veh?'Reportes de fallas de vehículos':'Reportes de tickets'}</h2>
    <p class="sub">${veh?'Fallas de los vehículos enviadas al taller: cuántas llegan, cuánto tardan en repararse y cuánto cuestan. No cuentan en los indicadores de PC Solution.':'Indicadores de los casos de soporte para el período que elijas: cuántos llegan, cuánto tardan, si se cumple el tiempo acordado con PC Solution y cuánto cuestan. Las fallas de vehículos se ven eligiendo «Vehículo».'}</p>
    <div class="toolbar">
      <select id="rpPer" aria-label="Período">${PERIODOS.map(([a,b])=>`<option value="${a}" ${f.periodo===a?'selected':''}>${b}</option>`).join('')}</select>
      ${f.periodo==='pers'?`<label class="hint">Desde <input type="date" id="rpDesde" value="${esc(f.desde)}"></label><label class="hint">Hasta <input type="date" id="rpHasta" value="${esc(f.hasta)}"></label>`:''}
      <select id="rpCat" aria-label="Categoría de equipo"><option value="todas">Todos los equipos</option>${CAT.CATEGORIAS.filter(c=>c.it||c.id==='Vehículo').map(c=>`<option value="${esc(c.id)}" ${f.cat===c.id?'selected':''}>${esc(c.nombre)}${c.id==='Vehículo'?' (taller)':''}</option>`).join('')}</select>
      <select id="rpFalla" aria-label="Tipo de falla"><option value="todas">Todo tipo de falla</option>${(veh?CAT.FALLAS_VEH:['Hardware','Software','Red','Impresión','Cámaras']).map(x=>`<option ${f.falla===x?'selected':''}>${x}</option>`).join('')}</select>
      <select id="rpPrio" aria-label="Prioridad" ${veh?'hidden':''}>${['todas','Alta','Media','Baja'].map(p=>`<option value="${p}" ${f.prio===p?'selected':''}>${p==='todas'?'Toda prioridad':'Prioridad '+p.toLowerCase()}</option>`).join('')}</select>
      <span class="sp"></span>
      <button class="btn sm" id="rpImp" type="button">Imprimir o guardar PDF</button>
      <a class="btn sm ghost" href="/api/exportar/casos?${esc(qs.toString())}">Exportar a Excel</a>
    </div></div>
  <div class="informe-rep">
    <div class="rep-cab"><div><b>Alimsa · ${veh?'Reporte de fallas de vehículos':'Reporte de tickets de soporte'}</b><br><span class="hint">${esc(nombreRango)}${filtrosTxt?' · '+esc(filtrosTxt):''}</span></div>
      <div class="hint" style="text-align:right">Generado por ${esc(D.yo.nombre)}<br>${fmt(new Date().toISOString())}</div></div>
    <div class="grid kpis">
      <div class="card kpi"><div class="lab">Tickets recibidos</div><div class="val">${cs.length}</div><div class="note">${anul.length?anul.length+' anulados no se cuentan':'Sin anulados'}</div></div>
      <div class="card kpi"><div class="lab">Resueltos</div><div class="val">${res.length}</div><div class="note">${pct(res.length,cs.length)} de los recibidos</div></div>
      ${veh?`<div class="card kpi"><div class="lab">Abiertos</div><div class="val">${abiertos.length}</div><div class="note">${abiertos.length-enTaller} sin enviar al taller</div></div>
      <div class="card kpi"><div class="lab">En el taller</div><div class="val">${enTaller}</div><div class="note">Enviados, sin reparación registrada</div></div>`
      :`<div class="card kpi"><div class="lab">Abiertos</div><div class="val">${abiertos.length}</div><div class="note ${vencidos.length?'sla-bad':''}">${vencidos.length} fuera del tiempo acordado</div></div>
      <div class="card kpi"><div class="lab">Resueltos a tiempo</div><div class="val">${pct(aTiempo,res.length)}</div><div class="note">${aTiempo} de ${res.length} resueltos</div></div>`}
      <div class="card kpi"><div class="lab">Tiempo promedio</div><div class="val">${res.length?dur(prom):'—'}</div><div class="note">Del reporte a ${veh?'la reparación':'la solución'}</div></div>
      <div class="card kpi"><div class="lab">Gasto</div><div class="val">${L(gasto)}</div><div class="note">${veh?res.length+(res.length===1?' reparación registrada':' reparaciones registradas'):cs.filter(k=>k.orden).length+' órdenes de compra'}</div></div>
    </div>
    <div class="grid two">
      <div class="card"><h3>Tickets por mes</h3>${cs.length&&mesesV.length?`
        <div class="bars">${porMes.map((l,i)=>`<div class="bar" title="${MES[mesesV[i].getMonth()]} ${mesesV[i].getFullYear()}: ${l.length} tickets · ${L(l.reduce((s,k)=>s+(k.monto||0),0))}"><span class="v">${l.length}</span><div style="height:${l.length/maxM*100}%"></div></div>`).join('')}</div>
        <div class="barl">${mesesV.map(d=>`<span>${MES[d.getMonth()].slice(0,3)}${mesesV.length>6?'':' '+String(d.getFullYear()).slice(2)}</span>`).join('')}</div>`:'<p class="hint">Sin tickets en este período.</p>'}</div>
      ${veh?`<div class="card"><h3>Por taller</h3>${barrasH(agrupar(k=>k.taller||null).map(([g,l])=>({l:g,n:l.length,tip:`${g}: ${l.length} casos · ${L(l.reduce((s,k)=>s+(k.monto||0),0))}`})),'Todavía no se ha enviado ningún vehículo al taller.')}</div>`:`<div class="card"><h3>Cumplimiento del tiempo acordado</h3>
        <div class="tablewrap"><table class="tabla-comp"><thead><tr><th>Prioridad (meta)</th><th>Resueltos</th><th>A tiempo</th><th>Promedio</th></tr></thead><tbody>
        ${['Alta','Media','Baja'].map(p=>{const l=res.filter(k=>k.prioridad===p), t=l.filter(k=>slaInfo(k).dentro).length; return `<tr><td>${prPill(p)} <small class="hint">${D.sla[p]} h</small></td><td class="code">${l.length}</td><td class="${l.length?(t===l.length?'sla-ok':'sla-bad'):''}">${l.length?pct(t,l.length):'—'}</td><td>${promDe(l)}</td></tr>`;}).join('')}
        </tbody></table></div>
        <p class="hint" style="margin-top:8px">Sirve para exigir a PC Solution los tiempos del contrato.</p></div>`}
      <div class="card"><h3>Por tipo de falla</h3>${barrasH(agrupar(k=>k.cat).map(([g,l])=>({l:g,n:l.length,tip:`${g}: ${l.length} tickets · promedio ${promDe(l)} · ${L(l.reduce((s,k)=>s+(k.monto||0),0))}`})))}</div>
      ${veh?'':`<div class="card"><h3>Por categoría de equipo</h3>${barrasH(agrupar(catEq).map(([g,l])=>{const c=CAT.cat(g); return {l:c.nombre,html:`<span aria-hidden="true">${c.icono}</span> ${esc(c.nombre)}`,n:l.length,tip:`${c.nombre}: ${l.length} tickets · promedio ${promDe(l)}`};}))}</div>`}
      <div class="card"><h3>${veh?'Vehículos con más fallas':'Equipos con más tickets'}</h3>${barrasH(agrupar(k=>k.equipo).slice(0,8).map(([g,l])=>({l:g,html:`<span class="code">${esc(g)}</span> ${esc(eqName(g))}`,n:l.length,tip:`${g} ${eqName(g)}: ${l.length} tickets · gasto ${L(l.reduce((s,k)=>s+(k.monto||0),0))}`})))}
        <p class="hint" style="margin-top:8px">Un equipo que se repite aquí es candidato a reemplazo.</p></div>
      <div class="card"><h3>Quién reporta</h3>${barrasH(agrupar(k=>k.quien).slice(0,8).map(([g,l])=>({l:g,n:l.length})))}</div>
      <div class="card"><h3>Estado de los tickets</h3>${barrasH(['Nuevo','Orden emitida','En atención','Resuelto','Cerrado','Anulado'].map(s=>({l:s,html:veh&&s==='En atención'?stPillK({ambito:'veh',estado:s}):stPill(s),n:todos.filter(k=>k.estado===s).length})).filter(r=>r.n))}</div>
      ${veh?'':`<div class="card"><h3>Atención de PC Solution</h3>
        <dl class="meta">
          <dt>Casos atendidos</dt><dd>${prov.length}</dd>
          <dt>Visitas</dt><dd>${prov.length-anyd.length}</dd>
          <dt>Sesiones AnyDesk</dt><dd>${anyd.length}${anyd.length?` · <span class="${sinAut.length?'sla-bad':'sla-ok'}">${sinAut.length} sin autorización registrada</span>`:''}</dd>
          <dt>Confirmados por el usuario</dt><dd>${confirmados} de ${res.length}</dd>
          <dt>Cerrados sin confirmar</dt><dd class="${autoCierre?'sla-bad':''}">${autoCierre}</dd>
          <dt>Gasto promedio por caso</dt><dd>${cs.filter(k=>k.orden).length?L(Math.round(gasto/cs.filter(k=>k.orden).length)):'—'}</dd>
        </dl></div>`}
    </div>
    <h3 style="margin:22px 0 10px">Detalle de tickets (${todos.length})</h3>
    ${tablaCasos([...todos].sort((a,b)=>new Date(b.fecha)-new Date(a.fecha)))}
  </div>`;
  const set=(k,val)=>{filtroRep[k]=val; render();};
  $('#rpPer').onchange=e=>{ if(e.target.value==='pers'&&!f.desde){ const [a,b]=rangoRep(); filtroRep.desde=a==='2000-01-01'?'':a; filtroRep.hasta=b>hoy()?hoy():b; } set('periodo',e.target.value); };
  const dd=$('#rpDesde'); if(dd) dd.onchange=e=>set('desde',e.target.value);
  const dh=$('#rpHasta'); if(dh) dh.onchange=e=>set('hasta',e.target.value);
  $('#rpCat').onchange=e=>{ if((e.target.value==='Vehículo')!==veh){ filtroRep.falla='todas'; filtroRep.prio='todas'; } set('cat',e.target.value); }; $('#rpFalla').onchange=e=>set('falla',e.target.value); $('#rpPrio').onchange=e=>set('prio',e.target.value);
  $('#rpImp').onclick=()=>window.print();
  bindRows(v);
}

// ---------- Etiquetas QR: al escanearlas se abre «Reportar falla» con el equipo ya elegido ----------
let etqSel=null;
const urlBase=()=>(D.url||location.origin).replace(/\/+$/,'');
const urlEquipo=id=>urlBase()+'/#'+encodeURIComponent(id);
function vEtiquetas(v){
  const activos=D.equipos.filter(e=>e.activo);
  const lista=etqSel?activos.filter(e=>etqSel.includes(e.id)):activos;
  const seguro=urlBase().startsWith('https://');
  v.innerHTML=`<div class="noprint">
    <h2>Etiquetas QR ${lista.length&&lista.every(e=>e.tipo==='Vehículo')?'de los vehículos':'de los equipos'}</h2>
    <p class="sub">Pega cada etiqueta en su equipo. Quien la escanee con la cámara del celular entra al programa con «Reportar falla» y el equipo ya elegido; si no ha iniciado sesión, primero se le pide el usuario.</p>
    <div class="toolbar"><button class="btn sm ghost" id="volverInv" type="button">← Inventario</button>
      ${etqSel?'<button class="btn sm ghost" id="verTodas" type="button">Ver todos los equipos</button>':''}
      <span class="sp"></span><button class="btn sm" id="imprimirEtq" type="button">Imprimir o guardar PDF</button></div>
    <p class="hint" style="margin-bottom:14px">Dirección de los códigos: <span class="code">${esc(urlBase())}</span>${seguro?'':' — <span class="sla-bad">no es la dirección segura (HTTPS): estos códigos solo funcionarán dentro de la red de la oficina. Configura «url_publica» en config.json.</span>'}</p>
  </div>
  ${lista.length?`<div class="etiquetas">${lista.map(e=>`<div class="etq">
      ${qrSVG(urlEquipo(e.id),{margen:2,clase:'qrcod'})}
      <div class="etq-txt"><div class="etq-id">${esc(e.id)}</div><div class="etq-nom">${esc(e.nombre)}</div>${e.tipo==='Vehículo'&&(e.ficha||{}).placa?`<div class="etq-ub"><b>Placa ${esc(e.ficha.placa)}</b></div>`:e.ubic?`<div class="etq-ub">${esc(e.ubic)}</div>`:''}
        <div class="etq-pie">Escanea para reportar una falla<br><b>Alimsa Soporte</b></div></div></div>`).join('')}</div>`
    :'<p class="empty">No hay equipos activos.</p>'}`;
  $('#volverInv').onclick=()=>{ tab='inventario'; render(); };
  const vt=$('#verTodas'); if(vt) vt.onclick=()=>{ etqSel=null; render(); };
  $('#imprimirEtq').onclick=()=>window.print();
}
// ---------- Automatizaciones ----------
function listaAvisos(lista){
  if(!lista.length) return '<p class="empty">Todavía no hay avisos enviados.</p>';
  return lista.map(a=>{const r=D.reglas.find(x=>x.id===a.regla)||{nombre:''};return `<div class="logrow"><time>${fmt(a.fecha)}</time><span class="code">${esc(a.regla)}</span><div><div>${esc(a.texto)}</div><div class="para">Para: ${esc(a.para)} · ${esc(r.nombre)}${a.externos?` · Celular: ${esc(a.externos)}`:''}</div></div></div>`;}).join('');
}
function vAuto(v){
  const puede=['asistente','gerente'].includes(D.yo.rol);
  const lista=filtroLog==='todas'?D.avisos:D.avisos.filter(a=>a.regla===filtroLog);
  v.innerHTML=`<h2>Automatizaciones</h2>
  <p class="sub">El servidor revisa los casos, los hallazgos y el calendario cada minuto y envía los avisos solo: aparecen en la campana del programa y, si la persona lo configuró en «Mi cuenta», también en su celular. Cada regla responde a un hallazgo de la auditoría.</p>
  <div class="tablewrap"><table><thead><tr><th>Regla</th><th>Cuándo se activa</th><th>Qué hace</th><th>Hallazgo</th><th>Activa</th></tr></thead><tbody>
  ${D.reglas.map(r=>`<tr><td><span class="code">${esc(r.id)}</span><br><b>${esc(r.nombre)}</b></td><td>${esc(r.cuando)}</td><td>${esc(r.accion)}</td><td class="wrap">${hzRef(r.hallazgo)}</td><td><label class="sw"><input type="checkbox" data-r="${esc(r.id)}" ${r.activa?'checked':''} ${puede?'':'disabled'} aria-label="Activar ${esc(r.nombre)}"><span class="t"></span><span>${r.activa?'Sí':'No'}</span></label></td></tr>`).join('')}
  </tbody></table></div>
  <h2 style="font-size:17px">Registro de avisos enviados</h2>
  <div class="toolbar"><select id="fLog" aria-label="Filtrar por regla"><option value="todas">Todas las reglas</option>${D.reglas.map(r=>`<option value="${esc(r.id)}" ${filtroLog===r.id?'selected':''}>${esc(r.id)} · ${esc(r.nombre)}</option>`).join('')}</select><span class="sp"></span><a class="btn sm ghost" href="/api/exportar/avisos">Exportar a Excel</a></div>
  <div class="card">${listaAvisos(lista.slice(0,100))}</div>`;
  v.querySelectorAll('input[data-r]').forEach(i=>i.onchange=()=>hacer(()=>api('/api/reglas/'+i.dataset.r,{body:{activa:i.checked}})));
  $('#fLog').onchange=e=>{filtroLog=e.target.value;render();};
}
function vAvisos(v){
  v.innerHTML=`<h2>Avisos recibidos</h2><p class="sub">Lo que el sistema te envió automáticamente: órdenes de compra, recordatorios de plazo y reaperturas.</p><div class="card">${listaAvisos(D.avisos||[])}</div>`;
}

// ---------- Programa de auditoría: resumen, planificación, controles, evaluación, ISO, riesgos, plan de acción y dictamen ----------
const AU=window.AlimsaAud;
let subAud='resumen', fRg=null, fAcc={estado:'',prio:''};
const SUBAUD=[['resumen','Resumen ejecutivo'],['plan','Planificación y alcance'],['controles','Matriz de controles'],['eval','Evaluación funcional y técnica'],['iso','Seguridad ISO/IEC 27001'],['hallazgos','Hallazgos'],['riesgos','Matriz de riesgos'],['acciones','Plan de acción'],['dictamen','Dictamen final']];
const AD=()=>D.aud||{items:[],plan:{},conclusion:{},dictamen:{}};
const itemsAud=t=>AD().items.filter(x=>x.tipo===t);
const esAud=()=>D.yo.rol==='auditor';
const pctTxt=n=>n==null?'—':n+' %';
const DIS_CLS={'Documentado':'s-resuelto','Declarativo':'s-orden','Sin soporte':'p-alta','No existe':'p-alta','Sin evaluar':'s-cerrado'};
const RES_CLS={'Cumple':'s-resuelto','Cumple parcialmente':'s-orden','No cumple':'p-alta','No aplica':'s-cerrado','No evaluado':'s-cerrado'};
const ACC_CLS={'Por programar':'s-cerrado','Programada':'s-nuevo','En proceso':'s-atencion','Implementada (pendiente de verificar)':'s-orden','Cerrada con evidencia':'s-resuelto','Descartada':'s-anulado'};
const NIV_CLS={'Bajo':'nv-bajo','Medio':'nv-medio','Alto':'nv-alto','Crítico':'nv-critico'};
const CAL_CLS={'Sin concluir':'s-cerrado','Adecuado':'s-resuelto','Adecuado con observaciones':'s-orden','Inadecuado':'p-alta'};
const OP_CLS={'Sin emitir':'s-cerrado','Favorable':'s-resuelto','Favorable con salvedades':'s-orden','Desfavorable':'p-alta','Abstención de opinión':'s-cerrado'};
const prioPill=p=>p?pill(p,'p-'+String(p).toLowerCase()):'—';
const nivelRg=r=>AU.calificado(r)?AU.nivel(r.prob,r.impacto):null;
const vivo=r=>r.estado!=='Descartado';
const AYUDA={
  diseno:'Documentado: existe por escrito y hay evidencia. Declarativo: solo lo afirman. Sin soporte: dicen que existe, pero no hay prueba. No existe: el control no está.',
  eficacia:'Si se probó que el control funciona en la práctica (no solo que existe).',
  hallazgo:'Código del hallazgo (A-01, H-01…). Si son varios, sepáralos con coma.',
  criterio:'Lo que debería pasar según la norma, la política o el requisito.',
  procedimiento:'Cómo se probó: pasos, datos usados, quién lo observó.',
  prob:'1 = muy improbable · 5 = casi seguro',
  impacto:'1 = mínimo · 5 = muy grave para la operación',
  justificacion:'Por qué se eligió esa probabilidad y ese impacto. Sin justificación el riesgo queda «sin calificar».',
  evidencia_ref:'Obligatoria para «Cerrada con evidencia»: acta, foto, factura, captura, código de evidencia…'
};

function vAuditoria(v){
  if(!esAud()){ tab='planacc'; return vPlanAcc(v); } // la empresa solo ve su plan de acción
  if(!D.aud){ return vHallazgos(v); }
  const idx=AU.indice(itemsAud('control'));
  v.innerHTML=`<div class="audtop"><div><h2 style="margin:0">Auditoría informática</h2><p class="sub" style="margin:2px 0 0">Del plan al dictamen: controles, pruebas, hallazgos, riesgos y plan de acción en un solo lugar.</p></div>
    <span class="idxbadge ${idx==null?'':idx>=75?'ok':idx>=50?'warn':'bad'}" title="Promedio del sustento de los controles evaluados">Índice de sustento <b>${pctTxt(idx)}</b></span></div>
  <nav class="chips subaud" aria-label="Secciones de la auditoría">${SUBAUD.map(([k,n])=>`<button type="button" class="chip ${k===subAud?'on':''}" data-s="${k}" aria-pressed="${k===subAud}">${n}</button>`).join('')}</nav>
  ${barraEjemplo()}<div id="audBody"></div>`;
  v.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{subAud=b.dataset.s;render();});
  const ce=$('#ejCargar'); if(ce) ce.onclick=()=>{ if(confirm('Se llenará todo el programa con un ejemplo basado en los hallazgos de Alimsa: controles evaluados, pruebas, riesgos calificados, plan de acción, conclusión y dictamen en borrador.\n\nCada registro queda marcado «ejemplo». ¿Continuar?')) hacer(()=>api('/api/aud/ejemplo/cargar',{body:{}})); };
  const cb=$('#ejBorrar'); if(cb) cb.onclick=()=>{ if(confirm('Se borrarán los registros que siguen siendo de ejemplo. Lo que ya editaste se conserva. ¿Continuar?')) hacer(()=>api('/api/aud/ejemplo/borrar',{body:{}})); };
  ({resumen:aResumen,plan:aPlan,controles:aControles,eval:aEval,iso:aIso,hallazgos:vHallazgos,riesgos:aRiesgos,acciones:aAcciones,dictamen:aDictamen}[subAud]||aResumen)($('#audBody'));
}

// --- datos de ejemplo ---
const docsAud=()=>['plan','conclusion','dictamen'].map(k=>AD()[k]||{});
const nEjemplo=()=>AD().items.filter(x=>x.ejemplo).length+docsAud().filter(d=>d.ejemplo).length;
function barraEjemplo(){
  const n=nEjemplo(), vacio=!AD().items.length&&!docsAud().some(d=>Object.keys(d).length);
  if(n) return `<div class="demo" style="justify-content:space-between;margin:0 0 16px"><span><b>Estás viendo datos de ejemplo</b> (${n} registros marcados «ejemplo»). Si editas uno, deja de ser ejemplo y se conserva.</span>${esAud()?'<button class="btn sm ghost" id="ejBorrar" type="button">Borrar ejemplo</button>':''}</div>`;
  if(vacio&&esAud()) return `<div class="demo" style="justify-content:space-between;margin:0 0 16px"><span>El programa está vacío. ¿Quieres ver cómo se ve todo lleno? Carga un ejemplo basado en los hallazgos de Alimsa y bórralo cuando quieras.</span><button class="btn sm" id="ejCargar" type="button">Cargar ejemplo</button></div>`;
  return '';
}

// --- piezas comunes ---
function campoAud(c,val,ro){
  const n=`name="${c.k}"`, dis=ro?'disabled':'', ay=AYUDA[c.k]?`<small>${esc(AYUDA[c.k])}</small>`:'';
  if(c.t==='opc') return `<label class="f">${esc(c.l)}${ay}<select ${n} ${dis}>${c.o.map(o=>`<option value="${esc(o)}" ${o===String(val??'')?'selected':''}>${esc(o===''?'Sin calificar':o)}</option>`).join('')}</select></label>`;
  if(c.t==='largo') return `<label class="f">${esc(c.l)}${ay}<textarea ${n} rows="3" maxlength="3000" ${c.req?'required':''} ${dis}>${esc(val||'')}</textarea></label>`;
  if(c.t==='fecha') return `<label class="f">${esc(c.l)}<input type="date" ${n} value="${esc(val||'')}" ${dis}></label>`;
  if(c.t==='iso') return `<fieldset class="fs isobox"><legend>${esc(c.l)}</legend><div>${Object.entries(AU.ISO).map(([k,t])=>`<label><input type="checkbox" name="iso" value="${k}" ${(val||[]).includes(k)?'checked':''} ${dis}> <span class="code">${k}</span> ${esc(t)}</label>`).join('')}</div></fieldset>`;
  return `<label class="f">${esc(c.l)}${ay}<input ${n} maxlength="${c.max||300}" value="${esc(val||'')}" ${c.k==='hallazgo'?'list="dlHz"':''} ${c.req?'required':''} ${dis}></label>`;
}
const valAud=(c,v)=>c.t==='iso'?(v||[]).join(', '):(c.k==='prob'||c.k==='impacto')&&!v?'Sin calificar':v;
function dlAud(campos,d){ return `<dl class="meta">${campos.map(c=>{const x=valAud(c,d[c.k]); return x?`<dt>${esc(c.l)}</dt><dd class="pl">${esc(x)}</dd>`:'';}).join('')}</dl>`; }
// Código de hallazgo con su descripción (acepta varios códigos separados por coma)
const hzDe=c=>(D.hallazgos||[]).find(h=>h.codigo===c);
const hzCods=v=>String(v||'').split(/[,;]/).map(x=>x.trim()).filter(Boolean);
const hzRef=v=>{const cs=hzCods(v); return cs.length?cs.map(c=>{const h=hzDe(c);return `<span class="hzref"><span class="code">${esc(c)}</span>${h?`<small>${esc(h.hallazgo)}</small>`:''}</span>`;}).join(''):'<span class="code">—</span>';};
const hzTxt=v=>{const cs=hzCods(v); return cs.length?cs.map(c=>{const h=hzDe(c);return c+(h?' · '+h.hallazgo:'');}).join('; '):'—';};
const FIRMAS={auditores:['Dariel Mencia','Roberto Figueroa','Edgar Paz'],empresa:['Gerente General','Subgerente']};
const firmas=()=>`<section class="firmas2"><h3>Firmas</h3>
  <p class="flab">Por el equipo auditor</p><div class="firmas f3">${FIRMAS.auditores.map(n=>`<div>${esc(n)}<br><small>Auditor</small></div>`).join('')}</div>
  <p class="flab">Por Alimsa</p><div class="firmas f2">${FIRMAS.empresa.map(n=>`<div>&nbsp;<br><small>${esc(n)}</small></div>`).join('')}</div></section>`;
// Código COBIT con su descripción (HTML para pantalla; cobitTxt para tablas impresas)
const cobRef=v=>{const l=AU.cobitLista(v); return l.length?l.map(x=>`<span class="hzref"><span class="code">${esc(x.codigo)}</span>${x.desc?`<small>${esc(x.desc)}</small>`:''}</span>`).join(''):`<span class="code">${esc(v||'—')}</span>`;};
const cobTxt=v=>v?AU.cobitTxt(v):'—';
const dlHz=()=>`<datalist id="dlHz">${(D.hallazgos||[]).map(h=>`<option value="${esc(h.codigo)}">${esc(h.hallazgo)}</option>`).join('')}</datalist>`;
function formAud(tipo,x,pre){
  const T=AU.TIPOS[tipo], ed=esAud(), nuevo=!x;
  const resp=!ed&&tipo==='accion'&&x&&!['Cerrada con evidencia','Descartada'].includes(x.estado);
  const d=x||Object.assign(Object.fromEntries(T.campos.map(c=>[c.k,c.t==='iso'?[]:c.t==='opc'?c.o[0]:''])),pre||{});
  let campos=null;
  if(ed) campos=T.campos.map(c=>campoAud(c,d[c.k])).join('');
  else if(resp) campos=`${dlAud(T.campos.filter(c=>!['estado','evidencia_ref'].includes(c.k)),d)}
    ${campoAud({...T.campos.find(c=>c.k==='estado'),o:AU.ESTADOS_ACC.slice(0,4)},d.estado)}${campoAud(T.campos.find(c=>c.k==='evidencia_ref'),d.evidencia_ref)}
    <p class="hint">Avanza el estado y anota la evidencia. Verificarla y cerrar la acción lo hace el auditor.</p>`;
  const nv=tipo==='riesgo'&&x?nivelRg(x):null;
  abrirDrawer(nuevo?`Nuevo registro: ${esc(T.nombre.toLowerCase())}`:`${esc(x.codigo)} · ${esc(T.nombre)}`, `
    ${x?`<p class="hint">Registrado por ${esc(x.creado_por||'—')} el ${fmt(x.creado)}${x.actualizado?` · modificado por ${esc(x.actualizado_por)} el ${fmt(x.actualizado)}`:''}.</p>`:''}
    ${nv?`<p>${pill('Nivel '+nv.s+' · '+nv.n,NIV_CLS[nv.n])}</p>`:''}
    ${campos==null?dlAud(T.campos,d)+(ed?'':'<p class="hint">Solo el auditor modifica este registro.</p>'):`<form id="fAud" class="stack">${campos}${dlHz()}<div><button class="btn" type="submit">${nuevo?'Registrar':'Guardar cambios'}</button></div></form>`}
    ${ed&&x?`<p class="hint">Nada se borra: para retirar un registro cambia su estado o resultado (No existe, No aplica, Descartado). Todo queda en la bitácora.</p>`:''}`,
    dr=>{const f=dr.querySelector('#fAud'); if(f) f.onsubmit=ev=>{ev.preventDefault(); const fd=new FormData(f); const body=Object.fromEntries(fd); body.iso=fd.getAll('iso');
      hacer(()=>api(nuevo?'/api/aud/'+tipo:'/api/aud/item/'+x.id,{method:nuevo?'POST':'PUT',body}),cerrar);};});
}
function tablaAud(lista,cols,vacio){
  if(!lista.length) return `<div class="tablewrap"><p class="empty">${vacio||'Sin registros.'}</p></div>`;
  return `<div class="tablewrap"><table><thead><tr>${cols.map(c=>`<th>${c[0]}</th>`).join('')}</tr></thead><tbody>
  ${lista.map(x=>`<tr class="click" data-a="${x.id}" tabindex="0">${cols.map((c,i)=>`<td class="${c[2]||''}">${c[1](x)}${i===0&&x.ejemplo?'<br><small class="ejm">ejemplo</small>':''}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function bindAud(v,tipo){ v.querySelectorAll('tr[data-a],[data-ac]').forEach(r=>{const id=+(r.dataset.a||r.dataset.ac); const x=AD().items.find(y=>y.id===id); if(!x) return; r.onclick=()=>formAud(x.tipo,x); r.onkeydown=e=>{if(e.key==='Enter')formAud(x.tipo,x);};}); }
function generar(que,txt){ if(confirm(txt)) hacer(()=>api('/api/aud/generar/'+que,{body:{}})); }
const kpi=(lab,val,note,cls)=>`<div class="card kpi"><div class="lab">${lab}</div><div class="val ${cls||''}">${val}</div><div class="note">${note}</div></div>`;
const docForm=(id,clave,d,extra)=>`<form id="${id}" class="stack">${AU.DOCS[clave].map(c=>campoAud(c,d[c.k])).join('')}${extra||''}<div class="toolbar" style="margin:0"><button class="btn" type="submit">Guardar</button></div></form>`;
function guardarDoc(form,clave){ form.onsubmit=ev=>{ev.preventDefault(); hacer(()=>api('/api/aud/doc/'+clave,{body:Object.fromEntries(new FormData(form))}));}; }
const porEstado=(lista,k,opts)=>opts.map(o=>[o,lista.filter(x=>x[k]===o).length]);

// --- cálculo común para resumen, dictamen e informe ---
function estadoAud(){
  const C=itemsAud('control'), E=itemsAud('eval'), Rg=itemsAud('riesgo').filter(vivo), A=itemsAud('accion'), H=resumenHz();
  const Ee=E.filter(e=>!['No aplica','No evaluado'].includes(e.resultado));
  const cal=Rg.filter(AU.calificado), altos=cal.filter(r=>['Alto','Crítico'].includes(nivelRg(r).n));
  const Av=A.filter(a=>a.estado!=='Descartada'), cerr=Av.filter(a=>a.estado==='Cerrada con evidencia');
  return {C,E,Ee,Rg,A,Av,cerr,cal,altos,H,idx:AU.indice(C),ev:C.filter(c=>AU.sustento(c)!=null),
    cumple:Ee.filter(e=>e.resultado==='Cumple').length,plan:AD().plan||{},concl:AD().conclusion||{},dict:AD().dictamen||{}};
}

// --- Resumen ejecutivo ---
function aResumen(v){
  const S=estadoAud();
  const pasos=[
    ['Planificación y alcance definidos',!!(S.plan.objetivo&&S.plan.alcance),'plan'],
    ['Controles evaluados',S.C.length&&S.ev.length===S.C.length,'controles',`${S.ev.length} de ${S.C.length}`],
    ['Evaluación funcional y técnica con conclusión',S.concl.calificacion&&S.concl.calificacion!=='Sin concluir','eval'],
    ['Hallazgos documentados',S.H.hz.length>0,'hallazgos',`${S.H.hz.length}`],
    ['Riesgos calificados',S.Rg.length&&S.cal.length===S.Rg.length,'riesgos',`${S.cal.length} de ${S.Rg.length}`],
    ['Plan de acción con responsables',S.Av.length&&S.Av.every(a=>a.responsable),'acciones',`${S.Av.length} acciones`],
    ['Dictamen final emitido',S.dict.estado==='Emitido','dictamen',S.dict.opinion&&S.dict.opinion!=='Sin emitir'?S.dict.opinion:'']
  ];
  const dis=porEstado(S.C,'diseno',AU.DISENO), dmax=Math.max(1,...dis.map(x=>x[1]));
  const acc=porEstado(S.A,'estado',AU.ESTADOS_ACC), amax=Math.max(1,...acc.map(x=>x[1]));
  v.innerHTML=`<div class="grid kpis">
    ${kpi('Índice de sustento',pctTxt(S.idx),`${S.ev.length} de ${S.C.length} controles evaluados`)}
    ${kpi('Pruebas que cumplen',S.Ee.length?Math.round(S.cumple/S.Ee.length*100)+' %':'—',`${S.cumple} de ${S.Ee.length} pruebas evaluadas`)}
    ${kpi('Hallazgos abiertos',S.H.hz.length-S.H.ok,`${S.H.ok} de ${S.H.hz.length} cumplidos`)}
    ${kpi('Riesgos altos o críticos',S.altos.length,`${S.Rg.length-S.cal.length} pendientes de calificación`,S.altos.length?'sla-bad':'')}
    ${kpi('Acciones cerradas con evidencia',S.Av.length?Math.round(S.cerr.length/S.Av.length*100)+' %':'—',`${S.cerr.length} de ${S.Av.length} acciones`)}
    ${kpi('Dictamen',esc(S.dict.estado==='Emitido'?S.dict.opinion:'Borrador'),S.dict.estado==='Emitido'?'Emitido el '+fDia(S.dict.emitido):'Aún no emitido')}
  </div>
  <div class="grid two">
    <div class="card"><h3 style="margin:0 0 10px;font-size:16px">Avance del programa de auditoría</h3>
      <ol class="pasos">${pasos.map(([t,ok,s,n])=>`<li class="${ok?'ok':''}"><button type="button" class="lnk" data-ir="${s}"><span class="ck" aria-hidden="true">${ok?'✓':''}</span><span>${t}</span>${n?`<small>${esc(n)}</small>`:''}</button><span class="vh">${ok?'completo':'pendiente'}</span></li>`).join('')}</ol></div>
    <div class="card"><h3 style="margin:0 0 10px;font-size:16px">Sustento del diseño de los controles</h3>
      ${dis.map(([o,n])=>`<div class="hrow" title="${esc(o)}: ${n}"><span>${pill(o,DIS_CLS[o])}</span><div class="track"><div class="fill" style="width:${n/dmax*100}%"></div></div><span class="n">${n}</span></div>`).join('')}
      <h3 style="margin:16px 0 10px;font-size:16px">Plan de acción por estado</h3>
      ${acc.map(([o,n])=>`<div class="hrow" title="${esc(o)}: ${n}"><span>${esc(o)}</span><div class="track"><div class="fill" style="width:${n/amax*100}%"></div></div><span class="n">${n}</span></div>`).join('')}
    </div>
  </div>
  <div class="toolbar" style="margin-top:16px"><span class="sp"></span><button class="btn sm" id="verFinal" type="button">Ver informe final con dictamen (PDF)</button></div>`;
  v.querySelectorAll('[data-ir]').forEach(b=>b.onclick=()=>{subAud=b.dataset.ir;render();});
  $('#verFinal').onclick=()=>{tab='infinal';render();window.scrollTo(0,0);};
}

// --- Planificación y alcance ---
const PLAN_BASE={entidad:'Alimsa, San Pedro Sula',tipo:'Auditoría informática: gestión de TI, soporte y seguridad de la información',criterios:'COBIT 2019 (gobierno y gestión de TI)\nISO/IEC 27001:2022, Anexo A (controles de seguridad de la información)\nPolíticas y procedimientos internos de Alimsa',
  metodologia:'Entrevistas, observación directa, revisión documental, inspección de equipos, pruebas funcionales y técnicas del sistema Alimsa Soporte, y análisis de riesgos (probabilidad × impacto).'};
function aPlan(v){
  const p=AD().plan||{}, vacio=!Object.keys(p).some(k=>AU.DOCS.plan.some(c=>c.k===k&&p[k]));
  if(!esAud()){ v.innerHTML=`<div class="card">${vacio?'<p class="empty">El auditor aún no ha registrado la planificación.</p>':dlAud(AU.DOCS.plan,p)}</div>`; return; }
  v.innerHTML=`<p class="sub">Qué se audita, para qué, con qué criterios y en qué período. Esta sección encabeza el informe final.${p.actualizado?` Última modificación: ${esc(p.por)}, ${fmt(p.actualizado)}.`:''}</p>
  <div class="card">${docForm('fPlan','plan',vacio?PLAN_BASE:p)}</div>`;
  guardarDoc($('#fPlan'),'plan');
}

// --- Matriz de controles ---
function aControles(v){
  const L=itemsAud('control'), S=estadoAud(), n=k=>L.filter(c=>c.diseno===k).length;
  v.innerHTML=`<p class="sub">Los controles que Alimsa debería tener, con su referencia COBIT e ISO/IEC 27001, la prueba que los verifica y el sustento encontrado. <b>Documentado</b> vale 100 %, <b>Declarativo</b> 50 %, <b>Sin soporte</b> o <b>No existe</b> 0 %. El índice promedia solo los controles ya evaluados.</p>
  <div class="grid kpis">
    ${kpi('Índice de sustento',pctTxt(S.idx),`${S.ev.length} de ${L.length} evaluados`)}
    ${kpi('Documentados',n('Documentado'),'con evidencia escrita')}
    ${kpi('Declarativos',n('Declarativo'),'solo afirmados')}
    ${kpi('Sin soporte o inexistentes',n('Sin soporte')+n('No existe'),'0 % de sustento',n('Sin soporte')+n('No existe')?'sla-bad':'')}
  </div>
  <div class="toolbar" style="margin-top:16px">
    ${esAud()?`<button class="btn sm" id="nuevoC" type="button">Nuevo control</button><button class="btn sm ghost" id="genC" type="button">Cargar controles sugeridos</button>`:''}
    <span class="sp"></span><a class="btn sm ghost" href="/api/exportar/controles">Exportar a Excel</a></div>
  ${tablaAud(L,[['Código',c=>`<span class="code">${esc(c.codigo)}</span>`],['Control',c=>esc(c.control),'wrap'],['Área',c=>esc(c.area)],['COBIT',c=>cobRef(c.cobit),'wrap'],
    ['ISO 27001',c=>`<span class="code">${esc((c.iso||[]).join(', ')||'—')}</span>`],['Diseño',c=>pill(c.diseno,DIS_CLS[c.diseno])],['Eficacia',c=>esc(c.eficacia)],['Sustento',c=>pctTxt(AU.sustento(c))],['Hallazgo',c=>hzRef(c.hallazgo),'wrap']],
    esAud()?'Aún no hay controles. Usa «Cargar controles sugeridos» para empezar con los 16 controles que responden a los hallazgos de Alimsa.':'El auditor aún no ha registrado controles.')}
  <p class="hint" style="margin-top:10px">Toca un control para ${esAud()?'evaluarlo o editarlo':'ver su detalle'}.</p>`;
  bindAud(v);
  if(esAud()){ $('#nuevoC').onclick=()=>formAud('control'); $('#genC').onclick=()=>generar('controles','Se agregarán los controles sugeridos para Alimsa que aún no estén en la matriz. Llegan «Sin evaluar»: tú registras el sustento de cada uno. ¿Continuar?'); }
}

// --- Evaluación funcional y técnica, con su conclusión ---
function sugerirConcl(){
  const S=estadoAud(), E=S.Ee, c=k=>E.filter(e=>e.resultado===k).length, por=t=>E.filter(e=>e.tipo_ev===t).length;
  if(!E.length) return {calificacion:'Sin concluir',texto:'Aún no hay pruebas evaluadas para concluir.'};
  const nc=c('No cumple'), cp=c('Cumple parcialmente'), cu=c('Cumple');
  const cal=!nc&&!cp?'Adecuado':nc/E.length>=0.3?'Inadecuado':'Adecuado con observaciones';
  const obs=E.filter(e=>e.resultado!=='Cumple').map(e=>`${e.codigo} ${e.aspecto} (${e.resultado.toLowerCase()})`);
  const cierre={'Adecuado':'El sistema y los controles técnicos evaluados funcionan conforme a los criterios definidos.',
    'Adecuado con observaciones':'El sistema funciona en lo esencial, pero las observaciones señaladas deben corregirse para cumplir por completo los criterios definidos.',
    'Inadecuado':'Las deficiencias encontradas no permiten concluir que el sistema y los controles técnicos funcionen conforme a los criterios definidos.'}[cal];
  return {calificacion:cal,texto:`Se ejecutaron ${E.length} pruebas: ${por('Funcional')} funcionales y ${por('Técnica')} técnicas. ${cu} ${cu===1?"cumple":"cumplen"}, ${cp} ${cp===1?"cumple":"cumplen"} parcialmente y ${nc} no ${nc===1?"cumple":"cumplen"}.${obs.length?`\n\nPruebas con observaciones: ${obs.join('; ')}.`:''}\n\n${cierre}`};
}
function cuadroConcl(c,editable){
  if(editable) return `<section class="concl"><h3>Conclusión de la evaluación funcional y técnica</h3>
    <form id="fConcl" class="stack">${AU.DOCS.conclusion.map(x=>campoAud(x,c[x.k])).join('')}
    <div class="toolbar" style="margin:0"><button class="btn" type="submit">Guardar conclusión</button><button class="btn ghost" id="sugConcl" type="button">Sugerir texto con los resultados</button></div></form>
    ${c.actualizado?`<p class="hint" style="margin:8px 0 0">Última modificación: ${esc(c.por)}, ${fmt(c.actualizado)}.</p>`:''}</section>`;
  return `<section class="concl"><h3>Conclusión de la evaluación funcional y técnica</h3>
    <p>${pill(c.calificacion||'Sin concluir',CAL_CLS[c.calificacion||'Sin concluir'])}</p><p class="pl" style="margin:0">${esc(c.texto||'El auditor aún no ha registrado la conclusión.')}</p></section>`;
}
function aEval(v){
  const L=itemsAud('eval'), c=AD().conclusion||{}, ed=esAud();
  const tabla=t=>tablaAud(L.filter(e=>e.tipo_ev===t),[['Código',e=>`<span class="code">${esc(e.codigo)}</span>`],['Aspecto evaluado',e=>esc(e.aspecto),'wrap'],['Criterio',e=>esc(e.criterio||'—'),'wrap'],['Resultado',e=>pill(e.resultado,RES_CLS[e.resultado])],['Observación',e=>esc(e.observacion||'—'),'wrap'],['Evidencia',e=>`<span class="code">${esc(e.evidencia||'—')}</span>`]],`Sin pruebas ${t==='Funcional'?'funcionales':'técnicas'} registradas.`);
  v.innerHTML=`<p class="sub"><b>Funcional:</b> el sistema hace lo que debe (reportar, asignar, avisar, cerrar). <b>Técnica:</b> cómo está construido y protegido (accesos, cifrado, respaldos, bitácora). Cada prueba registra el criterio, cómo se probó, el resultado y la evidencia.</p>
  <div class="chips">${porEstado(L,'resultado',AU.RESULTADO).map(([o,n])=>`<span class="chip" style="cursor:default">${esc(o)} <b>${n}</b></span>`).join('')}</div>
  <div class="toolbar">${ed?`<button class="btn sm" id="nuevoEF" type="button">Nueva prueba funcional</button><button class="btn sm" id="nuevoET" type="button">Nueva prueba técnica</button>`:''}<span class="sp"></span><a class="btn sm ghost" href="/api/exportar/evaluacion">Exportar a Excel</a></div>
  <h3 class="audh">Evaluación funcional</h3>${tabla('Funcional')}
  <h3 class="audh">Evaluación técnica</h3>${tabla('Técnica')}
  ${cuadroConcl(c,ed)}`;
  bindAud(v);
  if(ed){
    $('#nuevoEF').onclick=()=>formAud('eval',null,{tipo_ev:'Funcional'}); $('#nuevoET').onclick=()=>formAud('eval',null,{tipo_ev:'Técnica'});
    const f=$('#fConcl'); guardarDoc(f,'conclusion');
    $('#sugConcl').onclick=()=>{ const s=sugerirConcl(); if(f.texto.value.trim()&&!confirm('Esto reemplaza el texto actual de la conclusión. ¿Continuar?')) return; f.calificacion.value=s.calificacion; f.texto.value=s.texto; toast('Revisa el texto y toca Guardar conclusión'); };
  }
}

// --- Seguridad ISO/IEC 27001 ---
function temasIso(){ const C=itemsAud('control'); return AU.TEMAS_ISO.map(t=>{ const cs=C.filter(c=>(c.iso||[]).some(r=>t.iso.includes(r))); return {...t,cs,pct:AU.indice(cs),lect:AU.lecturaTema(cs)}; }); }
function aIso(v){
  const T=temasIso();
  v.innerHTML=`<p class="sub">Lectura de los controles de auditoría agrupados por tema de seguridad y su referencia al Anexo A de ISO/IEC 27001:2022. El porcentaje es el sustento promedio de los controles evaluados de cada tema.</p>
  <div class="tablewrap"><table><thead><tr><th>Tema</th><th>Anexo A</th><th>Controles</th><th>Sustento</th><th>Lectura</th></tr></thead><tbody>
  ${T.map(t=>`<tr><td><b>${esc(t.tema)}</b></td><td class="code" style="white-space:normal">${t.iso.map(r=>`<span title="${esc(AU.ISO[r])}">${r}</span>`).join(', ')}</td>
    <td>${t.cs.map(c=>`<button type="button" class="cchip ${DIS_CLS[c.diseno]}" data-ac="${c.id}" title="${esc(c.control)} · ${esc(c.diseno)}">${esc(c.codigo)}</button>`).join(' ')||'—'}</td>
    <td>${pctTxt(t.pct)}</td><td class="wrap">${esc(t.lect)}</td></tr>`).join('')}
  </tbody></table></div>
  <p class="aviso-iso"><b>Importante:</b> esta lectura resume el sustento de los controles revisados en la auditoría. No emite ni simula una certificación ISO/IEC 27001, que solo otorga un organismo de certificación acreditado.</p>`;
  bindAud(v);
}

// --- Matriz de riesgos ---
const NIVELES=['Crítico','Alto','Medio','Bajo'];
const NIV_VAR={'Bajo':'--rk-bajo','Medio':'--rk-medio','Alto':'--rk-alto','Crítico':'--rk-crit'};
const ESC_P=['','Rara','Improbable','Posible','Probable','Casi segura'];
const ESC_I=['','Insignificante','Menor','Moderado','Mayor','Catastrófico'];
// Tooltip compartido: cualquier elemento con data-tip lo muestra al pasar el mouse o al enfocarlo
function bindTips(v){
  let t=$('#tipRg'); if(!t){ t=document.createElement('div'); t.id='tipRg'; t.className='tip'; t.setAttribute('role','tooltip'); t.hidden=true; document.body.appendChild(t); }
  const ver=(el,x,y)=>{ t.innerHTML=el.dataset.tip; t.hidden=false; const r=t.getBoundingClientRect();
    t.style.left=Math.max(8,Math.min(x+14,innerWidth-r.width-8))+'px'; t.style.top=Math.max(8,(y-r.height-12<8?y+18:y-r.height-12))+'px'; };
  v.querySelectorAll('[data-tip]').forEach(el=>{
    el.onmousemove=ev=>ver(el,ev.clientX,ev.clientY); el.onmouseleave=()=>{t.hidden=true;};
    el.onfocus=()=>{const r=el.getBoundingClientRect(); ver(el,r.left+r.width/2,r.top);}; el.onblur=()=>{t.hidden=true;}; });
}
function aRiesgos(v){
  const L=itemsAud('riesgo'), viv=L.filter(vivo), cal=viv.filter(AU.calificado), pend=viv.filter(r=>!AU.calificado(r)), ed=esAud();
  const en=(p,i)=>cal.filter(r=>+r.prob===p&&+r.impacto===i);
  const nv=n=>cal.filter(r=>nivelRg(r).n===n);
  const altos=nv('Crítico').length+nv('Alto').length, max=cal.slice().sort((a,b)=>nivelRg(b).s-nivelRg(a).s)[0];
  const tip=r=>{const n=nivelRg(r), h=hzDe(r.hallazgo); return `<b>${esc(r.codigo)}</b> · ${esc(r.escenario)}${h?`<br><small>${esc(r.hallazgo)} · ${esc(h.hallazgo)}</small>`:''}<br>${n?`P ${r.prob} (${ESC_P[r.prob]}) × I ${r.impacto} (${ESC_I[r.impacto]}) = <b>${n.s} · ${n.n}</b>`:`Sin calificar · prioridad ${esc((r.prioridad||'—').toLowerCase())}`}`;};
  // 1. Mapa de burbujas: zonas curvas por puntaje P × I y una burbuja por combinación calificada
  const VW=560,X0=100,PW=440,Y0=14,PH=316, X=p=>X0+(p-.5)/5*PW, Y=i=>Y0+PH-(i-.5)/5*PH;
  const zona=t=>{const pts=[];for(let k=0;k<=40;k++){const p=t/5.5+(5.5-t/5.5)*k/40;pts.push(`${X(p).toFixed(1)},${Y(t/p).toFixed(1)}`);}return pts.join(' ')+` ${X(5.5)},${Y(5.5)}`;};
  let burb=`<rect class="bz" x="${X0}" y="${Y0}" width="${PW}" height="${PH}" style="--c:var(--rk-bajo)"/>`;
  [[4.5,'Medio'],[9.5,'Alto'],[14.5,'Crítico']].forEach(([t,n])=>{burb+=`<polygon class="bz" points="${zona(t)}" style="--c:var(${NIV_VAR[n]})"/>`;});
  for(let k=1;k<=5;k++){burb+=`<line class="bgl" x1="${X(k)}" x2="${X(k)}" y1="${Y0}" y2="${Y0+PH}"/><line class="bgl" x1="${X0}" x2="${X0+PW}" y1="${Y(k)}" y2="${Y(k)}"/>`;
    burb+=`<text class="bax" x="${X(k)}" y="${Y0+PH+18}" text-anchor="middle"><tspan font-weight="700">${k}</tspan><tspan x="${X(k)}" dy="14">${ESC_P[k]}</tspan></text>`;
    burb+=`<text class="bax" x="${X0-10}" y="${Y(k)-2}" text-anchor="end"><tspan font-weight="700">${k}</tspan><tspan x="${X0-10}" dy="13">${ESC_I[k]}</tspan></text>`;}
  burb+=`<text class="bax bt" x="${X0+PW/2}" y="${Y0+PH+56}" text-anchor="middle">Probabilidad →</text><text class="bax bt" transform="translate(14 ${Y0+PH/2}) rotate(-90)" text-anchor="middle">Impacto →</text>`;
  for(let i=1;i<=5;i++)for(let p=1;p<=5;p++){const rs=en(p,i); if(!rs.length){burb+=`<circle class="bdot" cx="${X(p)}" cy="${Y(i)}" r="2.5"/>`;continue;}
    const n=AU.nivel(p,i), r=Math.min(26,13+5*Math.sqrt(rs.length-1)), on=fRg&&fRg.p===p&&fRg.i===i;
    burb+=`<g class="bb ${on?'on':''}" tabindex="0" role="button" data-p="${p}" data-i="${i}" style="--c:var(${NIV_VAR[n.n]})" aria-label="Probabilidad ${p}, impacto ${i}: ${rs.length} riesgos, nivel ${n.n}" data-tip="${esc(`<b>P ${p} × I ${i} = ${n.s} · ${n.n}</b><br>${rs.map(x=>esc(x.codigo)+' · '+esc(x.escenario)).join('<br>')}`)}">
      <circle cx="${X(p)}" cy="${Y(i)}" r="${r+8}" fill="transparent"/><circle class="bc" cx="${X(p)}" cy="${Y(i)}" r="${r}"/>
      <text class="bn" x="${X(p)}" y="${Y(i)+4.5}" text-anchor="middle">${rs.length}</text>
      <text class="bk" x="${X(p)}" y="${Y(i)+r+13}" text-anchor="middle">${esc(rs[0].codigo)}${rs.length>1?' +'+(rs.length-1):''}</text></g>`;}
  if(!cal.length) burb+=`<text class="bax bvac" x="${X0+PW/2}" y="${Y0+PH/2}" text-anchor="middle">Aún no hay riesgos calificados</text>`;
  // 2. Perfil de riesgo: una barra 100 % por nivel + sin calificar
  const total=viv.length||1;
  const segs=[...NIVELES.map(n=>({n,c:nv(n).length,col:`var(${NIV_VAR[n]})`})),{n:'Sin calificar',c:pend.length,col:'',tx:true}].filter(s=>s.c);
  const perfil=viv.length?`<div class="stk100" role="img" aria-label="${segs.map(s=>`${s.n}: ${s.c}`).join(', ')}">${segs.map(s=>`<div class="sg ${s.tx?'tx':''}" style="flex:${s.c};${s.col?`background:${s.col}`:''}" data-tip="<b>${esc(s.n)}</b>: ${s.c} de ${viv.length} (${Math.round(s.c/viv.length*100)} %)" tabindex="0"></div>`).join('')}</div>
    <div class="ley">${segs.map(s=>`<span><i class="${s.tx?'tx':''}" style="${s.col?`background:${s.col}`:''}"></i>${esc(s.n)} <b>${s.c}</b></span>`).join('')}</div>`:'<p class="hint">Sin riesgos registrados.</p>';
  // 3. Pendientes por prioridad cualitativa
  const pr=['Alta','Media','Baja'].map(p=>({p,c:pend.filter(r=>r.prioridad===p).length})), pmax=Math.max(1,...pr.map(x=>x.c));
  const porPrio=pend.length?pr.map(x=>`<div class="hb" data-tip="<b>Prioridad ${x.p.toLowerCase()}</b>: ${x.c} riesgo${x.c===1?'':'s'} sin calificar" tabindex="0"><span class="hb-l">${x.p}</span><span class="hb-t"><span class="hb-f" style="width:${x.c/pmax*100}%"></span></span><span class="hb-v">${x.c}</span></div>`).join(''):'<p class="hint">Todos los riesgos están calificados.</p>';
  // 4. Ranking por puntaje P × I (escala 0 a 25, con los cortes de nivel)
  const rk=cal.slice().sort((a,b)=>nivelRg(b).s-nivelRg(a).s);
  const ranking=rk.length?`<div class="rk">${rk.map(r=>{const n=nivelRg(r);return `<div class="rk-f" data-ac="${r.id}" data-tip="${esc(tip(r))}" tabindex="0"><span class="rk-l"><span class="code">${esc(r.codigo)}</span> ${esc(r.escenario)}</span><span class="rk-t"><span class="rk-b" style="width:${n.s/25*100}%;background:var(${NIV_VAR[n.n]})"></span></span><span class="rk-v">${n.s} · ${n.n}</span></div>`;}).join('')}
    <div class="rk-f rk-ax"><span></span><span class="rk-t">${[0,5,10,15,20,25].map(x=>`<i style="left:${x/25*100}%">${x}</i>`).join('')}</span><span></span></div></div>`
    :`<p class="hint">El ranking aparece cuando califiques probabilidad × impacto y su justificación. Hay ${pend.length} riesgo${pend.length===1?'':'s'} esperando calificación.</p>`;
  // 5. Riesgos por objetivo COBIT del hallazgo de origen
  const dom={}; viv.forEach(r=>{const h=hzDe(r.hallazgo); const cs=h?AU.cobitLista(h.gob).map(x=>x.codigo.split('.')[0]):[]; new Set(cs.length?cs:['Sin COBIT']).forEach(c=>{dom[c]=(dom[c]||0)+1;});});
  const dl=Object.entries(dom).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])), dmax=Math.max(1,...dl.map(x=>x[1]));
  const porCobit=dl.length?dl.map(([c,k])=>{const d=AU.cobitDesc(c);return `<div class="hb hb-w" data-tip="<b>${esc(c)}</b>${d?' · '+esc(d):''}<br>${k} riesgo${k===1?'':'s'}" tabindex="0"><span class="hb-l"><span class="code">${esc(c)}</span>${d?`<small>${esc(d)}</small>`:''}</span><span class="hb-t"><span class="hb-f" style="width:${k/dmax*100}%"></span></span><span class="hb-v">${k}</span></div>`;}).join(''):'<p class="hint">Sin datos.</p>';
  const lista=fRg?en(fRg.p,fRg.i):cal;
  v.innerHTML=`<p class="sub">Cada riesgo se califica con <b>probabilidad × impacto</b> (1 a 5) y una justificación. Los calificados entran al mapa de calor y al ranking; los demás quedan pendientes con su prioridad cualitativa.</p>
  <div class="toolbar">${ed?`<button class="btn sm" id="nuevoR" type="button">Nuevo riesgo</button><button class="btn sm ghost" id="genR" type="button">Generar desde hallazgos abiertos</button>`:''}<span class="sp"></span><a class="btn sm ghost" href="/api/exportar/riesgos">Exportar a Excel</a></div>
  <div class="grid kpis" style="margin-bottom:16px">
    ${kpi('Riesgos abiertos',viv.filter(r=>r.estado==='Abierto').length,`${viv.length} vigentes en total`)}
    <div class="card kpi"><div class="lab">Calificados</div><div class="val">${cal.length} <small style="font-size:15px;color:var(--muted)">de ${viv.length}</small></div><div class="progress" style="margin-top:8px"><div style="width:${viv.length?cal.length/viv.length*100:0}%"></div></div></div>
    ${kpi('Alto o crítico',altos,cal.length?`${Math.round(altos/cal.length*100)} % de los calificados`:'sin calificar aún')}
    ${kpi('Mayor puntaje',max?nivelRg(max).s:'—',max?`${esc(max.codigo)} · ${nivelRg(max).n}`:'califica para ver el mayor')}
  </div>
  <div class="grid rg-g">
    <div class="card"><h3 class="ch">Mapa de burbujas <small>${cal.length} calificado${cal.length===1?'':'s'}</small></h3>
      <svg class="bub" viewBox="0 0 ${VW} 400" role="img" aria-label="Mapa de burbujas de probabilidad por impacto">${burb}</svg>
      <div class="ley">${NIVELES.slice().reverse().map(n=>`<span><i style="background:var(${NIV_VAR[n]})"></i>${n} <small>${{Bajo:'1–4',Medio:'5–9',Alto:'10–14','Crítico':'15–25'}[n]}</small></span>`).join('')}</div>
      ${fRg?`<p class="hint" style="margin:8px 0 0">Mostrando P ${fRg.p} × I ${fRg.i}. <button type="button" class="lnk" id="rgTodos">Ver todos</button></p>`:'<p class="hint" style="margin:8px 0 0">El tamaño de la burbuja es la cantidad de riesgos. Tócala para filtrar la tabla.</p>'}</div>
    <div class="stack" style="gap:16px">
      <div class="card"><h3 class="ch">Perfil de riesgo <small>${viv.length} vigentes</small></h3>${perfil}</div>
      <div class="card"><h3 class="ch">Pendientes por prioridad <small>${pend.length}</small></h3>${porPrio}</div>
    </div>
    <div class="card"><h3 class="ch">Ranking por puntaje <small>P × I, de 0 a 25</small></h3>${ranking}</div>
    <div class="card"><h3 class="ch">Riesgos por objetivo COBIT <small>según el hallazgo de origen</small></h3>${porCobit}</div>
  </div>
  ${pend.length?`<h3 class="audh">Pendientes de calificación (${pend.length})</h3>
  <div class="card">${pend.map(r=>`<div class="pend" data-ac="${r.id}" tabindex="0"><span class="code">${esc(r.codigo)}</span><span>${esc(r.escenario)}${r.hallazgo?` <span class="code">· ${esc(hzTxt(r.hallazgo))}</span>`:''}</span><span>${prioPill(r.prioridad)} <span class="pill s-cerrado">Sin calificar</span></span></div>`).join('')}</div>`:''}
  <h3 class="audh">Riesgos calificados</h3>
  ${tablaAud(lista.sort((a,b)=>nivelRg(b).s-nivelRg(a).s),[['Código',r=>`<span class="code">${esc(r.codigo)}</span>`],['Escenario',r=>esc(r.escenario),'wrap'],['Hallazgo',r=>hzRef(r.hallazgo),'wrap'],['P',r=>r.prob],['I',r=>r.impacto],['Nivel',r=>{const n=nivelRg(r);return pill(n.s+' · '+n.n,NIV_CLS[n.n]);}],['Tratamiento',r=>esc(r.tratamiento)],['Estado',r=>esc(r.estado)]],'Sin riesgos calificados.')}
  ${L.length-viv.length?`<p class="hint">${L.length-viv.length} riesgo(s) descartado(s) no se muestran.</p>`:''}`;
  bindAud(v); bindTips(v);
  v.querySelectorAll('.bb').forEach(b=>{b.onclick=()=>{const p=+b.dataset.p,i=+b.dataset.i; fRg=fRg&&fRg.p===p&&fRg.i===i?null:{p,i}; render();}; b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();b.onclick();}};});
  const t=$('#rgTodos'); if(t) t.onclick=()=>{fRg=null;render();};
  if(ed){ $('#nuevoR').onclick=()=>formAud('riesgo'); $('#genR').onclick=()=>generar('riesgos','Se creará un riesgo por cada hallazgo abierto que aún no tenga uno, con su prioridad cualitativa. Quedan sin calificar hasta que asignes probabilidad, impacto y justificación. ¿Continuar?'); }
}

// --- Plan de acción ---
function aAcciones(v){
  const L=itemsAud('accion'), ed=esAud();
  const lista=L.filter(a=>(!fAcc.estado||a.estado===fAcc.estado)&&(!fAcc.prio||a.prioridad===fAcc.prio));
  v.innerHTML=`<p class="sub">Qué se hará con cada hallazgo, quién lo hará y en qué plazo. El responsable avanza el estado; el auditor <b>verifica la evidencia</b> y la marca <b>Cerrada con evidencia</b>.</p>
  <div class="grid kpis accs">${AU.ESTADOS_ACC.map(e=>{const n=L.filter(a=>a.estado===e).length;return `<button type="button" class="card kpi kbtn ${fAcc.estado===e?'on':''}" data-e="${esc(e)}"><div class="lab">${esc(e)}</div><div class="val">${n}</div></button>`;}).join('')}</div>
  <div class="toolbar" style="margin-top:16px">
    <select id="fAccP" aria-label="Filtrar por prioridad"><option value="">Todas las prioridades</option>${['Alta','Media','Baja'].map(p=>`<option ${fAcc.prio===p?'selected':''}>${p}</option>`).join('')}</select>
    <select id="fAccE" aria-label="Filtrar por estado"><option value="">Todos los estados</option>${AU.ESTADOS_ACC.map(e=>`<option ${fAcc.estado===e?'selected':''}>${esc(e)}</option>`).join('')}</select>
    ${ed?`<button class="btn sm" id="nuevoA" type="button">Nueva acción</button><button class="btn sm ghost" id="genA" type="button">Generar desde hallazgos</button>`:''}
    <span class="sp"></span><a class="btn sm ghost" href="/api/exportar/acciones">Exportar CSV</a></div>
  ${tablaAud(lista,[['Código',a=>`<span class="code">${esc(a.codigo)}</span>`],['Acción',a=>esc(a.accion),'wrap'],['Hallazgo',a=>hzRef(a.hallazgo),'wrap'],['Naturaleza',a=>esc(a.naturaleza)],['Prioridad',a=>prioPill(a.prioridad)],['Responsable',a=>esc(a.responsable||'—')],['Plazo',a=>esc(a.plazo)],['Evidencia de cierre',a=>esc(a.evidencia_cierre||'—'),'wrap'],['Estado',a=>pill(a.estado,ACC_CLS[a.estado])]],L.length?'No hay acciones con estos filtros.':(ed?'Aún no hay acciones. Usa «Generar desde hallazgos» para crear una por cada hallazgo.':'El auditor aún no ha registrado el plan de acción.'))}
  <p class="hint" style="margin-top:10px">${ed?'Toca una acción para editarla o verificar su cierre.':'Toca una acción para actualizar su estado y anotar la evidencia.'}</p>`;
  bindAud(v);
  v.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>{fAcc.estado=fAcc.estado===b.dataset.e?'':b.dataset.e;render();});
  $('#fAccP').onchange=e=>{fAcc.prio=e.target.value;render();}; $('#fAccE').onchange=e=>{fAcc.estado=e.target.value;render();};
  if(ed){ $('#nuevoA').onclick=()=>formAud('accion'); $('#genA').onclick=()=>generar('acciones','Se creará una acción por cada hallazgo que aún no tenga una, con su recomendación y responsable. Los hallazgos ya cumplidos quedan «Implementada (pendiente de verificar)». ¿Continuar?'); }
}

// --- Dictamen final ---
function sugerirDictamen(){
  const S=estadoAud(), abiertos=S.H.hz.filter(h=>!h.cumple), altosHz=abiertos.filter(h=>h.riesgo==='Alto');
  const opinion=S.idx==null?'Abstención de opinión':S.idx>=75&&!altosHz.length&&!S.altos.length?'Favorable':S.idx>=50?'Favorable con salvedades':'Desfavorable';
  const fundamento=`La auditoría se realizó conforme a la planificación aprobada${S.plan.desde?`, para el período del ${fDia(S.plan.desde)}${S.plan.hasta?` al ${fDia(S.plan.hasta)}`:''}`:''}, con base en ${S.plan.criterios?S.plan.criterios.split('\n')[0].replace(/\s*\(.*\)/,''):'COBIT 2019 e ISO/IEC 27001:2022'} y los criterios definidos.
Se evaluaron ${S.ev.length} de ${S.C.length} controles, con un índice de sustento de ${pctTxt(S.idx)}. Se ejecutaron ${S.Ee.length} pruebas funcionales y técnicas, de las cuales ${S.cumple} cumplen${S.concl.calificacion&&S.concl.calificacion!=='Sin concluir'?`; la evaluación se calificó como «${S.concl.calificacion}»`:''}.
Se documentaron ${S.H.hz.length} hallazgos (${S.H.ok} cumplidos y ${abiertos.length} abiertos, ${altosHz.length} de riesgo alto) y ${S.Rg.length} riesgos (${S.cal.length} calificados, ${S.altos.length} de nivel alto o crítico).`;
  const conclusiones=abiertos.length?`Quedan abiertos los siguientes hallazgos:\n${abiertos.map(h=>`• ${h.codigo} (${h.riesgo}): ${h.hallazgo}`).join('\n')}`:'Todos los hallazgos documentados se encuentran cumplidos.';
  const ab=S.Av.filter(a=>a.estado!=='Cerrada con evidencia').sort((a,b)=>['Alta','Media','Baja'].indexOf(a.prioridad)-['Alta','Media','Baja'].indexOf(b.prioridad));
  const recomendaciones=ab.length?`Ejecutar el plan de acción, empezando por las acciones de prioridad alta:\n${ab.slice(0,8).map(a=>`• ${a.codigo}${a.hallazgo?` (${hzTxt(a.hallazgo)})`:''}: ${a.accion}${a.responsable?` · ${a.responsable}`:''}${a.plazo?` · ${a.plazo}`:''}`).join('\n')}`:'Mantener los controles implementados y verificarlos en la próxima auditoría.';
  return {opinion,fundamento,conclusiones,recomendaciones};
}
function aDictamen(v){
  const d=AD().dictamen||{}, ed=esAud();
  const base={destinatario:'Gerencia General de Alimsa',lugar:'San Pedro Sula, '+new Date().getDate()+' de '+MES[new Date().getMonth()]+' de '+new Date().getFullYear(),auditor:D.yo.nombre,estado:'Borrador',opinion:'Sin emitir'};
  const x=Object.keys(d).length?d:base;
  v.innerHTML=`<p class="sub">La opinión del auditor sobre la gestión de TI de Alimsa, con su fundamento, conclusiones y recomendaciones. Al emitirlo, el informe final lo incluye junto con el plan, los controles, la evaluación, los hallazgos, los riesgos y el plan de acción.</p>
  <div class="toolbar"><span>${pill(d.opinion||'Sin emitir',OP_CLS[d.opinion||'Sin emitir'])} ${d.estado==='Emitido'?pill('Emitido el '+fDia(d.emitido),'s-resuelto'):pill('Borrador','s-cerrado')}</span><span class="sp"></span><button class="btn sm" id="verFinal" type="button">Ver informe final (PDF)</button></div>
  <div class="card">${ed?docForm('fDict','dictamen',x,'<div><button class="btn sm ghost" id="sugDict" type="button">Sugerir borrador con los datos de la auditoría</button></div>'):(Object.keys(d).length?dlAud(AU.DOCS.dictamen,d):'<p class="empty">El auditor aún no ha redactado el dictamen.</p>')}</div>
  ${ed?'<p class="hint" style="margin-top:10px">Para emitirlo, elige el tipo de opinión, escribe el fundamento y cambia el estado a «Emitido». Queda registrado en la bitácora.</p>':''}`;
  $('#verFinal').onclick=()=>{tab='infinal';render();window.scrollTo(0,0);};
  if(ed){
    const f=$('#fDict'); guardarDoc(f,'dictamen');
    $('#sugDict').onclick=()=>{ if((f.fundamento.value.trim()||f.conclusiones.value.trim())&&!confirm('Esto reemplaza el fundamento, las conclusiones y las recomendaciones actuales. ¿Continuar?')) return;
      const s=sugerirDictamen(); if(f.opinion.value==='Sin emitir') f.opinion.value=s.opinion; f.fundamento.value=s.fundamento; f.conclusiones.value=s.conclusiones; f.recomendaciones.value=s.recomendaciones;
      toast('Borrador listo: revísalo, ajústalo y toca Guardar'); };
  }
}

// --- Anexo: fichas completas de los hallazgos reales ---
function anexoHz(hz){
  return `<h2 class="anexo">Anexo A. Hallazgos de la auditoría</h2>
  <p class="hint">Hallazgos levantados en Alimsa durante el trabajo de campo, con su condición, criterio, causa, efecto y recomendación.</p>
  ${hz.map(h=>`<section class="ficha-hz">
    <div class="fh-top"><b>${esc(h.codigo)} · ${esc(h.hallazgo)}</b><span>Riesgo ${esc(h.riesgo)} · ${h.cumple?'Cumplido '+fDia(h.fecha_cumple):'Abierto'}</span></div>
    <dl class="meta">
      ${h.condicion?`<dt>Condición</dt><dd class="pl">${esc(h.condicion)}</dd>`:''}
      ${h.criterio?`<dt>Criterio</dt><dd class="pl">${esc(h.criterio)}</dd>`:''}
      ${h.causa?`<dt>Causa</dt><dd class="pl">${esc(h.causa)}</dd>`:''}
      ${h.efecto?`<dt>Efecto</dt><dd class="pl">${esc(h.efecto)}</dd>`:''}
      <dt>Recomendación</dt><dd class="pl">${esc(h.sol)}</dd>
      <dt>Gobernanza (COBIT)</dt><dd>${esc(cobTxt(h.gob))}</dd>
      <dt>Responsable / plazo</dt><dd>${esc(h.responsable||'—')} · ${h.limite?fDia(h.limite):'sin fecha'}</dd>
      ${h.evid&&h.evid.length?`<dt>Evidencias</dt><dd>${h.evid.map(e=>esc(e.nombre)).join(', ')}</dd>`:''}
    </dl></section>`).join('')||'<p>Sin hallazgos registrados.</p>'}`;
}

// --- Informe final con dictamen (imprimible) ---
function vInfFinal(v){
  if(!D.aud||(!esAud()&&AD().dictamen.estado!=='Emitido')){ tab=esAud()?'auditoria':'planacc'; return render(); }
  const S=estadoAud(), p=S.plan, d=S.dict, c=S.concl, T=temasIso();
  const tb=(cab,filas)=>`<div class="tablewrap"><table><thead><tr>${cab.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${filas.join('')||`<tr><td colspan="${cab.length}">Sin registros.</td></tr>`}</tbody></table></div>`;
  const tr=cs=>`<tr>${cs.map(x=>`<td>${x}</td>`).join('')}</tr>`;
  const evT=t=>tb(['Código','Aspecto','Criterio','Resultado','Observación'],S.E.filter(e=>e.tipo_ev===t).map(e=>tr([esc(e.codigo),esc(e.aspecto),esc(e.criterio||'—'),esc(e.resultado),esc(e.observacion||'—')])));
  const emit=d.estado==='Emitido';
  v.innerHTML=`<div class="toolbar noprint" style="margin-top:16px"><button class="btn sm ghost" id="volver" type="button">← Volver</button><span class="sp"></span><button class="btn sm" id="imprimir" type="button">Imprimir / Guardar como PDF</button></div>
  ${nEjemplo()?'<p class="err noprint" style="margin:0 0 12px">Este informe contiene datos de ejemplo: lleva la marca «EJEMPLO» y no debe entregarse como informe real.</p>':emit?'':'<p class="err noprint" style="margin:0 0 12px">El dictamen aún está en borrador: el informe lleva la marca «BORRADOR» hasta que el auditor lo emita.</p>'}
  <article class="informe infinal">
    ${nEjemplo()?'<div class="marca">EJEMPLO</div>':emit?'':'<div class="marca">BORRADOR</div>'}
    <h1>Auditoría Alimsa</h1>
    <p class="hint">${esc(p.entidad||'Alimsa')} · ${emit?`Dictamen emitido el ${fDia(d.emitido)}`:'Documento en borrador'} · Generado el ${fmt(new Date().toISOString())} por el sistema Alimsa Soporte</p>
    <h2>1. Planificación y alcance</h2>
    <dl class="meta">${AU.DOCS.plan.filter(x=>!['desde','hasta'].includes(x.k)&&p[x.k]).map(x=>`<dt>${esc(x.l)}</dt><dd class="pl">${esc(p[x.k])}</dd>`).join('')}
      ${p.desde||p.hasta?`<dt>Período auditado</dt><dd>${p.desde?fDia(p.desde):'—'} al ${p.hasta?fDia(p.hasta):'—'}</dd>`:''}</dl>
    <h2>2. Resumen ejecutivo</h2>
    <dl class="meta">
      <dt>Índice de sustento</dt><dd><b>${pctTxt(S.idx)}</b> (${S.ev.length} de ${S.C.length} controles evaluados)</dd>
      <dt>Evaluación</dt><dd>${S.cumple} de ${S.Ee.length} pruebas cumplen · conclusión: ${esc(c.calificacion||'Sin concluir')}</dd>
      <dt>Hallazgos</dt><dd>${S.H.hz.length} documentados, ${S.H.ok} cumplidos, ${S.H.hz.length-S.H.ok} abiertos</dd>
      <dt>Riesgos</dt><dd>${S.Rg.length} identificados, ${S.cal.length} calificados, ${S.altos.length} de nivel alto o crítico</dd>
      <dt>Plan de acción</dt><dd>${S.Av.length} acciones, ${S.cerr.length} cerradas con evidencia</dd>
      <dt>Opinión</dt><dd><b>${esc(d.opinion||'Sin emitir')}</b></dd></dl>
    <h2>3. Matriz de controles</h2>
    ${tb(['Código','Control','COBIT','ISO 27001','Diseño','Eficacia','Sustento','Hallazgo'],S.C.map(x=>tr([esc(x.codigo),esc(x.control),esc(cobTxt(x.cobit)),esc((x.iso||[]).join(', ')||'—'),esc(x.diseno),esc(x.eficacia),pctTxt(AU.sustento(x)),esc(hzTxt(x.hallazgo))])))}
    <h2>4. Evaluación funcional y técnica</h2>
    <h3 class="audh">Funcional</h3>${evT('Funcional')}<h3 class="audh">Técnica</h3>${evT('Técnica')}
    <section class="concl"><h3>Conclusión</h3><p><b>${esc(c.calificacion||'Sin concluir')}</b></p><p class="pl" style="margin:0">${esc(c.texto||'Sin conclusión registrada.')}</p></section>
    <h2>5. Seguridad de la información (ISO/IEC 27001:2022, Anexo A)</h2>
    ${tb(['Tema','Anexo A','Controles','Sustento','Lectura'],T.map(t=>tr([esc(t.tema),t.iso.join(', '),t.cs.map(x=>esc(x.codigo)).join(', ')||'—',pctTxt(t.pct),esc(t.lect)])))}
    <p class="hint">Esta lectura no emite ni simula una certificación ISO/IEC 27001.</p>
    <h2>6. Hallazgos</h2>
    ${tb(['#','Hallazgo','COBIT','Riesgo','Recomendación','Responsable','Estado'],S.H.hz.map(h=>tr([esc(h.codigo),esc(h.hallazgo),esc(cobTxt(h.gob)),esc(h.riesgo),esc(h.sol),esc(h.responsable||'—'),h.cumple?'Cumplido '+fDia(h.fecha_cumple):'Abierto'])))}
    <h2>7. Matriz de riesgos</h2>
    ${tb(['Código','Escenario','Hallazgo','P × I','Nivel','Tratamiento'],S.Rg.sort((a,b)=>(nivelRg(b)?.s||0)-(nivelRg(a)?.s||0)).map(r=>{const n=nivelRg(r);return tr([esc(r.codigo),esc(r.escenario),esc(hzTxt(r.hallazgo)),n?`${r.prob} × ${r.impacto} = ${n.s}`:'Sin calificar',n?n.n:'Prioridad '+esc(r.prioridad||'—').toLowerCase(),esc(r.tratamiento)]);}))}
    <h2>8. Plan de acción</h2>
    ${tb(['Código','Acción','Hallazgo','Prioridad','Responsable','Plazo','Estado'],S.Av.map(a=>tr([esc(a.codigo),esc(a.accion),esc(hzTxt(a.hallazgo)),esc(a.prioridad),esc(a.responsable||'—'),esc(a.plazo),esc(a.estado)])))}
    <h2>9. Dictamen del auditor</h2>
    <section class="dictamen">
      ${d.destinatario?`<p><b>A:</b> ${esc(d.destinatario)}</p>`:''}
      <p><b>Opinión:</b> ${esc(d.opinion||'Sin emitir')}</p>
      ${d.fundamento?`<h3>Fundamento de la opinión</h3><p class="pl">${esc(d.fundamento)}</p>`:''}
      ${d.conclusiones?`<h3>Conclusiones</h3><p class="pl">${esc(d.conclusiones)}</p>`:''}
      ${d.recomendaciones?`<h3>Recomendaciones</h3><p class="pl">${esc(d.recomendaciones)}</p>`:''}
      ${d.lugar?`<p style="margin-top:14px">${esc(d.lugar)}</p>`:''}
    </section>
    ${anexoHz(S.H.hz)}
    ${firmas()}
  </article>`;
  $('#volver').onclick=()=>{tab=esAud()?'auditoria':'planacc';render();};
  // El PDF se guarda con el título de la pestaña: «Auditoría Alimsa».
  $('#imprimir').onclick=()=>{ const t=document.title; document.title='Auditoría Alimsa';
    addEventListener('afterprint',()=>{document.title=t;},{once:true}); window.print(); };
}

// ---------- Auditoría ----------
function vHallazgos(v){
  const R=resumenHz(); const riesgo=r=>R.hz.filter(h=>h.riesgo===r);
  let lista=R.hz;
  if(filtroHz==='pendientes') lista=lista.filter(h=>!h.cumple);
  else if(filtroHz==='cumplidos') lista=lista.filter(h=>h.cumple);
  else if(filtroHz==='vencidos') lista=R.venc;
  v.innerHTML=`<h3 class="audh">Seguimiento de hallazgos</h3>
  <p class="sub">Cada hallazgo con su dominio COBIT, la solución acordada y la evidencia de que se cumplió. Todo cambio queda en la bitácora con fecha y usuario.</p>
  <div class="grid kpis">
    <div class="card kpi"><div class="lab">Avance</div><div class="val">${R.pct} %</div><div class="note">${R.ok} de ${R.hz.length} cumplidos</div></div>
    <div class="card kpi"><div class="lab">Pendientes</div><div class="val">${R.hz.length-R.ok}</div><div class="note">${R.venc.length} con fecha límite vencida</div></div>
    <div class="card kpi"><div class="lab">Riesgo alto abiertos</div><div class="val ${riesgo('Alto').some(h=>!h.cumple)?'sla-bad':''}">${riesgo('Alto').filter(h=>!h.cumple).length}</div><div class="note">de ${riesgo('Alto').length} de riesgo alto</div></div>
    <div class="card kpi"><div class="lab">Sin evidencia</div><div class="val">${R.hz.filter(h=>h.cumple&&!h.evid.length).length}</div><div class="note">cumplidos sin archivo adjunto</div></div>
  </div>
  <div class="toolbar" style="margin-top:16px">
    <select id="fHz" aria-label="Filtrar hallazgos">${[['todos','Todos'],['pendientes','Pendientes'],['vencidos','Vencidos'],['cumplidos','Cumplidos']].map(([a,b])=>`<option value="${a}" ${filtroHz===a?'selected':''}>${b}</option>`).join('')}</select>
    ${esAud()?'<button class="btn sm" id="nuevoHz" type="button">Nuevo hallazgo</button>':''}
    <span class="sp"></span>
    <button class="btn sm ghost" id="verInf" type="button">Informe de auditoría (PDF)</button>
    <a class="btn sm ghost" href="/api/exportar/hallazgos">Exportar a Excel</a>
  </div>
  ${lista.length?`<div class="tablewrap"><table><thead><tr><th>#</th><th>Hallazgo encontrado</th><th>Gobernanza</th><th>Riesgo</th><th>Solución brindada</th><th>Responsable</th><th>Límite</th><th>Cumple</th><th>Fecha</th><th>Evid.</th></tr></thead><tbody>
  ${lista.map(h=>{const venc=!h.cumple&&h.limite&&h.limite<hoy();return `<tr class="click" data-h="${h.id}" tabindex="0">
    <td class="code">${esc(h.codigo)}</td><td class="wrap" title="${esc(h.condicion||'')}">${esc(h.hallazgo)}</td><td class="wrap">${cobRef(h.gob)}</td><td>${rgPill(h.riesgo)}</td><td class="wrap">${esc(h.sol)}</td><td>${esc(h.responsable||'—')}</td>
    <td class="${venc?'sla-bad':''}">${h.limite?fDia(h.limite):'—'}${venc?'<br><small>vencido</small>':''}</td>
    <td><label class="sw" onclick="event.stopPropagation()"><input type="checkbox" data-c="${h.id}" ${h.cumple?'checked':''} aria-label="Cumple ${esc(h.codigo)}"><span class="t"></span></label></td>
    <td>${h.cumple?`<span class="sla-ok">${fDia(h.fecha_cumple)}</span>`:'<span class="sla-run">Pendiente</span>'}</td>
    <td class="code">${h.evid.length||'—'}</td></tr>`;}).join('')}
  </tbody></table></div>`:'<div class="tablewrap"><p class="empty">No hay hallazgos con este filtro.</p></div>'}
  <p class="hint" style="margin-top:10px">Haz clic en un hallazgo para editarlo o adjuntar evidencias (fotos, actas, facturas).</p>`;
  $('#fHz').onchange=e=>{filtroHz=e.target.value;render();};
  const nh=$('#nuevoHz'); if(nh) nh.onclick=()=>formHallazgo(null);
  $('#verInf').onclick=()=>{tab='informe';render();window.scrollTo(0,0);};
  v.querySelectorAll('tr[data-h]').forEach(r=>{const h=R.hz.find(x=>x.id===+r.dataset.h); r.onclick=()=>formHallazgo(h); r.onkeydown=e=>{if(e.key==='Enter')formHallazgo(h);};});
  v.querySelectorAll('input[data-c]').forEach(i=>i.onchange=()=>{
    const h=R.hz.find(x=>x.id===+i.dataset.c);
    if(i.checked && !h.evid.length && !confirm(`${h.codigo} no tiene evidencia adjunta. ¿Marcarlo como cumplido de todos modos?\n\nRecomendación: adjunta una foto o documento que lo demuestre.`)){i.checked=false;return;}
    hacer(()=>api(`/api/hallazgos/${h.id}/cumple`,{body:{cumple:i.checked}}));
  });
}
function formHallazgo(h){
  const x=h||{hallazgo:'',gob:'',riesgo:'Medio',sol:'',responsable:'',limite:'',condicion:'',criterio:'',causa:'',efecto:''};
  abrirDrawer(h?`${esc(h.codigo)} · Hallazgo`:'Nuevo hallazgo', `
    ${h?`<div style="display:flex;gap:8px;flex-wrap:wrap">${rgPill(h.riesgo)} ${h.cumple?`<span class="pill s-resuelto">Cumplido el ${fDia(h.fecha_cumple)}</span>`:'<span class="pill s-orden">Pendiente</span>'}</div>
    <p class="hint">Registrado por ${esc(h.creado_por)} el ${fmt(h.creado)}.</p>`:''}
    <form id="fHz" class="stack">
      <label class="f">Hallazgo encontrado<textarea name="hallazgo" rows="2" required maxlength="500" placeholder="Ej.: No todos los equipos tienen UPS">${esc(x.hallazgo)}</textarea></label>
      <div class="row2"><label class="f">Gobernanza (COBIT)<input name="gob" required value="${esc(x.gob)}" placeholder="Ej.: DSS01 – DSS04" list="cobit"><small id="gobDesc" class="hint" style="margin:4px 0 0">${esc(cobTxt(x.gob)==='—'?'':cobTxt(x.gob))}</small></label>
      <label class="f">Riesgo<select name="riesgo">${['Alto','Medio','Bajo'].map(r=>`<option ${r===x.riesgo?'selected':''}>${r}</option>`).join('')}</select></label></div>
      <datalist id="cobit">${Object.entries(AU.COBIT).filter(([c])=>/^[A-Z]{3}/.test(c)).map(([c,d])=>`<option value="${c}">${esc(d)}</option>`).join('')}</datalist>
      <label class="f">Condición<small>Lo que se encontró (y la evidencia: E-01, O-01…)</small><textarea name="condicion" rows="3" maxlength="1500">${esc(x.condicion||'')}</textarea></label>
      <label class="f">Criterio<small>Lo que debería ser (norma o práctica)</small><textarea name="criterio" rows="2" maxlength="1000">${esc(x.criterio||'')}</textarea></label>
      <label class="f">Causa<textarea name="causa" rows="3" maxlength="1000">${esc(x.causa||'')}</textarea></label>
      <label class="f">Efecto<textarea name="efecto" rows="3" maxlength="1000">${esc(x.efecto||'')}</textarea></label>
      <label class="f">Solución brindada / recomendación<textarea name="sol" rows="3" required maxlength="1000" placeholder="Ej.: Colocarle UPS a todo equipo de IT">${esc(x.sol)}</textarea></label>
      <div class="row2"><label class="f">Responsable<input name="responsable" value="${esc(x.responsable||'')}" placeholder="Ej.: Gerente general"></label>
      <label class="f">Fecha límite<input name="limite" type="date" value="${esc(x.limite||'')}"></label></div>
      <div><button class="btn" type="submit">${h?'Guardar cambios':'Registrar hallazgo'}</button></div>
    </form>
    ${h?`<div><h4 style="margin:0 0 8px;font-size:14px">Evidencias</h4>${listaEvid(h.evid)}${formEvid('evHz')}</div>`:''}`,
    d=>{
      const gi=d.querySelector('[name=gob]'); gi.oninput=()=>{d.querySelector('#gobDesc').textContent=gi.value?AU.cobitTxt(gi.value):'';};
      d.querySelector('#fHz').onsubmit=ev=>{ev.preventDefault(); const body=Object.fromEntries(new FormData(ev.target));
        hacer(()=>api(h?`/api/hallazgos/${h.id}`:'/api/hallazgos',{method:h?'PUT':'POST',body}),cerrar); };
      const f=d.querySelector('#evHz'); if(f) f.onchange=()=>subir(f,{hallazgo_id:h.id},()=>formHallazgo(D.hallazgos.find(y=>y.id===h.id)));
    });
}

// ---------- Informe imprimible ----------
async function vInforme(v){
  const R=resumenHz(); const casos=vigentes(); const res=casos.filter(k=>k.resuelto);
  const ok=res.filter(k=>slaInfo(k).dentro).length; const prom=res.reduce((s,k)=>s+horas(k.fecha,k.resuelto),0)/Math.max(1,res.length);
  const gasto=casos.reduce((s,k)=>s+(k.monto||0),0);
  const dom={}; R.hz.forEach(h=>{const g=h.gob||'Sin dominio'; dom[g]=dom[g]||{n:0,ok:0}; dom[g].n++; if(h.cumple) dom[g].ok++;});
  const reales=casos.filter(k=>!k.ejemplo).length;
  v.innerHTML=`<div class="toolbar noprint" style="margin-top:16px"><button class="btn sm ghost" id="volver" type="button">← Volver</button><span class="sp"></span><button class="btn sm" id="imprimir" type="button">Imprimir / Guardar como PDF</button></div>
  <article class="informe">
    <h1>Informe de seguimiento de auditoría informática</h1>
    <p class="hint">Alimsa · Emitido el ${fmt(new Date().toISOString())} por ${esc(D.yo.nombre)} (${esc(D.roles[D.yo.rol])}) · Generado por el sistema Alimsa Soporte</p>
    <h2>1. Resumen</h2>
    <dl class="meta">
      <dt>Hallazgos registrados</dt><dd>${R.hz.length}</dd>
      <dt>Cumplidos</dt><dd>${R.ok} (${R.pct} %)</dd>
      <dt>Pendientes</dt><dd>${R.hz.length-R.ok}${R.venc.length?`, de ellos <b class="sla-bad">${R.venc.length} vencido${R.venc.length>1?"s":""}</b>`:''}</dd>
      <dt>Evidencias adjuntas</dt><dd>${R.hz.reduce((s,h)=>s+h.evid.length,0)} ${R.hz.reduce((s,h)=>s+h.evid.length,0)===1?"archivo":"archivos"} con huella SHA-256</dd>
      <dt>Casos de soporte</dt><dd>${casos.length} registrados${casos.length!==reales?` (${casos.length-reales} son datos de ejemplo)`:''}; ${res.length} resueltos</dd>
      <dt>Resueltos a tiempo</dt><dd>${ok} de ${res.length} (${Math.round(ok/Math.max(1,res.length)*100)} %); promedio ${res.length?dur(prom):'—'}</dd>
      <dt>Gasto en soporte</dt><dd>${L(gasto)}</dd>
    </dl>
    <h2>2. Cumplimiento por dominio COBIT</h2>
    <div class="tablewrap"><table><thead><tr><th>Dominio</th><th>Hallazgos</th><th>Cumplidos</th><th>Avance</th></tr></thead><tbody>
    ${Object.entries(dom).sort().map(([g,x])=>`<tr><td>${cobRef(g)}</td><td>${x.n}</td><td>${x.ok}</td><td>${Math.round(x.ok/x.n*100)} %</td></tr>`).join('')||'<tr><td colspan="4">Sin hallazgos.</td></tr>'}
    </tbody></table></div>
    <h2>3. Detalle de hallazgos</h2>
    <div class="tablewrap"><table><thead><tr><th>#</th><th>Hallazgo encontrado</th><th>Gobernanza</th><th>Riesgo</th><th>Solución brindada</th><th>Responsable</th><th>Cumple</th><th>Fecha</th><th>Evidencias</th></tr></thead><tbody>
    ${R.hz.map(h=>`<tr><td class="code">${esc(h.codigo)}</td><td>${esc(h.hallazgo)}</td><td>${esc(cobTxt(h.gob))}</td><td>${esc(h.riesgo)}</td><td>${esc(h.sol)}</td><td>${esc(h.responsable||'—')}</td><td>${h.cumple?'Sí':'No'}</td><td>${h.cumple?fDia(h.fecha_cumple):(h.limite?'Límite '+fDia(h.limite):'—')}</td><td>${h.evid.map(e=>esc(e.nombre)).join('<br>')||'—'}</td></tr>`).join('')}
    </tbody></table></div>
    <h2>4. Fichas de hallazgos</h2>
    ${R.hz.map(h=>`<section style="break-inside:avoid;border:1px solid var(--line);border-radius:8px;padding:12px 14px;margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(h.codigo)} · ${esc(h.hallazgo)}</b><span>${rgPill(h.riesgo)} ${h.cumple?'<span class="pill s-resuelto">Cumplido</span>':'<span class="pill s-orden">Pendiente</span>'}</span></div>
      <dl class="meta" style="margin-top:8px">
        ${h.condicion?`<dt>Condición</dt><dd>${esc(h.condicion)}</dd>`:''}
        ${h.criterio?`<dt>Criterio</dt><dd>${esc(h.criterio)}</dd>`:''}
        ${h.causa?`<dt>Causa</dt><dd>${esc(h.causa)}</dd>`:''}
        ${h.efecto?`<dt>Efecto</dt><dd>${esc(h.efecto)}</dd>`:''}
        <dt>Recomendación</dt><dd>${esc(h.sol)}</dd>
        <dt>Gobernanza (COBIT)</dt><dd>${esc(cobTxt(h.gob))}</dd>
        <dt>Responsable / plazo</dt><dd>${esc(h.responsable||'—')} · ${h.limite?fDia(h.limite):'sin fecha'}</dd>
      </dl></section>`).join('')}
    <h2>5. Controles automáticos activos</h2>
    <div class="tablewrap"><table><thead><tr><th>Regla</th><th>Control</th><th>Referencia</th><th>Estado</th></tr></thead><tbody>
    ${D.reglas.map(r=>`<tr><td class="code">${esc(r.id)}</td><td>${esc(r.nombre)}: ${esc(r.accion)}</td><td>${esc(hzTxt(r.hallazgo))}</td><td>${r.activa?'Activa':'<b class="sla-bad">Desactivada</b>'}</td></tr>`).join('')}
    </tbody></table></div>
    <h2>6. Integridad de los registros</h2>
    <p id="integ" class="hint">${['gerente','auditor'].includes(D.yo.rol)?'Verificando la bitácora…':'La verificación de la bitácora solo la puede hacer el gerente o el auditor.'}</p>
    ${firmas()}
  </article>`;
  $('#volver').onclick=()=>{tab='auditoria';subAud='hallazgos';render();};
  $('#imprimir').onclick=()=>window.print();
  if(['gerente','auditor'].includes(D.yo.rol)){
    try{ const r=await api('/api/bitacora/verificar'); const el=$('#integ'); if(el) el.innerHTML=r.ok
      ? `<span class="sla-ok">Bitácora íntegra:</span> se verificaron ${r.registros} registros encadenados con SHA-256. Ninguno fue modificado ni borrado.`
      : `<span class="sla-bad">Alerta:</span> la cadena de la bitácora está rota en el registro ${r.roto_en} (${fmt(r.fecha)}). Algún registro fue alterado fuera del programa.`; }catch{}
  }
}

// ---------- Informe de falla de un vehículo, para mandarlo al taller ----------
let infVeh=null;
function vInfVeh(v){
  const k=D.casos.find(x=>x.id===infVeh&&esVeh(x)); if(!k){ tab='casos'; return vCasos(v); }
  const e=D.equipos.find(x=>x.id===k.equipo)||{id:k.equipo,nombre:k.equipo,ficha:{}}, f=e.ficha||{};
  const fila=(l,val)=>val===''||val==null?'':`<dt>${esc(l)}</dt><dd>${esc(val)}</dd>`;
  const datos=CAT.camposDe('Vehículo').filter(c=>!['seguro_vence','matricula_vence','costo','garantia_vence'].includes(c.k)&&!(c.k==='km'&&k.km!=null)).map(c=>fila(c.l,valorFicha(c,f[c.k]))).join('');
  const previos=D.casos.filter(x=>x.equipo===k.equipo&&x.id!==k.id&&x.estado==='Cerrado'&&x.solucion).sort((a,b)=>new Date(b.fecha)-new Date(a.fecha)).slice(0,5);
  v.innerHTML=`<div class="toolbar noprint" style="margin-top:16px"><button class="btn sm ghost" id="volver" type="button">← Volver al caso</button><span class="sp"></span><button class="btn sm" id="imprimir" type="button">Imprimir o guardar PDF</button></div>
  <p class="hint noprint" style="margin:0 0 12px">Guárdalo en PDF y mándalo al taller por WhatsApp o correo, o imprímelo para que lo lleve el conductor.</p>
  <article class="informe">
    <h1>Informe de falla de vehículo · ${esc(k.id)}</h1>
    <p class="hint">Alimsa · Emitido el ${fmt(new Date().toISOString())} por ${esc(D.yo.nombre)} · Generado por el sistema Alimsa Soporte</p>
    <h2>1. Vehículo</h2>
    <dl class="meta">${fila('Código',e.id)}${fila('Descripción',e.nombre)}${datos}${fila('Área responsable',e.resp)}${fila('Ubicación',e.ubic)}</dl>
    <h2>2. Falla reportada</h2>
    <dl class="meta">
      <dt>Caso</dt><dd class="code">${esc(k.id)}</dd>
      <dt>Fecha del reporte</dt><dd>${fmt(k.fecha)}</dd>
      <dt>Reportó</dt><dd>${esc(k.quien)}</dd>
      <dt>Tipo de falla</dt><dd>${esc(k.cat)}</dd>
      ${k.km!=null?`<dt>Kilometraje al reportar</dt><dd>${Number(k.km).toLocaleString('es-HN')} km</dd>`:''}
      <dt>Descripción</dt><dd>${esc(k.descr)}</dd>
      ${k.taller?`<dt>Taller</dt><dd>${esc(k.taller)}</dd>`:''}
    </dl>
    ${previos.length?`<h2>3. Reparaciones anteriores</h2>
    <div class="tablewrap"><table><thead><tr><th>Caso</th><th>Fecha</th><th>Falla</th><th>Reparación</th><th>Taller</th></tr></thead><tbody>
    ${previos.map(x=>`<tr><td class="code">${esc(x.id)}</td><td>${fmt(x.fecha)}</td><td>${esc(x.descr)}</td><td>${esc(x.solucion)}</td><td>${esc(x.taller||'—')}</td></tr>`).join('')}
    </tbody></table></div>`:''}
    <h2>${previos.length?4:3}. Para llenar por el taller</h2>
    <div class="inf-lineas"><div>Diagnóstico:</div><div></div><div>Trabajo realizado y repuestos:</div><div></div><div>Costo total (L):</div></div>
    <div class="firmas"><div>Entregado por (Alimsa)</div><div>Recibido por (taller) · fecha</div></div>
  </article>`;
  $('#volver').onclick=()=>{ tab='casos'; render(); abrirCaso(k.id); };
  $('#imprimir').onclick=()=>window.print();
}

// ---------- Bitácora ----------
async function vBitacora(v){
  v.innerHTML=`<h2>Bitácora de cambios</h2>
  <p class="sub">Registro de quién hizo qué y cuándo: inicios de sesión, reportes, órdenes, hallazgos, evidencias, usuarios y exportaciones. No se puede editar ni borrar desde el programa, y cada registro lleva la huella SHA-256 del anterior, así que cualquier alteración se detecta.</p>
  <div class="toolbar"><input id="fBit" type="search" placeholder="Buscar usuario, acción o referencia" value="${esc(filtroBit)}" style="min-width:260px;flex:1;max-width:420px">
    <button class="btn sm ghost" id="verif" type="button">Verificar integridad</button><span class="sp"></span><a class="btn sm ghost" href="/api/exportar/bitacora">Exportar a Excel</a></div>
  <div id="verRes"></div><div id="bitT"><p class="empty">Cargando…</p></div>`;
  let filas=[];
  const pintar=()=>{ const q=filtroBit.toLowerCase(); const l=q?filas.filter(b=>[b.usuario,b.accion,b.entidad,b.entidad_id,b.detalle].join(' ').toLowerCase().includes(q)):filas;
    $('#bitT').innerHTML=`<div class="tablewrap"><table><thead><tr><th>N.º</th><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Referencia</th><th>Detalle</th><th>IP</th></tr></thead><tbody>
    ${l.slice(0,500).map(b=>`<tr><td class="code">${b.id}</td><td style="white-space:nowrap">${fmt(b.fecha)}</td><td>${esc(b.usuario)}<br><small class="hint">${esc(b.rol)}</small></td><td>${esc(b.accion)}</td><td class="code">${esc(b.entidad)}${b.entidad_id?' '+esc(b.entidad_id):''}</td><td class="mono" style="max-width:340px">${esc(b.detalle&&b.detalle!=='""'?b.detalle:'')}</td><td class="code">${esc(b.ip||'')}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">Sin resultados.</td></tr>'}
    </tbody></table></div>${l.length>500?`<p class="hint" style="margin-top:8px">Se muestran 500 de ${l.length}. Exporta a Excel para ver todos.</p>`:''}`; };
  $('#fBit').oninput=e=>{filtroBit=e.target.value;pintar();};
  $('#verif').onclick=async()=>{ try{ const r=await api('/api/bitacora/verificar');
    $('#verRes').innerHTML=r.ok?`<div class="okbox" style="margin-bottom:12px">Bitácora íntegra: ${r.registros} registros verificados, ninguno alterado.</div>`:`<div class="err" style="margin-bottom:12px">La cadena está rota en el registro ${r.roto_en} (${fmt(r.fecha)}): hubo una modificación fuera del programa.</div>`; }catch(e){toast(e.message);} };
  try{ filas=await api('/api/bitacora'); pintar(); }catch(e){ if(!(e instanceof NoAuth)) $('#bitT').innerHTML=`<div class="err">${esc(e.message)}</div>`; }
}

// ---------- Usuarios ----------
function vUsuarios(v){
  if(D.yo.rol==='auditor') return vUsuariosLectura(v);
  const rolesPermitidos=Object.entries(D.roles).filter(([r])=>D.yo.rol!=='asistente'||!['gerente','auditor'].includes(r));
  const pend=D.usuarios.filter(u=>u.solicitud);
  v.innerHTML=`<h2>Usuarios</h2>
  <p class="sub">Cada persona entra con su propio usuario, así la bitácora sabe quién hizo cada cambio. Al crear o restablecer una cuenta, la persona debe cambiar la contraseña al entrar.</p>
  ${pend.length?`<div class="card" style="margin-bottom:16px;border-color:var(--warn)"><h3>Solicitudes de cuenta pendientes (${pend.length})</h3>
    ${pend.map(u=>`<div class="row2" style="align-items:end;padding:10px 0;border-top:1px solid var(--line)">
      <div><b>${esc(u.nombre)}</b><br><small class="hint">${esc(u.usuario)} · ${esc(u.area||'sin área')} · ${fmt(u.creado)}</small></div>
      <label class="f">Rol<select id="sr-${u.id}">${rolesPermitidos.map(([r,n])=>`<option value="${r}" ${r==='personal'?'selected':''}>${esc(n)}</option>`).join('')}</select></label>
      <label class="f">Área<select id="sa-${u.id}">${D.areas.map(a=>`<option ${a===u.area?'selected':''}>${esc(a)}</option>`).join('')}</select></label>
      <div style="display:flex;gap:8px"><button class="btn sm" data-ap="${u.id}" type="button">Aprobar</button><button class="btn sm ghost" data-re="${u.id}" type="button">Rechazar</button></div>
    </div>`).join('')}</div>`:''}
  <div class="toolbar"><button class="btn sm" id="nuevoU" type="button">Nuevo usuario</button></div>
  <div class="tablewrap"><table><thead><tr><th>Usuario</th><th>Nombre</th><th>Área</th><th>Rol</th><th>Estado</th><th>Avisos al celular</th><th></th></tr></thead><tbody>
  ${D.usuarios.filter(u=>!u.solicitud).map(u=>`<tr><td class="code">${esc(u.usuario)}</td><td>${esc(u.nombre)}</td><td>${esc(u.area||'—')}</td><td>${esc(D.roles[u.rol])}</td><td>${u.activo?(u.cambiar_clave?'<span class="pill s-orden">Debe cambiar contraseña</span>':'<span class="pill s-resuelto">Activo</span>'):'<span class="pill s-anulado">Desactivado</span>'}</td><td>${u.celular?'Configurado':'—'}</td><td><button class="btn sm ghost" data-u="${u.id}" type="button">Editar</button></td></tr>`).join('')}
  </tbody></table></div>
  ${D.ejemplos?`<div class="card" style="margin-top:20px;max-width:640px"><h3>Datos de ejemplo</h3>
    <p class="hint">Hay ${D.ejemplos} casos de ejemplo (marcados como «ejemplo»). Cuando empiecen a registrar casos reales, bórralos para que no se mezclen en los indicadores ni en el informe. El borrado queda registrado en la bitácora. Los equipos, usuarios y hallazgos no se tocan.</p>
    <div style="margin-top:10px"><button class="btn ghost" id="borrarEj" type="button">Borrar casos de ejemplo</button></div></div>`:''}`;
  const form=u=>abrirDrawer(u?`Editar ${esc(u.usuario)}`:'Nuevo usuario', `<form id="fU" class="stack">
    <label class="f">Nombre completo<input name="nombre" value="${esc(u?u.nombre:'')}" required placeholder="Ej.: Dariel Mencia"></label>
    <label class="f">Usuario para iniciar sesión<small>Se arma con el nombre (Dariel Mencia → dariel.mencia). Al entrar, la persona puede escribir su usuario o su nombre.${u?' Si lo cambias, el anterior deja de servir.':''}</small><input name="usuario" value="${esc(u?u.usuario:'')}" required autocapitalize="none" placeholder="Ej.: dariel.mencia"></label>
    <label class="f">Área de trabajo<select name="area" required><option value="">Elige el área</option>${D.areas.map(a=>`<option ${u&&u.area===a?'selected':''}>${esc(a)}</option>`).join('')}</select></label>
    <label class="f">Rol<select name="rol" ${u&&u.id===D.yo.id?'disabled':''}>${rolesPermitidos.map(([r,n])=>`<option value="${r}" ${u&&u.rol===r?'selected':''}>${esc(n)}</option>`).join('')}</select></label>
    <label class="f">${u?'Restablecer contraseña':'Contraseña inicial'}<small>${u?'Déjalo vacío para no cambiarla. ':''}Mínimo 8 caracteres; la persona la cambiará al entrar.</small><input name="clave" type="text" ${u?'':'required'} minlength="8" autocomplete="off"></label>
    ${u&&u.id!==D.yo.id?`<label class="chk"><input type="checkbox" name="inactivo" ${u.activo?'':'checked'}> Desactivar (no podrá entrar; su historial se conserva)</label>`:''}
    <div><button class="btn" type="submit">Guardar</button></div></form>`,
    d=>{ const fn=d.querySelector('[name=nombre]'), fu=d.querySelector('#fU [name=usuario]'); let tocadoU=!!u;
      fu.oninput=()=>{tocadoU=true;}; fu.onblur=()=>{ fu.value=normUsuario(fu.value); };
      fn.oninput=()=>{ if(!tocadoU) fu.value=normUsuario(fn.value); };
      d.querySelector('#fU').onsubmit=ev=>{ev.preventDefault(); const f=new FormData(ev.target);
      const body={nombre:f.get('nombre'),area:f.get('area'),rol:f.get('rol')||(u&&u.rol),clave:f.get('clave')||undefined};
      body.usuario=normUsuario(f.get('usuario')); if(u) body.activo=!f.get('inactivo');
      hacer(()=>api(u?`/api/usuarios/${u.id}`:'/api/usuarios',{method:u?'PUT':'POST',body}),cerrar); }; });
  $('#nuevoU').onclick=()=>form(null);
  v.querySelectorAll('[data-ap]').forEach(b=>b.onclick=()=>{const id=b.dataset.ap; hacer(()=>api(`/api/usuarios/${id}/solicitud`,{body:{aprobar:true,rol:$('#sr-'+id).value,area:$('#sa-'+id).value}}));});
  v.querySelectorAll('[data-re]').forEach(b=>b.onclick=()=>{const u=D.usuarios.find(x=>x.id===+b.dataset.re); if(confirm(`¿Rechazar la solicitud de ${u.nombre}?`)) hacer(()=>api(`/api/usuarios/${u.id}/solicitud`,{body:{aprobar:false}}));});
  v.querySelectorAll('[data-u]').forEach(b=>b.onclick=()=>form(D.usuarios.find(u=>u.id===+b.dataset.u)));
  const be=$('#borrarEj'); if(be) be.onclick=()=>{ if(confirm(`¿Borrar los ${D.ejemplos} casos de ejemplo con su historial y avisos? No se puede deshacer.`)) hacer(()=>api('/api/ejemplos/borrar',{body:{}})); };
}

// El auditor revisa las cuentas como evidencia de control de accesos, sin poder cambiarlas
function vUsuariosLectura(v){
  const act=D.usuarios.filter(u=>!u.solicitud);
  v.innerHTML=`<h2>Usuarios</h2>
  <p class="sub">Cuentas del programa, para revisar el control de accesos: quién tiene qué rol, cuáles están activas y quién debe cambiar su contraseña. Solo el gerente crea, aprueba o modifica cuentas.</p>
  <div class="grid kpis" style="margin-bottom:14px">
    ${kpi('Cuentas activas',act.filter(u=>u.activo).length,act.filter(u=>!u.activo).length+' desactivadas')}
    ${kpi('Deben cambiar contraseña',act.filter(u=>u.activo&&u.cambiar_clave).length,'Contraseña inicial o restablecida')}
    ${kpi('Solicitudes pendientes',D.usuarios.filter(u=>u.solicitud).length,'Esperan aprobación del gerente')}
  </div>
  <div class="tablewrap"><table><thead><tr><th>Usuario</th><th>Nombre</th><th>Área</th><th>Rol</th><th>Estado</th><th>Creada</th></tr></thead><tbody>
  ${act.map(u=>`<tr><td class="code">${esc(u.usuario)}</td><td>${esc(u.nombre)}</td><td>${esc(u.area||'—')}</td><td>${esc(D.roles[u.rol])}</td><td>${u.activo?(u.cambiar_clave?'<span class="pill s-orden">Debe cambiar contraseña</span>':'<span class="pill s-resuelto">Activo</span>'):'<span class="pill s-anulado">Desactivado</span>'}</td><td>${fmt(u.creado)}</td></tr>`).join('')}
  </tbody></table></div>`;
}

// ---------- Plan de acción para la empresa: sus acciones y, cuando se emite, el informe final ----------
function vPlanAcc(v){
  const emit=AD().dictamen.estado==='Emitido';
  v.innerHTML=`<h2>Plan de acción de la auditoría</h2>
  ${emit?`<div class="okbox" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px"><span>El auditor emitió el dictamen el ${fDia(AD().dictamen.emitido)}. Ya puedes ver el informe final.</span><button class="btn sm" id="verFinal" type="button">Ver informe final (PDF)</button></div>`:''}
  <div id="paBody"></div>`;
  aAcciones($('#paBody'));
  const vf=$('#verFinal'); if(vf) vf.onclick=()=>{tab='infinal';render();window.scrollTo(0,0);};
}

// ---------- Mi cuenta ----------
function canalAleatorio(){ const a=new Uint8Array(9); crypto.getRandomValues(a); return 'alimsa-'+Array.from(a,b=>'abcdefghijkmnpqrstuvwxyz23456789'[b%32]).join(''); }
function vCuenta(v){
  const y=D.yo;
  v.innerHTML=`<h2>Mi cuenta</h2><p class="sub">${esc(y.nombre)} · ${esc(D.roles[y.rol])} · usuario <span class="code">${esc(y.usuario)}</span></p>
  <div class="grid two">
    <div class="card"><h3>Alertas en el celular</h3>
      <p class="hint" style="margin-bottom:12px">Recibe los avisos del sistema como notificación en tu teléfono, aunque no tengas el programa abierto.</p>
      <form id="fAv" class="stack">
        <label class="f">Canal de ntfy (opcional, si no usas la app)<small>1) Instala la app <b>ntfy</b> (Play Store o App Store). 2) Pulsa «Generar», guarda, y en la app toca «+» y suscríbete a este mismo nombre.</small>
          <span style="display:flex;gap:8px"><input name="ntfy" id="ntfy" value="${esc(y.ntfy)}" placeholder="alimsa-…" style="flex:1;min-width:0"><button class="btn sm ghost" id="gen" type="button">Generar</button></span></label>
        ${D.telegram?`<label class="f">Chat ID de Telegram<small>Escríbele al bot de Alimsa en Telegram y pide tu número de chat al administrador.</small><input name="telegram" value="${esc(y.telegram)}" inputmode="numeric"></label>`:''}
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" type="submit">Guardar</button><button class="btn ghost" id="probar" type="button">Enviar prueba</button></div>
      </form>
      <p class="hint" style="margin-top:12px">Trata el nombre del canal como una contraseña: quien lo conozca puede leer tus avisos.</p></div>
    <div class="card"><h3>App en este dispositivo</h3>
      <dl class="meta">
        <dt>Instalada</dt><dd>${esApp()?'<span class="sla-ok">Sí, abierta como app</span>':'No (abierta en el navegador)'}</dd>
        <dt>Notificaciones</dt><dd id="estPush">Revisando…</dd>
      </dl>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
        ${esApp()?'':'<button class="btn sm" id="cInst" type="button">Instalar app</button>'}
        <button class="btn sm ghost" id="cPush" type="button">Activar notificaciones</button>
      </div>
      <p class="hint" style="margin-top:10px">Las notificaciones de la app llegan aunque esté cerrada, como las de cualquier otra app. Se activan una vez en cada teléfono o computadora.</p></div>
    <div class="card"><h3>Cambiar contraseña</h3>
      <form id="fCl2" class="stack">
        <label class="f">Contraseña actual<input name="actual" type="password" autocomplete="current-password" required></label>
        <label class="f">Nueva contraseña<input name="nueva" type="password" minlength="8" autocomplete="new-password" required></label>
        <div><button class="btn" type="submit">Cambiar</button></div>
      </form>

    </div>
  </div>
  <div class="card" style="margin-top:12px"><h3>Usar en el celular</h3>
    <p class="hint">Con el celular conectado al Wi-Fi de la oficina, abre en el navegador <b class="code">${esc(location.origin)}</b> y entra con tu usuario. Luego toca <b>Instalar app</b>: quedará un ícono de Alimsa que se abre a pantalla completa, sin barra del navegador. En iPhone usa Safari → Compartir → Agregar a pantalla de inicio.</p></div>`;
  $('#gen').onclick=()=>{ $('#ntfy').value=canalAleatorio(); };
  $('#fAv').onsubmit=ev=>{ev.preventDefault(); const f=new FormData(ev.target); hacer(()=>api('/api/yo/avisos',{body:{ntfy:f.get('ntfy'),telegram:f.get('telegram')||''}}).then(()=>({msg:'Configuración guardada'})));};
  $('#probar').onclick=async()=>{ try{ const r=await api('/api/yo/prueba',{body:{}}); toast('Prueba: '+r.resultado.join(', ')); }catch(e){toast(e.message);} };
  $('#fCl2').onsubmit=async ev=>{ev.preventDefault(); const f=new FormData(ev.target); try{ await api('/api/yo/clave',{body:{actual:f.get('actual'),nueva:f.get('nueva')}}); ev.target.reset(); toast('Contraseña actualizada'); }catch(e){toast(e.message);} };
  const ci=$('#cInst'); if(ci) ci.onclick=instalarApp;
  $('#cPush').onclick=activarPush;
  (async()=>{ const el=$('#estPush'); if(!el) return;
    if(!pushPosible()){ el.innerHTML=window.isSecureContext?'Este navegador no las admite':'<span class="sla-run">Requieren la dirección segura (HTTPS)</span>'; return; }
    const sub=await suscripcionActual().catch(()=>null);
    el.innerHTML = sub&&Notification.permission==='granted' ? '<span class="sla-ok">Activadas</span>' : Notification.permission==='denied' ? '<span class="sla-bad">Bloqueadas en los ajustes</span>' : 'No activadas';
    if(sub&&Notification.permission==='granted') $('#cPush').textContent='Volver a registrar';
  })();
}

// ---------- enlaces desde QR: http://servidor:3000/#PC-02 ----------
function ruta(){
  const h=decodeURIComponent((location.hash||'').slice(1)).toUpperCase(); if(!h||!D) return false;
  if(h.startsWith('CASO=')){ const id=h.slice(5); history.replaceState(null,'',location.pathname); setTimeout(()=>abrirCaso(id),50); return false; }
  if(h==='REPORTAR' && TABS[D.yo.rol].some(t=>t[0]==='reportar')){ preEq=null; tab='reportar'; history.replaceState(null,'',location.pathname); return true; }
  const e=D.equipos.find(x=>x.id===h&&x.activo); if(!e) return false;
  if(!['personal','asistente','gerente'].includes(D.yo.rol)) return false;
  preEq=e.id; tab='reportar'; return true;
}
window.addEventListener('hashchange',()=>{ if(ruta()) render(); });
iniciar();
})();
