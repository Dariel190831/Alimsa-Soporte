# Alimsa Soporte

Programa para gestionar fallas de equipos, inventario y el seguimiento de hallazgos de auditoría informática.

**Dirección: https://alimsa.darielmencia.lat** — funciona las 24 horas desde cualquier país, en celulares y computadoras, sin que ninguna PC tenga que estar encendida.

## 1. Dónde funciona

El programa está en **Cloudflare** (plan gratis, sin tarjeta), en la cuenta de Dariel Mencia:

| Parte | Servicio de Cloudflare | Para qué |
|---|---|---|
| Programa | Workers (`alimsa-soporte`) | Atiende la app y la API |
| Base de datos | D1 (`alimsa`, SQLite) | Usuarios, casos, hallazgos, bitácora |
| Evidencias | KV (`EVID`) | Fotos y documentos adjuntos |
| Motor de alertas | Tarea programada cada minuto | Plazos, escalamientos, reporte mensual, hallazgos vencidos |

Límites del plan gratis (de sobra para la oficina): 100 000 peticiones al día, 5 GB de base de datos y 1 GB de evidencias. Se ven en el panel de Cloudflare → **Workers y Pages**.

El código de la nube está en la carpeta `nube/`. Para publicar un cambio: abrir una terminal en `nube/` y ejecutar `npx wrangler deploy`.

## 2. Versión local (solo respaldo)

`iniciar.bat` y `server.js` son la versión anterior, que corría en una PC de la oficina. **Ya no se usan**: lo que se registre ahí no aparece en la nube. La copia de la base tal como estaba antes de pasar a la nube está en `nube/.migracion/respaldo-antes-de-la-nube.db`.

## 3. Usuarios iniciales

La contraseña inicial está en `config.json` (`clave_inicial`), que **no se sube al repositorio**; si no existe, el programa genera una al azar la primera vez. Cada usuario debe cambiarla la primera vez que entra.

| Usuario | Rol | Qué puede hacer |
|---|---|---|
| `auditor` | Auditor | Todo el programa de auditoría (plan, controles, hallazgos, riesgos, plan de acción, dictamen e informe final); casos, inventario, reportes, automatizaciones, usuarios y bitácora **solo en lectura** |
| `gerente` | Gerente general | Panel, casos, anular casos, inventario, reglas, bitácora, usuarios; su parte del plan de acción |
| `asistente` | Asistente administrativo | Bandeja de casos, órdenes de compra, inventario, reglas; su parte del plan de acción |
| `subgerente`, `sistemas` | Personal de oficina | Reportar fallas y confirmar soluciones |
| `pcsolution` | Proveedor | Ver casos con orden, registrar atención y solución |

**Perfiles separados.** La empresa (gerente y asistente) gestiona TI; el auditor audita. La gente de Alimsa no ve los papeles de trabajo de la auditoría: en la pestaña **Plan de acción** ve las acciones recomendadas, avanza su estado y anota la evidencia, y cuando el auditor emite el dictamen aparece ahí el **informe final**. El auditor consulta los datos de TI como evidencia, pero no los modifica.

Cada persona debe tener su propio usuario, así la bitácora registra quién hizo cada cosa. No compartan cuentas. Hay dos formas de crear usuarios:

- **Crear cuenta** (en la pantalla de entrada): la persona escribe su nombre, usuario, área de trabajo y contraseña. La cuenta queda **pendiente** hasta que el gerente la apruebe en la pestaña **Usuarios** y le asigne un rol. El gerente recibe un aviso (regla R12).
- **Nuevo usuario** (pestaña Usuarios): el gerente la crea directamente con una contraseña inicial, que la persona cambia al entrar.

Áreas de trabajo disponibles: Gerencia, Subgerencia, Administración, Sistemas, Supervisión, Operaciones, Auditoría, Proveedor externo y Otra.

## 4. App en el celular

Abre **https://alimsa.darielmencia.lat** en el celular e instálala:

**Instalar la app:**
- **Android:** abre la dirección en Chrome → menú ⋮ → **Instalar app**.
- **iPhone:** ábrela en Safari → **Compartir** → **Agregar a pantalla de inicio**.
- **PC:** en Edge o Chrome, pulsa el ícono de instalar en la barra de direcciones.

La app se abre a pantalla completa, sin barra del navegador.

**Notificaciones:** dentro de la app, ve a **Mi cuenta → Activar notificaciones** y pulsa **Enviar prueba**. Llegan aunque la app esté cerrada. En iPhone primero hay que instalarla.

**Alternativas sin la app: ntfy y Telegram.** Cada persona lo configura en **Mi cuenta → Alertas en el celular**:

1. Instala la app gratuita **ntfy** (Play Store o App Store).
2. En el programa pulsa **Generar** y luego **Guardar**.
3. En la app ntfy toca **+** y suscríbete al mismo nombre de canal.
4. Pulsa **Enviar prueba** para comprobar que llega.

**Telegram (opcional):** crea un bot con @BotFather, pega su token en `config.json` (`"telegram_token"`) y reinicia el programa. Cada persona pone su *chat ID* en Mi cuenta.

**WhatsApp:** necesita una cuenta de WhatsApp Business API, que tiene costo mensual. No está incluido.

## 5. Para la auditoría

- **Auditoría**: tabla de hallazgos (hallazgo, gobernanza COBIT, riesgo, solución, responsable, fecha límite, cumple, fecha) con evidencias adjuntas. Cada archivo guarda su huella SHA-256.
- **Informe de auditoría**: botón en la pestaña Auditoría. Se imprime o se guarda como PDF desde el navegador.
- **Exportar a Excel**: hallazgos, casos, inventario, avisos y bitácora.
- **Bitácora**: registro de todas las acciones (inicios de sesión, reportes, cambios, evidencias, exportaciones). No se puede editar desde el programa. Cada registro va encadenado al anterior con SHA-256, y el botón **Verificar integridad** detecta si alguien la alteró directamente en la base de datos.
- **Etiquetas QR**: en **Inventario → Etiquetas QR** (todas) o con el botón **QR** de cada fila. Se imprimen 3 por fila en hoja carta; también se pueden guardar como PDF. Al escanear una con la cámara del celular, se abre **Reportar falla** con ese equipo ya elegido; si la persona no ha iniciado sesión, primero se le pide. Los códigos usan la dirección de `url_publica`. Al agregar un equipo nuevo, imprime solo su etiqueta con el botón **QR**.
- Los casos no se borran: se **anulan** con motivo. La única excepción es el botón único **Borrar casos de ejemplo** (pestaña Usuarios), que también queda registrado.

## 6. Respaldo

- Cloudflare D1 guarda por su cuenta un historial de la base (*Time Travel*), que permite volver a un momento de los últimos días.
- Además, conviene sacar una copia propia cada mes (la regla R8 lo recuerda). En una terminal, dentro de `nube/`:
  ```
  npx wrangler d1 export alimsa --remote --output respaldo-AAAA-MM-DD.sql
  ```
  Guarda ese archivo en un disco externo. Las evidencias se descargan desde el programa (cada una lleva su huella SHA-256 en el informe y en el Excel).

## 7. Configuración

Se cambia en `nube/wrangler.toml` (sección `[vars]`) y se aplica con `npx wrangler deploy`:

| Clave | Para qué |
|---|---|
| `URL_PUBLICA` | Dirección del programa. La usan las etiquetas QR: si se cambia, hay que reimprimirlas. |
| `SLA_HORAS` | Tiempo acordado con el proveedor por prioridad |
| `NTFY_SERVIDOR` | Servidor de ntfy (por defecto el público `https://ntfy.sh`) |
| `PUSH_CONTACTO` | Contacto que se informa a los servicios de notificaciones |
| `PBKDF2_ITER` | Fuerza del cifrado de contraseñas nuevas (50 000) |

El token de Telegram (opcional) se guarda como secreto: `npx wrangler secret put TELEGRAM_TOKEN`.

## 8. Limitaciones conocidas

- El programa está en internet. La protección es el inicio de sesión: contraseñas propias, bloqueo de 5 minutos tras 5 intentos fallidos y bitácora con la IP real de cada acceso. Revisa la bitácora periódicamente.
- Los avisos por ntfy pasan por el servidor público ntfy.sh. Trata el nombre del canal como una contraseña.
- El motor de alertas revisa cada minuto; un aviso puede tardar hasta un minuto en salir.
- Los datos de la auditoría quedan guardados en Cloudflare (cuenta de Dariel Mencia). Si la empresa necesita que estén en sus propios equipos, se puede volver a la versión local.
