![UCASAL Student: el campus pensado para el celular](.github/cover.webp)

# UCASAL Student

[![CI](https://github.com/iaaan12/ucasal-student/actions/workflows/ci.yml/badge.svg)](https://github.com/iaaan12/ucasal-student/actions/workflows/ci.yml)

> Proyecto estudiantil independiente, sin afiliación oficial con UCASAL ni Moodle.

**Stack:** Next.js 16, React 19, TypeScript, Zod, IndexedDB y Service Worker.

Cliente web mobile-first para el campus Moodle de Economía y Administración de UCASAL. Moodle sigue siendo la autoridad de autenticación y datos; esta aplicación aporta una interfaz rápida, instalable y diseñada primero para iPhone.

La fase Student OS mantiene el MVP y agrega organización personal, detección propia de cambios, búsqueda local y herramientas de estudio basadas exclusivamente en contenido académico real. No modifica Moodle, no usa scraping y no lo incrusta en un `iframe`.

## Arquitectura

```text
iPhone / navegador
        │
        ▼
Next.js App Router
        │
        ├── Server Components (pantallas privadas)
        └── Route Handlers (BFF / API interna)
                    │
                    ▼
          Sesión HttpOnly cifrada
                    │
                    ▼
             Cliente Moodle REST
                    │
                    ▼
     Campus Economía y Administración
```

Toda comunicación con Moodle vive bajo `src/lib/moodle`. Los componentes reciben modelos internos normalizados y no dependen de la forma cruda de las respuestas Moodle.

## Funcionalidad actual

- Login real mediante `POST /login/token.php` con `service=moodle_mobile_app`.
- Validación obligatoria del token con `core_webservice_get_site_info` antes de crear una sesión.
- Perfil y campus reales.
- Materias reales mediante `core_enrol_get_users_courses`.
- Dashboard “Hoy” con próximo pendiente real, agenda del día y novedades.
- Feed `/novedades` generado por diferencias estructuradas entre snapshots Moodle, con IDs deterministas y estado visto exclusivamente local.
- Centro `/pendientes` con entregas, quizzes y eventos agrupados en la zona `America/Argentina/Salta`.
- Spotlight global (`Ctrl/Cmd + K`) sobre materias, secciones, módulos, archivos, novedades y resúmenes guardados.
- Contenido interno de cada curso mediante `core_course_get_contents`, organizado por secciones, módulos, archivos y completion cuando Moodle lo entrega.
- Buscador local dentro de una materia, acordeones persistentes y fallback visible para plugins externos; `unknown` queda reservado para datos sin `modname` utilizable.
- Agenda `/agenda` con vistas Agenda/Calendario y zona `America/Argentina/Salta`.
- Centro de notificaciones real; `readOnMoodle` y `seenLocally` permanecen separados si Moodle no permite marcar lectura.
- Proxy autenticado de archivos (`/api/files/[courseId]/[moduleId]/[contentIndex]`) sin tokens en el navegador.
- Polling visible/online, sincronización global secuencial cada 10 minutos, BroadcastChannel, deduplicación y backoff. Un fallo de un curso no corta los demás.
- Snapshots, índice, historial, resúmenes, prácticas y planes namespaced por usuario en IndexedDB; logout elimina datos académicos privados.
- Descarga offline explícita de archivos desde el proxy seguro. Nunca se descargan todos los PDFs automáticamente.
- Notification API solo tras interacción desde Perfil; no hay Web Push remoto.
- Centro Estudiar por materia: preguntas con citas, resumen de selección, flashcards, práctica y planificación semanal. La recuperación de contexto es lexical y local; no usa una base vectorial.
- Resúmenes persistentes con hash de fuentes, aviso de contenido cambiado e indexación local.
- Preferencia de IA en Perfil; al desactivarla se ocultan las acciones y no se envían solicitudes.
- Extracción server-side de texto PDF preparada con `pdf-parse` (Apache-2.0); PDF escaneado se reporta sin OCR.
- Sesión stateless cifrada y compatible con Vercel.
- Apariencia Sistema, Claro y Oscuro.
- Manifest, iconos, metadatos Apple y Service Worker con shell público offline.
- Diseño Liquid Glass con safe areas, navegación adaptativa y reduced motion.

## Requisitos

- Node.js 20.16 o posterior (requerido por `pdf-parse` 2.x).
- npm 10 o posterior.
- Acceso de red al campus UCASAL.
- Una cuenta UCASAL válida para la prueba autenticada.

## Instalación

```bash
npm install
```

Copiar `.env.example` como `.env.local` y reemplazar `SESSION_SECRET` por un secreto aleatorio propio.

PowerShell permite generar uno sin mostrar ni guardar credenciales UCASAL:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(48))
```

Variables:

```dotenv
MOODLE_BASE_URL=https://economia-administracion.campusvirtual.ucasal.edu.ar
SESSION_SECRET=un-secreto-aleatorio-de-al-menos-32-bytes
SESSION_TTL_SECONDS=604800
MOODLE_REQUEST_TIMEOUT_MS=10000
AI_ENABLED=false
AI_BASE_URL=
AI_API_KEY=
AI_MODEL=
AI_TIMEOUT_MS=120000
AI_MAX_SOURCE_CHARS=120000
AI_MAX_CHUNK_CHARS=12000
AI_MAX_OUTPUT_TOKENS=4000
```

- `SESSION_SECRET` es obligatorio, debe tener al menos 32 bytes y nunca debe subirse al repositorio.
- `SESSION_TTL_SECONDS` acepta entre 15 minutos y 30 días; el valor por defecto es 7 días.
- `MOODLE_REQUEST_TIMEOUT_MS` acepta entre 1 y 30 segundos; el valor por defecto es 10 segundos.
- `AI_ENABLED` permanece en `false` por defecto. Con `true`, `AI_BASE_URL`, `AI_API_KEY` y `AI_MODEL` son obligatorios; la clave se usa exclusivamente server-side.
- Los límites `AI_MAX_*` controlan tamaño de fuentes, chunks y salida. El timeout admite hasta dos minutos por defecto.

Desarrollo:

```bash
npm run dev
```

Abrir `http://localhost:3000`. Para probar instalación y Service Worker desde otro dispositivo se necesita HTTPS; un deployment Preview de Vercel es la opción más directa.

## Autenticación y sesión

1. El navegador envía usuario y contraseña únicamente a `POST /api/auth/login`.
2. El servidor valida origen, tamaño del body y estructura Zod, y aplica rate limiting básico.
3. El servidor envía las credenciales a Moodle para obtener un token.
4. El token se valida inmediatamente con `core_webservice_get_site_info`.
5. Solo después de esa validación se crea la sesión.
6. La contraseña sale de alcance al terminar la solicitud y no se escribe en logs, cookies, almacenamiento web ni base de datos.

La cookie contiene únicamente:

```ts
{
  moodleToken: string;
  userId: number;
  issuedAt: number;
  expiresAt: number;
}
```

El payload se serializa, la clave AES de 256 bits se deriva desde `SESSION_SECRET` usando HKDF con SHA-256 y cada cifrado utiliza un IV aleatorio de 96 bits con AES-GCM. El authentication tag queda incluido en el ciphertext Web Crypto.

En producción la cookie se llama `__Host-ucasal-session` y utiliza `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` y ningún atributo `Domain`. En localhost usa `ucasal-session` sin `Secure` para permitir HTTP de desarrollo.

La expiración local no se confunde con la validez del token Moodle. Solo una respuesta Moodle clasificada como `INVALID_TOKEN` elimina la cookie; timeouts, errores de red o caídas temporales mantienen la sesión local.

## Endpoints internos

| Método | Ruta                                                   | Comportamiento                                                                          |
| ------ | ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `POST` | `/api/auth/login`                                      | Autentica, valida site info y crea la cookie cifrada.                                   |
| `GET`  | `/api/auth/session`                                    | Devuelve únicamente el perfil normalizado o `authenticated: false`.                     |
| `POST` | `/api/auth/logout`                                     | Elimina completamente la cookie local.                                                  |
| `GET`  | `/api/courses`                                         | Devuelve materias normalizadas de la sesión actual.                                     |
| `GET`  | `/api/courses/[courseId]/content`                      | Contenido normalizado; degrada con `available:false` si el servicio no está habilitado. |
| `GET`  | `/api/calendar/upcoming`                               | Próximos eventos reales del calendario Moodle.                                          |
| `GET`  | `/api/notifications`                                   | Notificaciones reales y estado local/Moodle.                                            |
| `POST` | `/api/notifications/[id]/read`                         | Intenta sincronizar lectura con Moodle sin fingir éxito.                                |
| `GET`  | `/api/files/[courseId]/[moduleId]/[contentIndex]`      | Proxy privado de archivo con allowlist anti-SSRF.                                       |
| `GET`  | `/api/files/[courseId]/[moduleId]/[contentIndex]/text` | Extrae texto PDF server-side con límites; no hace OCR.                                  |
| `POST` | `/api/ai/summarize`                                    | Resumen explícito; con la flag por defecto responde `AI_DISABLED`.                      |
| `POST` | `/api/ai/ask`                                          | Pregunta por materia con recuperación local y fuentes verificadas.                      |
| `POST` | `/api/ai/study`                                        | Genera flashcards o práctica con schemas estrictos.                                     |
| `POST` | `/api/ai/week`                                         | Prioriza pendientes Moodle reales según el tiempo diario elegido.                       |
| `GET`  | `/api/avatar`                                          | Proxy autenticado y no cacheable para no exponer el token en la URL.                    |

En desarrollo existen además `/dev/pdf` y `/dev/ai`. `/dev/pdf` selecciona un PDF real de la sesión, inspecciona el proxy autenticado, valida la firma `%PDF-`, registra hashes de descarga/entrada del parser, ejecuta primero el mismo `pdf-parse` y, sólo si falla, intenta recuperación page-by-page con `pdfjs-dist`. Muestra una muestra limitada, páginas extraídas/fallidas, genera chunks, compara el documento con el índice local y prueba el `retrieveCourseContext` que usa Ask Course. El botón de compatibilidad recorre explícitamente los PDFs visibles de la materia y resume primary/recovery/partial/unreadable/scanned. Los errores del parser se muestran sanitizados, sin stack, URLs ni secretos. Si se ingresa una pregunta, ejecuta también el provider y reporta status HTTP, parsing y citas sin mostrar la respuesta raw. `/dev/ai` prueba la conexión con el texto inocuo `Respondé exactamente con: OK`.

Todas las respuestas autenticadas declaran `Cache-Control: private, no-store, max-age=0`. El token Moodle nunca forma parte de una URL interna ni se devuelve al navegador.

## Moodle

Funciones utilizadas:

- `core_webservice_get_site_info`
- `core_enrol_get_users_courses`
- `core_course_get_contents`
- `core_calendar_get_calendar_upcoming_view`
- `message_popup_get_popup_notifications`
- `core_message_mark_notification_read` (si UCASAL lo habilita)

El cliente centralizado envía las llamadas REST como `application/x-www-form-urlencoded` a `/webservice/rest/server.php`, con timeout, `moodlewsrestformat=json`, validación Zod y traducción de errores.

Las solicitudes deshabilitan redirecciones automáticas para impedir que una respuesta `3xx` reenvíe la contraseña o el token a otro destino. La expiración se reconoce solo con códigos o mensajes oficiales específicos de Moodle; una excepción de permisos genérica no elimina la sesión.

Moodle es la única fuente de verdad: no se inventan fechas, entregas, notas, porcentajes, estados ni notificaciones. El HTML se sanitiza con allowlist antes de renderizarlo y se eliminan scripts, handlers, iframes inseguros y parámetros `token`/`wstoken`. El proxy de archivos solo acepta el origen Moodle y paths `pluginfile.php`, con `private, no-store` y el token añadido únicamente server-side.

Durante desarrollo puede registrar eventos seguros de esta forma:

```text
[Moodle] core_webservice_get_site_info 200 341ms
```

Los logs no contienen contraseña, token, cookie ni `SESSION_SECRET`.

## PWA y caché

El manifest usa `display: standalone`, iconos PNG generados por rutas públicas y soporte de safe areas para iPhone. El Service Worker registra exclusivamente:

- una pantalla pública de conexión perdida;
- manifest;
- iconos públicos;
- chunks estáticos de Next.js visitados.

Ante una navegación sin red, el Service Worker muestra esa pantalla pública ya precargada. No almacena la respuesta HTML solicitada ni cachea APIs privadas. La UI académica puede mostrar el último snapshot namespaced de IndexedDB y vuelve a consultar Moodle al recuperar conexión.

## Diagnóstico local

Con `npm run dev`, una sesión autenticada puede abrir:

- `/dev/moodle`: capabilities, shapes y conteos de Moodle.
- `/dev/qa`: auditoría read-only tolerante a fallos sobre todos los cursos accesibles, tipos de módulo, archivos, enriquecimientos y metadatos crudos de plugins externos.

Ambas rutas existen solamente en development y nunca imprimen tokens, cookies, claves ni respuestas académicas completas.

## Alcance actual

Esta fase se ejecuta solo en local. No configura ni modifica Vercel, SAG, Redis, Postgres, Supabase, Web Push remoto, cron, analytics, pagos ni producción.

## Calidad

```bash
npm run lint
npm test
npm run build
npm run format:check
```

Las pruebas cubren cifrado y descifrado, AES-GCM, validación, SSRF, normalizadores, novedades, deduplicación, pendientes, fechas Salta, búsqueda, aislamiento por usuario, recuperación de contexto, citas, schemas IA, caché/hash, flashcards, práctica, plan semanal, offline y QA parcial. No usan credenciales reales.

## Cómo probar la fase académica

1. Ejecutar `npm run dev` e iniciar sesión con las credenciales UCASAL escritas directamente en la aplicación.
2. Abrir `/materias`, entrar a una materia y verificar secciones, módulos, archivos y el enlace `Ver` del proxy.
3. Abrir `/agenda` y alternar Agenda/Calendario. Con la app visible, volver a Moodle y cambiar un evento o contenido si es posible para observar el polling.
4. Abrir la campana del header. En Perfil, activar Notification API solo después de tocar el botón.
5. Con `AI_ENABLED=false`, el botón Resumir informa que la feature está desactivada. Para un proveedor local compatible, completar las cuatro variables AI sin enviar tokens ni perfil.
6. Cerrar sesión y comprobar que snapshots académicos y estados vistos del usuario desaparecen del almacenamiento local.

## Limitaciones actuales

- La disponibilidad final de cada función depende de los Web Services habilitados por UCASAL.
- La auditoría real de los cursos requiere una sesión local iniciada por el usuario; los tests no incorporan credenciales.
- La disponibilidad final de cada Web Service depende de UCASAL; cada feature tiene fallback y diagnóstico.
- Las calificaciones siguen limitadas por `nopermissions` del Web Service UCASAL.
- No se implementan OCR, spaced repetition completo, búsqueda vectorial, Web Push/VAPID, Redis, cron, analytics ni base remota.
- PDF extraction soporta PDF con texto; un escaneado devuelve `hasText:false` y requiere OCR futuro.
- Offline conserva información ya sincronizada y archivos elegidos. Una ruta privada nunca visitada no se precarga ni cachea como HTML.

## Próximas fases

1. Validar con UCASAL permisos de calificaciones y los cursos que el QA marque como parciales.
2. Evaluar OCR y referencias por página únicamente si la extracción puede conservarlas con fiabilidad.
3. Diseñar infraestructura distribuida y observabilidad recién antes de producción.
