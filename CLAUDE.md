# KLIA — App

## Project
SaaS platform for healthcare professionals in Argentina.
Repository: dibrand-dev/klia
Production: https://app.klia.com.ar
Landing: https://www.klia.com.ar (repo: dibrand-dev/klia-landing)
Super Admin panel: https://app.klia.com.ar/ops/login

## Stack
- Next.js 14 App Router + TypeScript
- Supabase (PostgreSQL + Auth + Storage + RLS)
- Tailwind CSS + custom CSS design system (CSS variables)
- Vercel (CI/CD from main branch for production; `staging` branch + klia-staging Supabase project for high-risk changes — ver "Flujo de deploy")
- Mercado Pago OAuth (each professional connects their own MP account)
- Google Calendar + Google Drive API (OAuth per professional)
- Brevo API (transactional emails from hola@klia.com.ar)
- Gemini API (AI clinical summaries)
- Orchard AI (voice transcription — Whisper large-v3-turbo)
- pdflib (PDF generation for OS planillas)
- googleapis npm package (Google Drive file management)

## Key rules
- Ver "Flujo de deploy" más abajo — ya no es siempre push directo a main, depende del tipo de cambio
- Always show SQL before executing in Supabase
- Always run `npm run build` before committing
- Never use `window.confirm()` — use ConfirmDialog component
- Never use modals for complex interactions — always use SlideOver
- Never hardcode prices — read from Supabase `planes` table
- Always commit with descriptive message in format: `feat/fix/chore: description`
- Super Admin auth is separate: /ops/login → checks admin_users table
- Emails always sent via Brevo, never via Supabase default templates
- Pixel-perfect implementation of designs — never invent UI decisions
- CSS design system uses CSS variables (--ink, --surface, --border, etc.) not Tailwind for custom components
- La marca se escribe Klia (no KLIA) en todo texto visible.

## Flujo de deploy

KLIA tiene dos ambientes: producción (main, Vercel + Supabase Klin) y staging (rama `staging`, Vercel + Supabase klia-staging).

**Va directo a main:** cambios de UI, copy, estilos, fixes aislados que no tocan autenticación, middleware, RLS, ni la resolución de terapeuta_id/colaboradores.

**Pasa por staging primero:** cualquier cambio que toque auth, middleware.ts, handle_new_user, políticas RLS, o call sites que dependan de terapeuta_id (incluye toda la Fase B del rol Colaboradora). Flujo: commit y push a `staging` → verificar en la URL de staging con la cuenta norberto@dibrand.co → si está bien, merge de staging a main → verificar de nuevo en producción.

`git push origin HEAD:main` para producción, `git push origin HEAD:staging` para staging — nunca confundir destino.

### Entornos e infraestructura (verificado 2026-10-30)

**Staging existe y está operativo. KLIA SÍ tiene entorno de staging/preview** — no asumir lo contrario ni decir "se prueba directo en producción" para cambios de auth/middleware/RLS.

| | Producción | Staging |
|---|---|---|
| Rama | `main` | `staging` |
| Supabase | proyecto `Klin`, ref `bdokvwturcbebsjxtbpi` | proyecto `klia-staging`, ref `cxtvldzsceukuepbchkw` |
| Vercel | proyecto `klin-app` (`prj_lY3z2V4tGdBxO4arjM92AR4cLRMq`), deploy de producción | mismo proyecto `klin-app`: cada push a `staging` genera un deployment de **Preview** (`target: null`) con su propia URL |

- **Para probar en staging usar siempre https://staging.klia.com.ar**, nunca la URL propia de cada Preview.
- Vercel team: `dibrand-devs-projects` (`team_pgFeqpGsn3Dnn0wjpHRlDW8e`). Proyectos: `klin-app` (esta app) y `klia-landing` (landing, repo aparte).
- **Herramientas disponibles para quien trabaje en este repo (Claude en chat/Cowork/Code):** conectores MCP a **Supabase** (ambos proyectos), **Vercel** y **GitHub**. Antes de decir que algo "no se puede verificar" o de pedirle a Norberto que lo mire a mano, consultar el estado real con esos conectores (migraciones, tablas, deployments, ramas).
- El SQL se ejecuta **por separado en cada proyecto**: primero en `klia-staging`, validar, y recién después en `Klin` (producción). Un cambio de schema aplicado solo en uno de los dos deja los entornos divergentes.

**Estado conocido de staging al 2026-10-30 (puede estar desactualizado, re-verificar antes de depender de esto):**
- Atrasado respecto de producción: última migración en staging `20261009…`, en producción `20261029…`. Producción tiene 64 tablas, staging 61: faltan `pagos_suscripcion`, `registros_especialidad` y `whatsapp_cuentas_habilitadas`, además de varios cambios de columnas posteriores al 09/10.
- La rama `staging` quedó en `74332ae` (25/10), detrás de `main`. Antes de probar algo ahí hay que traer `main` a `staging` y aplicar las migraciones faltantes en `klia-staging`.
- Las tablas `planes` y `codigos_descuento` están **vacías** en staging (0 filas): para probar planes, códigos o canjes hay que sembrarlas primero.
- Las migraciones tienen nombres distintos entre ambos proyectos (sufijo `_prod` / `_staging`), así que no se pueden comparar solo por nombre: comparar por tablas/columnas.

## CRITICAL — Supabase: new tables require explicit GRANTs (breaking change 2026-05-30)

Every new `CREATE TABLE` in the `public` schema MUST include:

```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nombre_tabla TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nombre_tabla TO service_role;
ALTER TABLE public.nombre_tabla ENABLE ROW LEVEL SECURITY;
```

Without these GRANTs the table is inaccessible via supabase-js and the app fails silently.
Always include them in the same migration file as the CREATE TABLE.

### Tablas y funciones nuevas en Supabase (obligatorio desde 30/10/2026)
- Toda tabla nueva en `public` necesita GRANT explícito en la misma migración/SQL que la crea: `select, insert, update, delete` a `authenticated` y a `service_role`.
- `anon`: solo `select`, y solo si la tabla se consulta sin sesión vía supabase-js. Si el acceso público pasa por un endpoint con `service_role`, NO dar grants a `anon`.
- Toda tabla nueva: `enable row level security` + policies explícitas.
- Funciones RPC `SECURITY DEFINER`: `revoke execute ... from public, anon;` y `grant execute ... to authenticated, service_role;` según corresponda.
- Sin GRANT, la Data API devuelve "permission denied": no es un bug de código.
- El SQL se ejecuta manualmente en el dashboard de Supabase, nunca dentro del prompt de Claude Code.

## CRITICAL — Mandatory testing after auth/middleware changes

Any change to middleware, auth routes, profiles, RLS policies, or handle_new_user trigger REQUIRES completing full registration+login test before pushing to main:

1. Register new user with test email
2. Verify confirmation email arrives
3. Confirm email → verify redirect to `/bienvenida`
4. Verify profile created correctly in `profiles` table
5. Login → verify dashboard loads
6. Delete test user when done

## Auth flow
- Professional login: www.klia.com.ar/login → app.klia.com.ar/auth/callback → /dashboard
- Super Admin login: app.klia.com.ar/ops/login → /ops/dashboard
- Google OAuth: /api/auth/google → /api/auth/google/callback
- Registration: /api/auth/registro → Brevo confirmation email → /auth/confirm (client-side hash handler) → /bienvenida

## Key files
- src/middleware.ts — route protection with PUBLIC_ROUTES list
- src/app/auth/callback/route.ts — server-side auth callback (PKCE)
- src/app/auth/confirm/page.tsx — client-side implicit flow handler
- src/lib/brevo.ts — email client (enviarEmail function)
- src/lib/email-templates.ts — 15+ email templates
- src/lib/mercadopago.ts — MP config
- src/lib/google-calendar.ts — Google Calendar helpers
- src/lib/google-drive.ts — Google Drive helpers (getOrCreateFolder, uploadFileToDrive)
- src/lib/sync-google-calendar.ts — sync functions
- src/lib/deuda.ts — debt calculation logic (calcularDeudaMes)
- src/lib/monedas.ts — multi-currency helpers
- src/lib/recurrentes.ts — recurring appointment logic
- src/lib/feriados.ts — national/provincial holidays (nolaborables.com.ar API)
- src/lib/especialidades.ts — 42 medical specialties list
- src/lib/planillas/ — PDF generators per OS (hospital-italiano.ts, ioma.ts, motor-generico.ts)
- src/hooks/useTerminologia.ts — configurable terminology (sesión/consulta)

## Key components
- src/components/pacientes/PacienteDetalle.tsx — patient profile with tabs (includes AsistenciaTab/Facturación)
- src/components/pacientes/PacienteHeader.tsx — patient profile header with action buttons
- src/components/pacientes/PlanillaOSSlide.tsx — planilla generation with sesiones declaradas
- src/components/pacientes/ArchivosTab.tsx — patient files via Google Drive
- src/components/pacientes/facturacion.css — pixel-perfect CSS for Facturación tab
- src/components/cobros/CobrosClient.tsx — cobros module (grouped by patient)
- src/components/cobros/DetallePacienteSlide.tsx — patient debt detail (all months, no filter)
- src/components/agenda/AgendaSemanal.tsx — weekly agenda view
- src/components/agenda/TurnoDetalleModal.tsx — appointment detail with 4 action buttons
- src/components/ajustes/AjustesClient.tsx — settings with terminologia, horarios, feriados sections
- src/components/ui/VoiceRecorder.tsx — voice recording with Orchard AI transcription

## Key pages
- src/app/(dashboard)/cobros/page.tsx — cobros server component (filters estado IN realizado,no_asistio AND fecha_hora <= now)
- src/app/(dashboard)/pacientes/[id]/page.tsx — patient profile page
- src/app/(dashboard)/facturacion/page.tsx — OS liquidation page
- src/app/ops/ — Super Admin panel

## API routes (key ones)
- POST /api/auth/registro — user registration
- GET /api/auth/google — Google OAuth initiation (scopes: calendar.events + drive.file)
- POST /api/cobros/registrar — register payment
- POST /api/cobros/pago-a-cuenta — global payment distribution (oldest to newest)
- POST /api/cobros/pago-parcial-mes — partial month payment
- DELETE /api/cobros/eliminar-cobro — delete individual payment record
- GET /api/feriados — national/provincial holidays
- POST /api/ajustes/aplicar-feriados — apply holiday bonification to sessions
- GET /api/archivos/listar — list patient Drive files
- POST /api/archivos/subir — upload file to Google Drive
- DELETE /api/archivos/eliminar — delete from Drive + DB
- GET /api/sesiones-declaradas — get declared sessions for planilla
- POST /api/sesiones-declaradas — save declared sessions
- POST /api/planillas/hospital-italiano — generate HI planilla PDF
- POST /api/planillas/ioma — generate IOMA planilla PDF
- POST /api/planillas/generar — generic OS planilla
- PATCH /api/turnos/estado — update session state inline
- POST /api/notas/transcribir — transcribe audio via Orchard AI
- GET /api/cron/recordatorios — daily reminders cron (runs 12:00 UTC = 09:00 ART), email + WhatsApp
- GET /api/cron/bloquear-trials — trial blocking cron (runs 06:00 UTC)
- POST /api/booking/crear — public booking: creates reserva/turno (particular+pago exigido → `reservas_pendientes_pago` only, no turno yet)
- POST /api/booking/mp-preferencia — creates MP preference from a `reservas_pendientes_pago` hash
- POST /api/booking/confirmar — Payment Brick confirmation → `crearReservaDesdePago()`
- POST /api/booking/confirmar-transferencia — creates turno 'pendiente' for transferencia payment
- GET/POST /api/whatsapp/webhook — Meta Cloud API inbound webhook (botones, texto libre, baja)

## Database — key tables
- profiles — professional profiles (terminologia, horarios_por_dia, feriados_nacionales, feriados_provinciales, firma_url, firma_sello_url)
  - `profiles.dni` (text, nullable) — DNI del profesional. Columna existente en producción con GRANTs completos a authenticated/service_role. NO correr ALTER TABLE para crearla. Se captura en el onboarding (step 2, obligatorio) y es editable en Ajustes. Usado para integración SISA/REFEPS (WS020).
- pacientes — patients (os_config_id FK → profesional_obras_sociales, firma_paciente_url, honorarios, moneda)
- turnos — appointments (estado: pendiente/confirmado/en_consultorio/realizado/no_asistio/cancelado; estado_pago: pendiente/pagado/pago_parcial/bonificado; recordatorio_enviado)
- notas_clinicas — clinical notes (rich text HTML)
- cobros — payment records (turno_id, monto_cobrado, medio_pago, fecha_cobro)
- profesional_obras_sociales — OS config per professional (nombre, planilla_template_id)
- planilla_templates — OS planilla templates (slug, config JSON)
- sesiones_declaradas — declared sessions for OS planillas (paciente_id, mes, anio, fecha, hora_entrada, hora_salida)
- archivos_paciente — patient files metadata (google_drive_file_id, google_drive_url, categoria)
- google_calendar_tokens — OAuth tokens per professional (access_token, refresh_token)
- suscripciones — MP subscriptions
- admin_users — Super Admin users
- configuracion_global — global config (voz_duracion_max_segundos)
- modulos_config — feature modules per plan
- plan_funcionalidades — features per plan
- planes — subscription plans
- colegios — convenios institucionales con colegios profesionales (nombre, contacto_nombre, contacto_email, fecha_acuerdo, activo)
- codigos_descuento — códigos de descuento por colegio (colegio_id FK, codigo, porcentaje_descuento, usos_maximos, usos_actuales, activo)
  - `profiles.codigo_descuento_id` (FK a codigos_descuento, nullable) y `profiles.codigo_aplicado_fecha` — se setean vía RPC `aplicar_codigo_descuento(p_profile_id, p_codigo)`, nunca directo. El RPC hace grandfathering: si el colegio corta el convenio (`codigos_descuento.activo = false`), los profesionales que ya tenían el código aplicado conservan el descuento — no se revalida `activo` en cada cobro, solo al momento de aplicar el código.
- reservas_pendientes_pago — reserva pública particular con pago exigido antes de crear paciente/turno (hash PK, datos del paciente y de la reserva, estado pendiente/procesada/vencida, turno_id, expira_at). Solo service_role, ver sección "Reserva pública con pago" más abajo.
- whatsapp_mensajes — historial de mensajes de WhatsApp (turno_id, paciente_id, profesional_id, tipo: recordatorio/entrante_texto/entrante_boton/respuesta_automatica/baja_recibida, telefono, estado: enviando/enviado/entregado/leido/fallido/recibido, wa_message_id UNIQUE para dedupe de reintentos de Meta, error, created_at). Nunca guarda el contenido del mensaje (Ley 25.326).
- whatsapp_cuentas_habilitadas — habilitación manual de WhatsApp por cuenta (profile_id PK, solo service_role) — excepción al plan, ver `puedeUsarWhatsApp()`.
- whatsapp_config — phone_number_id de WhatsApp Business por profesional (profesional_id, phone_number_id, activo) — si no hay fila activa, cae a la env var global `WHATSAPP_PHONE_NUMBER_ID`.

## OPS — Tabla de Prestadores (rediseñada 2026-07)

`src/components/ops/PrestadoresTable.tsx` + `src/app/ops/(protected)/prestadores/page.tsx`:

- **Columna "Colegio" reemplazada por "Código"**: antes traía nombre completo del colegio (3 queries encadenadas `profiles`→`codigos_descuento`→`colegios`); ahora solo el código (`COLE215`) con el `%` de descuento en un tooltip CSS puro (`group-hover`, sin JS) — elimina la query a `colegios` por completo.
- **Sin scroll horizontal**: contenedor a `max-w-[1400px]` (antes 1200px), padding de celdas `px-3` (antes `px-6`), columna Profesional con nombre y email truncados a 30 caracteres (`TruncatedCell`, `title=` con el texto completo) — ancho de tabla ahora es prácticamente fijo, no depende del largo real de los datos.
- **Ordenamiento por header**: click en Profesional/Especialidad/Plan/Estado/Registro/Último acceso ordena, un segundo click invierte. Estado en la URL (`?sort=&dir=`) vía `router.replace`, sorteo client-side (no hay paginación todavía). Dirección default por tipo de columna: texto → A→Z, fechas → más reciente primero, Plan/Estado → por rank de urgencia/jerarquía (`PLAN_RANK`/`ESTADO_RANK` en el componente), no alfabético — alfabético en esas dos no tiene ningún significado operativo.
- **Nota**: los `<select>` de filtro por Plan/Estado en el formulario de búsqueda son decorativos — el RPC `admin_get_profiles` solo acepta `p_search`, nunca se llegó a implementar el filtrado real por esos dos campos. Pendiente, no tocado en este cambio.

## Mercado Pago / Suscripciones — RLS (agregado 2026-07)

Todas las tablas de precios/descuentos tienen RLS habilitado. Patrón de policies que **hay que seguir siempre para nuevas tablas de este tipo**:

- **Bug recurrente ya cazado dos veces**: escribir `admin_users.id = auth.uid()` en el `qual` de una policy de admin. Esto está MAL — `admin_users.id` es la PK propia de esa tabla, no el UUID de Supabase Auth. El patrón correcto, usado en el resto del proyecto (`requireAdminUser()` en `src/lib/ops/auth.ts` matchea por email), es:
  ```sql
  EXISTS (SELECT 1 FROM admin_users a WHERE a.email = auth.email() AND a.activo = true)
  ```
  Si una tabla nueva de Ops tiene una policy de admin que compara `id = auth.uid()`, es casi seguro un bug — corregir a email antes de shipearla.
- **`planes`**: policy `authenticated_select_public_active_plans` (`USING (es_publico = true AND activo = true)`) — sin esto, `getPlanInfo`/`getMonto` devuelven precio `null` en silencio para cualquier profesional logueado (bug del "$0 en cuenta-bloqueada").
- **`codigos_descuento`**: policy `authenticated_select_own_codigo_descuento` — un profesional solo puede leer la fila del código que tiene asignado en su propio perfil (`id IN (SELECT codigo_descuento_id FROM profiles WHERE id = auth.uid())`), no el catálogo completo.
- **`colegios`**: policy `authenticated_select_own_colegio` — mismo patrón, solo el colegio del código que el profesional tiene aplicado.
- Ninguna de estas policies quedó como migración en `supabase/migrations/` — se corrieron directo en el SQL Editor de Supabase durante la sesión que las introdujo. Si se necesita reconstruir el schema desde cero, hay que volver a aplicarlas manualmente (no están en el repo).

## Suscripciones / Mercado Pago — flujo de cobro (agregado/corregido 2026-07)

- **Switch sandbox/producción resuelto** en `src/lib/mercadopago.ts`: `usarProduccion = process.env.MP_USE_PRODUCTION !== 'false'` (default producción si no está seteada — nunca cae en sandbox por accidente). Exporta `mpClient`, `mpAccessToken` y `mpPublicKey` ya resueltos; todo el resto del código (backend y frontend) importa estos valores en vez de leer `MP_ACCESS_TOKEN_PROD`/`TEST` directo. El Payment Brick (`src/components/suscripcion/CheckoutBrick.tsx`) recibe `mpPublicKey` como prop desde un server component (`checkout/page.tsx`, `planes/page.tsx`) — no hay `NEXT_PUBLIC_*` involucrada, así que no hay riesgo de valor congelado en build time (ambas rutas son `ƒ` dinámicas, confirmado en build output).
- **`src/app/api/suscripcion/procesar/route.ts`** — creación de suscripción con **una sola llamada** a `PreApproval.create({ status: 'authorized', card_token_id })`. Antes hacía `Payment.create()` + `PreApproval.create()` reusando el mismo token de tarjeta para las dos llamadas (los tokens de MP son de un solo uso) — la segunda llamada fallaba silenciosamente dentro de un `try/catch` vacío, dejando `mp_preapproval_id: null` en `suscripciones` pese a que el cobro sí se había hecho. Ahora: si `PreApproval.create()` falla o `sub.status !== 'authorized'`, se loggea con `console.error` y se devuelve 422 — nunca se inserta una fila con estado inconsistente.
- **`src/app/api/suscripcion/webhook/route.ts`** — solo maneja `type === 'subscription_preapproval'`; cualquier otro `type` (ej. `payment`) se loggea (`console.log`) antes de descartarse, en vez de un `return` mudo — para que si aparece un patrón de notificaciones no manejadas, quede rastro.
- **`src/app/api/suscripcion/cancelar/route.ts`** — si `preApproval.update()` (cancelación real en MP) falla, ya NO se marca `estado: 'cancelled'` en la base ni se muestra éxito al usuario — devuelve 502 con mensaje claro, loggeando el error completo. Si `mp_preapproval_id` es `null` (fila inconsistente), devuelve 422 explicando que no hay suscripción de MP asociada, en vez de "cancelar" en silencio sin tocar nada del lado real de Mercado Pago.
- **Fuente única para el ID de suscripción de MP: `suscripciones.mp_preapproval_id`** (ya no `profiles.mp_subscription_id`, que se escribía en 2 lugares y nunca se leía en ningún otro — eliminado). **Ojo con la trampa**: `profiles` tiene su propia columna `mp_preapproval_id` (confirmado que existe en el schema real), pero es de una feature totalmente distinta y no relacionada — el cluster `mp_access_token`/`mp_refresh_token`/`mp_token_expiry`/`mp_email`/`mp_nombre`/`mp_public_key`/`mp_user_id`/`mp_preapproval_id` en `profiles` pertenece al OAuth de "cada profesional conecta su propia cuenta de MP" (para cobrar a sus pacientes), no a la suscripción de KLIA. Nada en el código escribe nunca esa columna de `profiles` — si algo la lee esperando el dato de la suscripción de KLIA, va a estar siempre `null` (bug ya cazado y corregido en `cuenta-bloqueada/page.tsx`, que leía mal esa columna).
- **`src/app/cuenta-bloqueada/page.tsx`** — gate de acceso: acepta `estado_cuenta === 'bloqueada'` (trial vencido / pago fallido) **y** `'cancelada'` (antes solo `'bloqueada'`, lo que generaba un loop infinito de redirects entre este archivo y `(dashboard)/layout.tsx` para cuentas canceladas — los dos archivos decidían de forma contradictoria si `'cancelada'` era válida acá). Muestra 3 mensajes distintos según `motivoBloqueo` (`trial_vencido` / `pago_fallido` / `cancelada`) — el de cancelada NO tiene tono de "período de prueba" (ya fue cliente pagando), ofrece reactivar eligiendo un plan.
- Endpoint temporal `/api/ops/diagnostico-precio` (usado para validar cálculo de descuento institucional en producción) ya cumplió su función y fue eliminado.

## Credenciales de Mercado Pago del profesional

- `access_token`, `refresh_token` y `token_expiry` viven en `profesional_mp_credenciales` (RLS sin políticas, solo `service_role`). Se leen, guardan y borran únicamente con `src/lib/mp-credenciales.ts`; si la lectura falla tira error, no devuelve "no conectado". `mp_user_id`, `mp_email`, `mp_nombre` y `mp_public_key` siguen en `profiles`.
- Al conectar (MP y Google), el callback exige el `state` aleatorio de la cookie (`src/lib/oauth-state.ts`) y toma la cuenta de la sesión, nunca de la URL. Google se guarda sobre el propio usuario; una asistente no puede conectar el MP.
- Las columnas viejas `mp_access_token`, `mp_refresh_token` y `mp_token_expiry` de `profiles` no se usan más. Por eso nunca `select('*')` sobre `profiles`: usar `COLUMNAS_PROFILE` (`src/lib/profile-columnas.ts`) y agregar ahí cada columna nueva.

## Primer cobro de una suscripción — sin gracia (agregado 2026-12-30)

- **Regla**: los `dias_gracia_pago` son solo para renovaciones (`mora.ts`). Si una suscripción sin ningún cobro recibe un pago `rejected`/`cancelled`, `src/lib/suscripcion/primer-cobro.ts` cancela la preapproval en MP, marca la suscripción `cancelled` y devuelve la cuenta a donde estaba: período ya pago de la suscripción anterior → `trial` vigente → `bloqueada`. No toca cuentas con otra `authorized`, `bonificado`, `gratis` ni de prueba. Los estados pendientes no son rechazo.
- Se llama desde `registrarPagoSuscripcion()`, así que vale para el webhook y los dos crons. Si MP o la base fallan, no toca nada y devuelve `false` (el webhook responde 500 y MP reintenta; los crons también lo retoman).
- **`suscripciones.suscripcion_inicio` queda en `null` hasta el primer pago aprobado** — es la marca atómica que aplica el plan y manda "¡Pago recibido!" una sola vez (`activarPrimerCobro()`). Nunca cargarla antes. Una `cancelled` con `suscripcion_inicio` y `suscripcion_fin` en null es una que nunca se cobró.
- En `trial`, `bonificado` y `gratis`, `procesar` no cambia el plan (`cambiaAlContratar()`): cambia con el primer pago aprobado. El aviso `authorized` de MP no prueba que se haya cobrado.
- Tests: `npx tsx --test src/lib/suscripcion/primer-cobro.test.ts` corre las rutas reales con base, MP y Brevo simulados.

## Plans and access control

Gate real en runtime: `modulos_config` (tabla, `modulo_id` + `planes[]` + `activo`) leída por `puedeAcceder()`/`getModulosConfig()` en `src/lib/modulos.ts`. Confirmado contra la tabla real (2026-10) — **no** coincide 1:1 con lo que sugiere `plan_funcionalidades` (esa tabla solo la usa el editor de planes en OPS, es descriptivo/comercial, no se lee en ningún runtime check):

- **Esencial**: agenda, pacientes, sedes, historia clínica, Google Calendar sync. También **booking público** (link de reservas online) — no tiene ningún gate de plan en el código, está abierto en todos los planes.
- **Profesional**: + cobros, aviso automático de deuda, facturación a obras sociales, nota de voz, archivos del paciente (Drive), atenciones del día/sala de espera, tipos de turno propios. (Ojo: esto corrige la idea anterior de que archivos/atenciones eran Premium-exclusivos — según `modulos_config` están desde Profesional.)
- **Premium**: + Asistentes/Colaboradoras (`modulo_id='colaboradoras'`) — hoy es la única fila exclusiva de Premium+.
- **Bonificado**: todo lo anterior, plan interno no público (`es_publico=false` en `planes`), otorgado manualmente desde OPS.
- `puedeAcceder(moduloId, plan, modulos)` — deja pasar (`true`) si el `moduloId` no tiene fila en `modulos_config` (pensado para features viejas sin fila propia). `puedeUsarTiposTurno()` y `puedeUsarWhatsApp()` son fail-closed: si la fila falta, está inactiva, o falla la lectura, deniegan.
- Enforcement real por módulo: `NavigationDrawer.tsx` filtra el sidebar con `puedeAcceder()` (tapa el link, no bloquea la URL); `/cobros` y `/atenciones` sí bloquean server-side en su `page.tsx`; `tipos_turno` se valida en cada API route (`/api/tipos-turno*`) y en `booking/[slug]`; WhatsApp se valida en el cron (`puedeUsarWhatsApp` + cupo, ver sección propia más abajo).

## Configurable terminology
- profiles.terminologia: 'sesion' | 'consulta'
- Auto-assigned on registration based on especialidad
- Medical specialties → 'consulta'; therapeutic → 'sesion'
- getTerminologia() hook in src/hooks/useTerminologia.ts

## Módulo de nutrición (antropometría) — agregado 2026-07

Feature visible solo para profesionales con `profiles.especialidad === 'Nutrición'` (string exacto de `src/lib/especialidades.ts` — **nunca** `'Nutricionista'`, ese valor no existe en el sistema y fue la causa de un bug donde toda la feature quedaba invisible).

- **`src/lib/nutricion/calculos.ts`** — funciones puras sin dependencias de React/Supabase:
  - `calcularIMC(peso, altura)` — normaliza altura a metros automáticamente (si `altura > 3` asume que vino en cm).
  - `clasificarIMC(imc)` — devuelve `{ label, status }` con status `'info' | 'success' | 'warning' | 'danger'` (Bajo peso / Normal / Sobrepeso / Obesidad).
  - `calcularGEB(peso, altura, edad, sexo, formula)` — soporta `'mifflin'` (Mifflin-St Jeor) y `'harris'` (Harris-Benedict 1984).

- **`src/components/nutricion/StickyWidgetAntropometria.tsx`** — widget client-side con 3 cards: IMC (badge de color según clasificación), GEB (toggle Mifflin/Harris-Benedict), y variación de peso vs. el último `registros_antropometricos` guardado (excluye el registro en edición vía `registroEnEdicionId`).

- **SlideOver "Nueva nota clínica" (`src/components/pacientes/NuevaNotaForm.tsx`)** — si `esNutricionista`, muestra una sección de antropometría (peso, altura, cintura, cadera, %grasa, %músculo + sección colapsable de pliegues cutáneos/perímetros) antes de la nota de sesión. Al guardar, si hay algún dato cargado, inserta también en `registros_antropometricos`.
  - Layout: el SlideOver usa `width="lg"` (672px, seteado en `AppShell.tsx`) porque con el ancho default (`md`, 512px) el widget sticky lateral dejaba los inputs con ~200px para 3 columnas — quedaban inusables.
  - El grid de inputs usa `gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))'` (no columnas fijas) para adaptarse al espacio disponible.
  - El layout de dos columnas (inputs + widget sticky) solo se activa en `lg:` (1024px+); por debajo se usa una barra colapsable mobile (`StickyWidgetAntropometriaBarraMobile`) a todo el ancho. Con breakpoint `md:` (768px) el widget lateral apretaba los inputs en pantallas medianas/tablet.
  - Inputs numéricos (`AntropoInput`) ocultan el spinner nativo del navegador vía `<style jsx>` con `::-webkit-outer/inner-spin-button` y `-moz-appearance: textfield` — sin esto las flechas nativas hacían el campo muy angosto para escribir.

- **Tab "Antropometría" en ficha de paciente** (`src/components/pacientes/PacienteTabs.tsx`, `PacienteDetalle.tsx`) — visible con la misma condición `especialidad === 'Nutrición'`. Se llamó "Composición Corporal y Nutrición" originalmente, renombrada a "Antropometría" (más corto, término técnico correcto, los profesionales de la app son quienes la ven — no los pacientes). Renderiza `src/components/nutricion/TabComposicionCorporal.tsx` (gráfico Recharts de evolución de %grasa/%músculo + tabla histórica paginada) y `RegistroAntropometricoEditSlide.tsx` (edición de un registro puntual al clickear una fila).
  - Los widgets de "Menú Semanal" y "Distribución de Macronutrientes" ya NO son placeholders — tienen datos reales y abren SlideOvers propios: `SlideOverMenuSemanal.tsx` (grid 7 días x 4 comidas, guardado por celda al blur, botón "Duplicar semana anterior", acordeón mobile bajo 720px) y `SlideOverMacros.tsx` (input de kcal objetivo, 3 sliders custom acoplados que redistribuyen proporcionalmente vía `redistribuirMacros()` en `src/lib/nutricion/calculos.ts`, barra de macros con gramaje). Ambos con guardado automático (upsert), sin botón "Guardar" explícito.
  - `SlideOver.tsx` (componente reutilizable) tiene una variante `xl` (760px) agregada para el de menú semanal — las variantes previas (`sm`/`md`/`lg`, hasta 672px) no alcanzaban para el grid de 7 columnas.

- **Tabla `registros_antropometricos`** — columnas: `id, terapeuta_id, paciente_id, turno_id (nullable), fecha, peso, altura, cintura, cadera, pliegue_tricipital, pliegue_subescapular, pliegue_suprailiaco, perimetro_brazo, perimetro_pierna, porcentaje_grasa, porcentaje_musculo, notas, created_at, updated_at`.

- **Tabla `menu_semanal`** — columnas: `id, terapeuta_id, paciente_id, semana_inicio (date, lunes de la semana), dia (text: 'Lunes'..'Domingo'), comida (text: 'Desayuno'/'Almuerzo'/'Merienda'/'Cena'), descripcion, created_at, updated_at`. Constraint único: `(paciente_id, semana_inicio, dia, comida)`.

- **Tabla `distribucion_macros`** — columnas: `paciente_id (PK), terapeuta_id, porcentaje_carbohidratos (default 45), porcentaje_proteinas (default 30), porcentaje_grasas (default 25), kcal_objetivo (nullable), updated_at`. Un solo registro por paciente (no histórico).

- **Solapa "Documentos" eliminada** de la ficha de paciente (era un placeholder "Próximamente" sin componente propio, nunca se implementó — duplicaba a "Archivos", que sí funciona con Google Drive).

## Imágenes de alimentos (Gemini) — agregado 2026-11

- **Generación**: una sola vez por alimento, modelo `gemini-nano-banana-2.1` (`@google/genai`, `GEMINI_API_KEY`), redimensionada con `sharp` a 200×200 WebP calidad 75, subida a Vercel Blob **público** (store `klia-alimentos`) con el token propio `FOOD_IMAGES_READ_WRITE_TOKEN` pasado explícito en `put()` — **nunca** `BLOB_READ_WRITE_TOKEN` (es del store privado del portal del paciente). Supabase solo guarda la URL resultante.
- **`vademecum_alimentos`**: columnas `image_url`, `image_status` (`pending`/`generating`/`ready`/`failed`), `image_updated_at`. RLS solo permite `SELECT`; toda escritura va por `service_role`. En `Klin` (producción), `authenticated` todavía tiene grants extra de INSERT/UPDATE/DELETE heredados — bloqueados en la práctica por RLS, `REVOKE` explícito queda pendiente.
- **Generación on-demand**: disparada con `waitUntil` (`@vercel/functions`) en `POST /api/plan-comidas/[id]/items` y `PUT /api/plan-comida-items/[id]` al asignar un alimento sin imagen — nunca rompe la respuesta al profesional (si falla, el alimento queda en `image_status='failed'`). También vía `POST /api/foods/[id]/image` (autenticado, `maxDuration 60`, devuelve `{status, image_url}`). Reclamo atómico: `UPDATE` solo si `image_url IS NULL` y (`image_status='pending'` o `'generating'` hace más de 10 min) — idempotente y relanzable sin duplicar trabajo.
- **Prompt**: `src/lib/food-images.ts` arma el prompt y el mapa de `nombre_visual`. Productos de Open Food Facts (fuente `off`, de marca) se generan genéricos — se corta el nombre en el primer `—` para no mostrar la marca.
- **UI**: `FoodThumb` (`src/components/nutricion/FoodThumb.tsx` + `food-thumb.css`) es el componente de miniatura; `FoodSearchDropdown` (variante A, con miniatura 40px) vive en `PlanComidaBlock.tsx` y lo comparten `ItemRow` y `DraftAlimentoRow`. La fila del editor se reorganiza con un container query (`@container (max-width:564px)`) cuando la card no tiene ancho para buscador + cantidad + macros en una sola línea. Tamaños de miniatura: ficha 48px (44 en mobile ≤720), editor 36px, buscador 40px, link público 56/64px, portal "Mi plan" 56px. Estas imágenes **no** aparecen en el registro de comidas del paciente (`RegistroSheet.tsx`, que sigue con las fotos propias del paciente).
- **Estado en producción (2026-11-13)**: 21 alimentos con imagen `ready` (los de los planes de Mili), 7.324 en `pending`. Los 459 alimentos `fuente='argenfood'` pendientes se están generando con un loop manual vía Claude en Chrome, llamando `POST /api/foods/[id]/image` por cada id (`SELECT id FROM vademecum_alimentos WHERE fuente='argenfood' AND image_status='pending' AND image_url IS NULL`). Costo aproximado: USD 0,034 por imagen.
- **Limitación conocida**: el buscador/input de alimento queda en ~120px de ancho útil a 360px de viewport (ligeramente por debajo del piso de 140px buscado) — ticket Zoho `KL1-T69`.

### Planes Simples (texto libre)

- Los ítems de planes modo simple son texto libre (`plan_comida_items.tipo='texto_libre'`, `contenido_texto`, sin `alimento_id`). No se modifican datos: la imagen se resuelve **al leer** con `resolverImagenTextoLibre` (`src/lib/texto-libre-imagen.ts`) desde `plan-datos-completos.ts` (PDF, link público, portal) y `GET /api/planes-alimentarios/[id]` (campo `imagen_resuelta_url`; ficha y editor).
- **Orden de resolución**: 1) alias (tablas `alimento_imagenes_alias` → `alimento_imagenes_genericas` con `image_status='ready'`): exacto; si no, prefijo con límite de palabra, gana el patrón más largo; ambigüedad = null. 2) cruce con vademécum que ya tenga imagen: exacto, o aproximado solo ARGENFOOD (primer segmento antes de la coma + tokens restantes; preferencia crudo/fresco; ambigüedad = sin imagen); OFF solo exacto. Si las tablas no existen, el resolver loguea una vez y sigue.
- **Normalización**: minúsculas, sin tildes, se quita el prefijo de cantidad ("1 unidad de", "100 gramos de") y el sufijo "(Uni.: ...)".
- **Tablas**: `alimento_imagenes_genericas` (`clave` unique, `nombre_visual`, `image_url`, `image_status` `pending`/`generating`/`ready`/`failed`, `image_updated_at`) y `alimento_imagenes_alias` (`patron` minúsculas sin tildes, `tipo` `exacto`/`prefijo`, `clave` FK, `unique(tipo, patron)`). RLS solo `SELECT` para `authenticated`; escritura con `service_role`. Hay 26 claves y 28 alias iniciales (carne vacuna, pollo, naranja, lechuga, rucula, souffle, omelette, etc.). Regla de producto: todo "Carne vacuna: ..." usa la misma imagen de carne.
- **Generación**: `POST /api/alimentos-genericos/[id]/image` (mismo auth, `maxDuration 60` y reclamo atómico que `/api/foods/[id]/image`; path Blob `generic/<clave>.webp`). Sin disparo automático; se lanza manualmente (loop Claude Chrome). El prompt usa `nombre_visual`: si una imagen sale mal, corregir `nombre_visual` en la base, poner `image_status='pending'` e `image_url=null` y relanzar el POST (aprendizaje: la primera tanda salió con hamburguesa de carne, pollo crudo, etc.).
- **Cómo agregar un grupo sin deploy**: INSERT en genéricas + alias en staging y Klin (SQL por conector, con GRANT/RLS ya definidos), luego el POST. Costo ~USD 0,034 por imagen.
- **Reporte de cobertura**: `scripts/reporte-imagenes-texto-libre.ts` (solo lectura). Cobertura estimada con los 26 grupos: ~65% de los ítems de planes Simples. Textos sin imagen a propósito: "Desayuno", "Infusión" y textos largos con varias opciones.
- Ticket Zoho `KL1-T69` (actualizado 2026-12-02).

## CRITICAL — Next.js Client Router Cache: `force-dynamic` NO alcanza para mutación + navegación (agregado 2026-07)

Bug de fondo cazado dos veces (tabs de paciente vía `?tab=`, y alta de paciente redirigiendo a `/pacientes`): `export const dynamic = 'force-dynamic'` en una page.tsx solo desactiva el **Data Cache del servidor** — Next.js 14 sigue sirviendo desde el **Client-side Router Cache** del navegador (`staleTimes.dynamic`, default 30s) al navegar con `<Link>` o `router.push()`, aunque la página de destino sea `force-dynamic`. Síntoma: la URL cambia pero el contenido y los estados visuales (ej. clase de tab activo) no se actualizan, como si el click no hubiera hecho nada.

**Patrón correcto:**
- Navegación por `<Link href="?param=X">` repetida sobre la misma ruta (ej. tabs): agregar `onClick={() => router.refresh()}` al Link, preservando el `href` normal — no reemplazar por botón.
- Mutación (POST/insert) seguida de `router.push(destino)`: el orden importa. `router.refresh()` invalida el cache de la ruta **actual**, no la de destino — hay que hacer `router.push(destino)` primero y `router.refresh()` inmediatamente después, nunca al revés.
- No usar `staleTimes: { dynamic: 0 }` en `next.config.js` como fix global salvo que se evalúe explícitamente el impacto en toda la app (más fetches a Supabase en cada navegación) — se prefirió el fix quirúrgico por componente.
- Antes de asumir que un "no se ve reflejado tras guardar" es este bug: confirmar contra el síntoma real. Si el registro nunca aparece ni esperando ni con hard refresh/incógnito, probablemente NO es cache — puede ser un problema real de query (paginación, orden, filtro, RLS). Ya pasó una vez: se asumió cache sin verificar y la causa real era paginación alfabética + un buscador que solo filtraba el array de la página cargada en vez de consultar Supabase (ver fix en `ListaPacientes.tsx` — búsqueda con debounce 300ms + `ilike` contra la base).

## Catálogo CIE-10 completo (campo Código Diagnóstico) — agregado 2026-07

Campo `codigo_diagnostico` (Alta de Paciente y Ficha del paciente) usa un `<datalist>` alimentado por el catálogo CIE-10 completo (8.899 códigos, nivel 4 dígitos/asignable, formato `F41.0`, fuente `github.com/verasativa/CIE-10`), **no** por `CIE10_FRECUENTES` (lista curada de ~50 entradas usada aparte).

- **`public/data/cie10.json`** — asset estático (~825KB), servido directo por Vercel, nunca importado en un componente ni bundleado en el JS de la app.
- **`src/lib/hooks/useCie10.ts`** — hook `useCie10()` con carga perezosa: el fetch a `/data/cie10.json` se dispara recién en el primer `onFocus` del input (no en el mount del componente), y se cachea a nivel de módulo (`let cie10Cache`/`cie10Promise`, no `useState`) para que una segunda pantalla en la misma sesión (ej. pasar de Alta a Ficha) no vuelva a pedir el archivo. Si el fetch falla, el `.catch()` resetea `cie10Promise = null` para permitir reintento en el próximo `onFocus` — el campo sigue funcionando como texto libre sin romper la UI ni dejar un unhandled rejection.
- Wiring en `NuevoPacienteForm.tsx` (`datalist id="npf-cie10"`) y `PacienteDetalle.tsx` (`id="pd-cie10"`), mismo patrón que `nacionalidad`/`plan_obra_social` (`list=` + `autoComplete="off"`). El `<option value={codigo}>` inserta solo el código en el input (no código + descripción), preservando el formato que ya tenía el campo antes (usado tal cual en Ficha y en los PDFs de planillas).
- **`NuevoInformeSlide.tsx`** (Informes IA) es una feature aparte, no tocada — sigue con `CIE10_FRECUENTES` inline y su propia UI de búsqueda custom, no consume el catálogo completo.

## Visor lightbox de imágenes en Archivos del Paciente (agregado 2026-07)

`ArchivosTab.tsx` — el click en el nombre de un archivo con `mime_type` que empieza con `image/` abre `ImagenLightbox.tsx` (overlay fullscreen, zoom por click fit-to-screen/100%, cierre con Escape/click-fuera/X) en vez de abrir Google Drive en pestaña nueva. PDF/Word/Excel mantienen el flujo de siempre.

- **`GET /api/archivos/[id]/contenido`** — proxy de streaming desde Drive (`drive.files.get({ alt: 'media' }, { responseType: 'stream' })`), verifica que el archivo pertenezca a un paciente del `terapeuta_id` autenticado, devuelve 400 si `mime_type` no es de imagen. Nunca expone `google_drive_url` directo para este flujo — todo pasa por este endpoint autenticado.

## Módulo de Oftalmología: Refracción y PIO corregida (agregado 2026-07)

Dos features nuevas, ambas condicionadas a `especialidad === 'Oftalmología'` (mismo patrón que Nutrición/`'Nutrición'`).

### Refracción (`RxGrid.tsx`)
- Tab "Refracción" en ficha de paciente (`PacienteTabs.tsx`/`PacienteDetalle.tsx`, variant `standalone`) + sección embebida colapsable en el SlideOver de nota clínica (`NuevaNotaForm.tsx`, variant `embebida`).
- **Edición inline por celda** (pixel-perfect según diseño real, no una interpretación): click en una celda de OD/OI activa un `<input>` ahí mismo, blur/Enter confirma, Escape cancela. Historial como dropdown (`.rx-hist-menu`) con chip Completa/Incompleta vía `recetaCompleta()`. Celdas vacías muestran `—` en `var(--muted-3)`. 5 columnas: SPH/CYL/AXIS/ADD/AV.
- **Solo la receta más reciente es editable** (`recetas[0]`); las anteriores son de solo lectura con aviso "Registro histórico — no editable".
- **Persistencia — regla insert-only con corrección posterior**: cada edición de campo hace `PATCH /api/refraccion/actualizar` (UPDATE in-place, filtrado por `id` + `terapeuta_id`) si la receta top ya tiene `id`, o `POST /api/refraccion/crear` (INSERT) si es un draft recién creado con el botón "Nueva receta" (`id: null`, aún no persistido). **Ojo con la trampa ya cazada una vez**: la primera implementación hacía INSERT en cada blur de celda, generando una fila nueva por campo editado en vez de ir completando la misma receta — el fix separó ambos casos explícitamente en `commitField()` de `RxGrid.tsx`.
- `src/lib/oftalmologia/refraccion.ts` — `recetaCompleta()`, `formatearDioptrias()` (antepone `+` si es positivo).
- Tabla `registros_refraccion`: `id, paciente_id, terapeuta_id, turno_id (nullable), sph_od, cyl_od, axis_od, add_od, av_od, sph_oi, cyl_oi, axis_oi, add_oi, av_oi, created_at`.

### PIO corregida (`StickyWidgetPIO.tsx`)
- Sección en `NuevaNotaForm.tsx` (mismo patrón que Antropometría: `AntropoGrid`/`AntropoInput` reusados, widget sticky en desktop, barra colapsable mobile `StickyWidgetPIOBarraMobile`), 4 inputs: PIO OD/OI (mmHg), Paquimetría OD/OI (µm).
- `src/lib/oftalmologia/calculos.ts` — `calcularPIOCorregida(pioMedida, paquimetria)` (fórmula de Ehlers: `pioMedida - ((paquimetria - 545) / 25) * 2.5`), `clasificarPIO(pio)` reusa el type `IMCStatus` de `src/lib/nutricion/calculos.ts` (`< 10` Baja/info, `10-21` Normal/success, `> 21` Elevada/warning).
- Al guardar la nota, si hay al menos un valor de PIO cargado, insert en `registros_pio` (mismo patrón que `registros_antropometricos`: si falla, la nota se guarda igual y se avisa el error puntual del PIO).
- Tabla `registros_pio`: `id, paciente_id, terapeuta_id, turno_id (nullable), fecha, pio_medida_od, paquimetria_od, pio_medida_oi, paquimetria_oi, created_at`.

## Flujo de sala de espera — `turnos.estado_atencion` (agregado 2026-07)

- **Bug de fondo cazado y corregido**: `AtencionesClient.tsx` leía `turno.estado` (pendiente/confirmado/realizado/no_asistio/cancelado) para el badge "En Consultorio", que en realidad vive en la columna separada `turno.estado_atencion` (`en_preparacion`/`en_espera`/`en_consultorio`/`atendido`/`ausente`). El badge ahora usa `estado_atencion` cuando no es `null`, y recién cae a `estado` cuando el turno todavía no arrancó su día operativo.
- **`PATCH /api/turnos/estado-atencion`** — mismo patrón de auth/verificación que `/api/turnos/estado` (ya existente, actualiza la columna `estado`), pero sobre `estado_atencion`.
- Botones de acción por fila en Atenciones: "En espera" → "A consultorio" → "Atendido", visibles condicionalmente según el estado actual. `en_preparacion` no tiene botón dedicado todavía (queda disponible en el backend, sin trigger definido en la UI — probablemente un flag específico de Oftalmología a resolver más adelante).
- `AtencionesClient.tsx` mantiene `turnos` en state local (`useState` inicializado desde el prop) para reflejar cambios de `estado_atencion` sin recargar la página. Stats y filtros "Pendientes"/"Atendidos" corregidos para leer `estado_atencion` en vez de `estado` donde corresponde.

## Meta Pixel — CompleteRegistration en flujo de registro (agregado 2026-07)

- **Pixel base** (ID `1330774269119331`) cargado en `src/app/layout.tsx` vía `next/script` con `strategy="beforeInteractive"` (no `afterInteractive` — hidrataba después de que `/bienvenida` pudiera intentar leer `window.fbq`, generando una condición de carrera de ~1s donde el evento nunca disparaba). Meta tag `facebook-domain-verification` con placeholder `PENDIENTE_REEMPLAZAR` — pendiente de reemplazar con el código real de Meta Business Manager → Configuración del negocio → Dominios.
- **El registro real ocurre en `klia-landing`** (otro repo, fuera del scope de esta sesión de `klia`), que llama a `POST /api/auth/registro` de esta app. Hay un `src/components/auth/RegisterForm.tsx` en este repo pero está **huérfano** (no lo importa nada) — no confundir con el form real.
- **Evento disparado en `src/app/bienvenida/BienvenidaClient.tsx`** (la pantalla "¡Tu cuenta está confirmada!", único punto de entrada real: `router.replace('/bienvenida')` desde `src/app/auth/confirm/page.tsx` tras confirmar el mail) — es la señal de conversión más confiable disponible en este repo, aunque más tardía en el funnel que el submit del formulario en la landing.
- **Guard server-side anti-duplicado**: RPC `marcar_meta_conversion_enviada()` (columna `profiles.meta_conversion_enviada`, migración `017_meta_conversion_dedup.sql`) hace un `UPDATE ... WHERE meta_conversion_enviada = false RETURNING true` atómico — race-safe, y solo devuelve `true` la primera vez. `SECURITY DEFINER` pero usa `auth.uid()` internamente (nunca recibe un id como parámetro), `GRANT EXECUTE` solo a `authenticated`.
- **Orden de la lógica en `BienvenidaClient.tsx`**: 1) `esperarFbq()` (polling cada 50ms, timeout 2s) antes de llamar a la RPC — si `fbq` nunca aparece, no se consume el guard (`meta_conversion_enviada` queda en `false`, permite reintentar en una futura visita); 2) recién si `fbq` está listo, llama a la RPC; 3) si la RPC confirma `esNuevo`, dispara `fbq('track', 'CompleteRegistration', ...)`.

- **Navegación**: el píxel (`TrackingScripts.tsx`) usa `beforeInteractive`, que solo corre al cargar la página. A `/bienvenida` se entra y se sale con carga completa (nunca `router.push`/`<Link>`): al entrar para que exista `fbq`, al salir para que no siga vivo en rutas autenticadas.
- El píxel carga solo en `klia.com.ar` y sus subdominios (incluye `staging.klia.com.ar`). La columna en producción es `profiles.meta_cr_enviado`.

## Webhook de notificación Pushover en nuevo registro (agregado 2026-07)

`POST /api/webhooks/nuevo-registro` — recibe el Database Webhook de Supabase configurado en `profiles` INSERT (formato estándar `{ type, table, schema, record, old_record }`), valida header `x-webhook-secret` contra `SUPABASE_WEBHOOK_SECRET` (401 sin llamar a Pushover si no matchea), arma un mensaje con `nombre + apellido / email / especialidad` (omite campos vacíos) y hace POST a la API de Pushover. La llamada a Pushover está en `try/catch` — si falla, solo loguea y de todos modos responde `200 { ok: true }`, para que Supabase no reintente el webhook por un problema nuestro de notificación. No lee ni escribe ninguna otra tabla.

**Importante — el trigger dispara en el registro, no en la confirmación de email.** `handle_new_user` inserta en `profiles` en el momento de `auth.users` INSERT (envío del formulario), no cuando se confirma el mail — `email_confirmed_at` vive en `auth.users`, no en `profiles`, así que un webhook sobre esta tabla no puede filtrar por mail confirmado. Decisión consciente por ahora: se prefiere el aviso inmediato aunque incluya registros que después nunca confirman el mail. Si se vuelve ruidoso, el punto de conversión real está en `src/app/auth/confirm/page.tsx`.

## Módulo de recordatorios por WhatsApp (agregado 2026-10)

Meta Cloud API (`src/lib/whatsapp.ts`: `whatsappDb()`, `normalizarTelefonoAR()`, `resolverPhoneNumberId()`, `enviarTemplateRecordatorio()`, `enviarTexto()`). Dos canales (email y WhatsApp) corren en el **mismo cron**, `GET /api/cron/recordatorios` — cada uno con su propio flag de reclamo atómico (`turnos.recordatorio_enviado` para mail, `turnos.recordatorio_whatsapp_enviado` para WhatsApp) e independiente del otro: el fallo de un canal nunca bloquea al otro. El cron procesa los turnos **en serie** (no en paralelo), corre una sola vez al día a las **09:00 ART / 12:00 UTC** (`vercel.json`), y en esa corrida toma de una sola vez todos los turnos del día calendario siguiente completo — por eso la anticipación real varía entre ~18 y ~42hs según la hora del turno dentro de ese día (no es "24hs antes" exacto, ver conversación de esta fecha para el detalle).

**Habilitación — `puedeUsarWhatsApp()` en `src/lib/modulos.ts`, fail-closed:**
1. `profiles.estado_cuenta` tiene que estar en `('trial', 'activa')` — bloqueada/cancelada nunca envían, sea cual sea el plan.
2. Habilitado si: el plan está en `modulos_config.planes` para `modulo_id='whatsapp'` activo, **O** existe una fila propia en `whatsapp_cuentas_habilitadas` — la tabla pasó de ser un requisito obligatorio a una excepción manual (pilotos puntuales sin esperar el plan).

**Cupo mensual — `src/lib/whatsapp-cupos.ts`:**
- `CUPOS_RECORDATORIOS_MES`: esencial 30, profesional 100, premium/bonificado 150 — plan desconocido = 0.
- `CUPO_TRIAL = 30` para cuentas `estado_cuenta='trial'` — contado desde `profiles.trial_inicio` (todo el trial), no desde el mes calendario, porque un trial no coincide con ningún mes.
- Cuenta solo `tipo='recordatorio'` con `estado <> 'fallido'` en `whatsapp_mensajes` — las respuestas automáticas (otro `tipo`) nunca cuentan ni se limitan.
- `hayCupoWhatsapp()` usa un `Map<profesional_id, usados>` cacheado por corrida del cron para no recontar en Supabase por cada turno; como el cron es serie, alcanza con incrementar el cache tras cada envío exitoso (no hace falta reservar/liberar).
- El chequeo de cupo corre dentro de `procesarWhatsapp()`, después de `puedeUsarWhatsApp` y antes del reclamo atómico — si no hay cupo, `no_aplica` con `motivo: 'cupo_excedido'`, nunca crea fila en `whatsapp_mensajes` ni toca el flag. El JSON de respuesta del cron suma esto en `whatsapp.cupo_excedido`.

**Webhook entrante — `src/app/api/whatsapp/webhook/route.ts`:**
- Botones de confirmar/cancelar turno (reusa `aplicarAccionTurno` de `src/lib/turnos-accion.ts`, el mismo que usan los links de email).
- Respuesta automática a texto libre entrante (una por teléfono cada 24hs), con **tope mensual global** (`WHATSAPP_TOPE_RESPUESTAS_MES`, default 900, env var) para controlar costo — si se excede, no responde y no registra fila.
- **Baja** por "BAJA"/"STOP" (texto normalizado exacto — trim, minúsculas, sin tildes/puntuación — nunca `includes()` ni regex abiertas, para no dar de baja por accidente a quien solo menciona la palabra): pone `pacientes.whatsapp_opt_in = false` para todos los pacientes que recibieron un `recordatorio` desde ese teléfono, registra `whatsapp_mensajes` tipo `baja_recibida`, responde siempre (sin importar el límite de 24hs) — **nunca guarda el contenido del mensaje** (Ley 25.326).
- Dedupe de reintentos de Meta vía `wa_message_id` UNIQUE (insert primero, catch del error `23505`).

## Reserva pública con pago — paciente y turno recién al aprobarse el pago (agregado 2026-10)

**Antes**: en `booking/crear`, el paciente y el turno (`estado: 'pendiente'`) se creaban ANTES de cualquier pago — si el particular abandonaba sin pagar, quedaban huérfanos en la base para siempre (nada los liberaba).

**Ahora**, solo para particular + pago exigido + medio de pago disponible (MP o transferencia): `booking/crear` NO crea nada — guarda los datos del paciente y de la reserva en `reservas_pendientes_pago` (hash generado ahí, `expira_at = +30min`) y devuelve el hash al frontend. La rama de obra social y la de "pago no exigido" siguen creando todo de una, sin cambios.

- **`src/lib/booking/crear-reserva-desde-pago.ts`** — `crearReservaDesdePago(hash, medioPago, pago)`: reclamo atómico `pendiente → procesada` (idempotente — si el webhook de MP y `booking/confirmar` corren en simultáneo para el mismo pago, solo uno crea el turno real, el otro ve que ya no está pendiente y devuelve el turno ya creado). Pasos: crea/reusa paciente (mismo dedupe por email que `booking/crear`) → re-chequea disponibilidad del horario (`isSlotAvailable()`, extraído a `src/lib/booking/slot-disponible.ts` y compartido con `booking/crear`) → si ya no está libre, crea el turno igual con `es_sobreturno=true` y avisa al profesional por mail (`emailSobreturnoReservaPublica`) → crea el turno `confirmado`+pagado → crea `sesiones_pago` ya pagada con el `turno_id` real → llama a `finalizarReservaConfirmada` (Calendar + email) → guarda `turno_id` en la reserva. **Nunca valida `expira_at`** — un pago aprobado es real aunque llegue tarde.
- `mp-preferencia` ya no crea `sesiones_pago` (eso ahora lo hace `crearReservaDesdePago`, recién cuando el pago se aprueba) — solo lee la reserva por hash y crea la preferencia de MP con `metadata: { hash, booking: true }`.
- Transferencia: el turno `pendiente` (sin pagar, espera confirmación manual del profesional) se crea recién al elegir ese medio, no antes — mismo comportamiento de siempre, solo que el punto de creación se movió.
- Limpieza: `/api/pagos/vencer` borra `reservas_pendientes_pago` con `estado='pendiente'` y `expira_at` de más de 2 días (margen generoso respecto a los 30 min de `expira_at`, justamente porque un pago tardío sigue siendo válido).
- Frontend (`StepPago.tsx`) manda `hash` en vez de `turno_id` a `mp-preferencia`/`confirmar-transferencia` — el turno no existe todavía cuando se llama a esos endpoints.

## Fix — cuentas bonificadas/activas no vuelven a trial en cada login (agregado 2026-10)

`src/app/auth/callback/route.ts` trataba `profiles.trial_fin` nulo como señal de "usuario nuevo" y pisaba `plan: 'premium', estado_cuenta: 'trial'` en cada login — un bug real para cuentas otorgadas manualmente desde OPS como `bonificado` o ya `activa` (pagando) que nunca pasaron por el trial, así que tienen `trial_fin` nulo legítimamente. Fix: el callback ahora también lee `plan` y `estado_cuenta` del profile, y la rama de "usuario nuevo" solo corre si `estado_cuenta` NO es `'bonificado'` ni `'activa'` (vía `profile.plan === 'bonificado' || profile.estado_cuenta === 'activa'`). Si es bonificada/activa con `trial_fin` nulo, cae directo al reset de `email_inactividad_enviado_at` y sigue a `/dashboard`, sin tocar plan ni estado.

## Obras sociales — la tabla es la única fuente de verdad (agregado 2026-10)

Antes, los tres selectores de obra social (Ajustes → `ObraSocialesConfig.tsx`, Alta de Paciente, Ficha del paciente) combinaban una lista estática (`OBRAS_SOCIALES` de `src/lib/data/salud-ar.ts`) con las obras sociales propias ya configuradas por el profesional — una OS nueva validada desde OPS nunca aparecía ahí.

- **`src/lib/obras-sociales.ts`** — `combinarObrasSociales(...listas)`: junta `obras_sociales` (`validada=true`) con las propias del profesional (`profesional_obras_sociales`/`list` según el selector), sin duplicados (comparación sin mayúsculas/tildes, conserva el primer casing visto) y ordenada alfabéticamente. `OBRAS_SOCIALES`/`salud-ar.ts` ya no se usan como fuente de estos tres selectores (siguen existiendo para otras cosas, ej. `PAISES`).
- **OPS (`src/components/ops/ObrasSocialesTable.tsx`)** — la tabla de obras sociales activas ahora tiene acción **Eliminar** (SlideOver de confirmación, nunca `window.confirm`), que borra solo la fila de `obras_sociales` — nunca toca `pacientes` ni `profesional_obras_sociales`, porque esas tablas guardan el nombre de la OS como texto propio, no una referencia a esta fila.

## Módulo de Webinars (agregado 2026-11)

Backend de webinars gratuitos publicados en la landing: inscripción pública, ABM en OPS, cron de recordatorios y mails. Tablas `webinars`/`inscripciones_webinar` y bucket `webinar-heroes` — migración `supabase/migrations/021_webinars.sql`.

- **`src/lib/webinars/`** — módulo compartido: `preguntas.ts` (única fuente de verdad de las 4 preguntas fijas de inscripción, iguales para todos los webinars), `validar.ts` (mismas reglas que el cliente de la landing — teléfono `cc + dígitos` de una lista cerrada de códigos de país, email regex, especialidad contra `ESPECIALIDADES`), `estado.ts` (`estadoWebinar()` → `open`/`closed`/`ended` según el reloj, independiente de la columna `estado`), `calendario.ts` (`urlGoogleCalendar()`).
- **`POST /api/webinars/[slug]/inscribir`** — único endpoint público. CORS restringido a `WEBINAR_ALLOWED_ORIGINS` (env var, lista separada por comas, default `https://www.klia.com.ar`; el origin se refleja solo si está en la lista). Honeypot (`hp`) finge éxito sin insertar ni enviar nada. Rate limit best-effort en memoria por IP (10 req/10 min). Usa `service_role` siempre — `webinars`/`inscripciones_webinar` no tienen GRANT a `anon`/`authenticated` salvo un set acotado de columnas públicas de `webinars` (sin `url_videoconferencia`). Idempotente por `(webinar_id, lower(email))`: una segunda inscripción con el mismo mail no duplica fila, reenvía el mail de confirmación y responde `already:true`.
  - **Regla dura: `url_videoconferencia` nunca sale por ninguna lectura pública.** El único lugar que la entrega es la respuesta de este endpoint (campo `meet_url`, solo a quien se inscribe) y los mails que recibe esa misma persona — nunca en un listado público de webinars ni en ninguna otra respuesta.
- **`GET /api/cron/webinars`** (`vercel.json`, `*/15 * * * *`, auth `verificarCron`/`CRON_SECRET`) — recordatorio 24h antes, recordatorio 30min antes, y mail post-evento (CTA a probar KLIA) con reclamo atómico sobre las columnas `*_enviado_at` de `inscripciones_webinar` (mismo patrón que `turnos.recordatorio_enviado`), serie, máx. 200 envíos por corrida, revierte el flag si el envío falla.
- **OPS** — `/ops/webinars` (entrada en el sidebar debajo de Testimonios), ABM con los mismos componentes/estilos que Testimonios (`SlideOver`, no modal). Imagen hero sube directo desde el browser al bucket `webinar-heroes` (policy de Storage solo para `admin_users` activos vía `auth.email()`). Los `datetime-local` del form se interpretan como hora Argentina (UTC-3 fijo) y se convierten a UTC antes de guardar. `DELETE` rechaza con 409 si el webinar tiene inscriptos (sugiere pasarlo a `cancelado`). Ver inscriptos + exportar CSV (UTF-8 con BOM) con las 4 respuestas desglosadas.

## Panel de Vendedores — comisiones por código de descuento (agregado 2026-11-10)

En producción desde 2026-11-10 (merge staging→main `acb65c0`). Vendedora actual: Karoline Biezus, código `KARO10` (10% al cliente, 20% de comisión sobre `pagos_suscripcion.monto_neto`, 12 meses desde el primer pago aprobado). Spec completa en el proyecto de Claude: `claude/panel-vendedores-spec.md`.

- **Rutas**: `/vendedor/login`, `/vendedor` (resumen), `/vendedor/clientes`, `/vendedor/comisiones` (CSS propio en `src/app/vendedor/vendedor.css`). OPS: `/ops/vendedores` (alta, editar, suspender/reactivar, liquidar, menú de 3 puntos). Se decidió dejar `/vendedor` en singular.
- **Auth**: cuenta de Supabase Auth con `app_metadata.tipo_cuenta = 'vendedor'` (middleware, Capa 1) + fila en tabla `vendedores`. **Nunca en `admin_users`** (las policies/RPC `admin_*` solo miran email+activo y le darían acceso a todos los profiles). `requireVendedor()`/`getPerfil()` en `src/lib/vendedor/auth.ts`. Vendedor entrando a `/dashboard` rebota a `/vendedor`; `/nueva-contrasena` lo redirige a su panel. Error de login genérico (una cuenta suspendida con `ban_duration` se ve como clave incorrecta). Suspender/reactivar: `PATCH /api/ops/vendedores/[id]` (`ban_duration` `876000h`/`none`, revierte si falla). Recupero: `POST /api/vendedor/recuperar`.
- **Datos**: tablas `vendedores`, `comisiones`, `liquidaciones_vendedor` (RLS on, sin acceso directo para `authenticated`, solo `service_role`). Todo acceso del vendedor y de OPS va por RPC SECURITY DEFINER: `vendedor_get_resumen/clientes/comisiones`, `ops_get_vendedores`, `ops_liquidar_vendedor(uuid,text)` (exige `admin_users.rol='total'`). Trigger `trg_pagos_suscripcion_comision` → `fn_generar_comision()` sobre `pagos_suscripcion`: idempotente por `mp_payment_id`, ignora `es_cuenta_prueba` y autoreferido, estados `devengada → confirmada` (tras `dias_colchon`=30) `→ liquidada | revertida`. Parámetros (pct, meses, colchón) viven en `vendedores`, no hardcodeados. "Pagando" = `suscripciones.estado='authorized'` + pago aprobado.
- **Atribución**: el profesional carga el código a mano en el onboarding o luego en Ajustes > Suscripción (RPC `aplicar_codigo_descuento`). No hay `?ref=` ni link de registro con código (decisión: manual). Si lo carga tarde, solo genera comisión por pagos posteriores al vínculo.
- **CRÍTICO — `handle_new_user`**: `admin.createUser` hace INSERT con `user_metadata` y recién después UPDATE con `app_metadata`. La función debe saltear el profile si `tipo_cuenta` es `'paciente'`/`'vendedor'` en `raw_user_meta_data` **o** `raw_app_meta_data` (migración `handle_new_user_vendedor_por_user_metadata`, aplicada en prod y staging). Chequear solo app_metadata crea un profile "profesional" con trial a cada vendedor (bug ya ocurrido con Karoline, corregido y limpiado). Tras tocar esta función: alta real de vendedor + registro/login normal.
- **Cuentas protegidas en prod**: `hello@dibrand.co` (OPS) y `norberto@dibrand.co` (demo) no se tocan.
- **OPS y login**: `/ops/login` redirige a `https://www.klia.com.ar/login` (regla en `next.config.js`); los admins entran por ahí y navegan a `/ops/*`. No es un bug.
- **Staging**: datos demo (`demo.*@example.com`, ids `d0000000-0000-4000-8000-00000000000x`, `DEMO-PREAPPROVAL`, pagos `DEMO-0001/2`) a borrar cuando no hagan falta.
- **Pendientes/abiertos**: pago anual (cómo devenga comisión), clientes que ya tenían suscripción activa al cargar el código, altas por Google OAuth (no auto-aplican código), 2FA opcional del vendedor.

## Plan Gratis — Esencial gratis por código (agregado 2026-11-30)

En producción desde 2026-11-30 (merge staging→main `68b9dde`). Código vigente: `NUTRIFREE` (vence 31/12/2027 23:59:59 ART, sin tope de usos). Tickets: KL1-T44 (Fase 1, cerrado), T45 (Fase 2 archivar), T46 (Fase 3), T82 (pulido).

- **Plan**: fila `planes` con slug `gratis`, `es_publico=false`, precio 0, `planes.limite_pacientes=20` (null = sin tope en el resto de los planes). Módulos: solo agenda, pacientes y sedes (`modulos_config.planes` incluye `gratis`; sedes "1 Sede"). Sin IA (informes, atenciones/resumen IA, nota de voz), sin cobros/facturación, sin recordatorios (`recordatorios_email` excluye `gratis`; WhatsApp falla cerrado). Mails transaccionales sí salen.
- **Códigos**: tabla `codigos_plan` (codigo, plan_slug, vence_en, usos_maximos null=ilimitado, usos_actuales, activo, nota). RLS solo admins de OPS. Alta en `/ops/codigos-plan` (solo se prueba en producción). `profiles.codigo_plan_id` y `codigo_plan_canjeado_at` guardan el canje.
- **Canje**: RPC `canjear_codigo_plan(p_codigo)` (SECURITY DEFINER, usa `auth.uid()`), vía `POST /api/codigo-plan/canjear`. Errores: no_autorizado, codigo_invalido, codigo_vencido, usos_agotados, ya_canjeo, cuenta_con_pagos (alguna vez pagó o estado distinto de trial/bloqueada), excede_limite_pacientes. Efecto: plan='gratis', estado_cuenta='activa', trial_fin=null. Se canjea en el paso 2 del onboarding, Ajustes → Cuenta y plan → "Tu plan" (visible en trial/bloqueada/activa, no en bonificado/gratis) y cuenta-bloqueada. El registro y `handle_new_user` NO se tocan.
- **Tope de pacientes**: trigger `trg_limite_pacientes` en `pacientes` (BEFORE INSERT OR UPDATE OF activo, terapeuta_id) → `enforce_limite_pacientes()`, con advisory lock por profesional. Lanza `limite_pacientes_alcanzado` (P0001, detail JSON activos/limite). Archivar libera lugar; reactivar también pasa por el tope. Bloquea alta, no acceso a datos existentes. Helper `src/lib/limite-pacientes.ts`. La reserva pública chequea antes del pago (409 `limite_pacientes_alcanzado`) y avisa por mail al profesional (`email_log` tipo `limite_pacientes`, 1 vez cada 30 días).
- **Gates de servidor** (403 `plan_no_incluye_modulo`): IA (`informes/generar`, `atenciones/resumen-ia`, `notas/transcribir`), cobros (`cobros/*`) y facturación (`sesiones-declaradas`, `planillas/*`) vía `tieneAccesoModulo()` de `src/lib/modulos.ts`. UI de ficha: sin saldo/Facturación/Informes/Honorario/Política de inasistencias; sin recordatorios en alta, edición, reserva pública y Ajustes; hub de Ajustes sin "Cobros y obras sociales".
- **Precios**: `/planes` lee `planes.precio_mensual`/`precio_anual_mensual` (ya no hardcodeado; Premium es $48.000). Pendiente KL1-T81 (total anual de Profesional $308.004).
- **Checks ampliados**: `profiles_plan_check` incluye 'gratis'; `email_log_tipo_check` incluye 'limite_pacientes' y conserva 'confirmacion_turno'.
- **Grants**: `codigos_plan` solo authenticated/service_role (S/I/U/D), sin anon; `enforce_limite_pacientes` sin EXECUTE para nadie salvo postgres.

## Holidays
- API: nolaborables.com.ar/api/v2/feriados/{año}
- profiles.feriados_nacionales, profiles.feriados_provinciales (boolean toggles)
- profiles.feriados_trabajar_si_confirmado — override for confirmed sessions
- Cached 24h in memory

## Google Drive structure
KLIA/Pacientes/[Apellido Nombre]/[Categoria]/
Categories: Laboratorio, Imágenes, Documentos, Otros

## Cron jobs (vercel.json)
- `0 6 * * *` → /api/cron/bloquear-trials
- `0 7 * * *` → /api/pagos/vencer
- `0 12 * * *` → /api/cron/recordatorios (sends reminders for tomorrow's sessions, email + WhatsApp — moved from 09:00 UTC/06:00 ART to 12:00 UTC/09:00 ART so patients don't get a 6am notification; single Vercel cron plan slot shared by both channels)
- `*/5 * * * *` → /api/cron/webinars (1d/30min reminders + post-event mail for webinar signups — first non-daily cron in this project; plan is Pro, confirmed the deploy accepts this frequency)
- `0 8 * * *` → /api/cron/conciliar-pagos (concilia todos los pagos de suscripción contra MP, evalúa mora y corta accesos vencidos)
- `*/10 * * * *` → /api/cron/conciliar-pagos-recientes (registra el primer pago de suscripciones creadas en las últimas 48 h que todavía no tienen ninguno; sin mora ni corte de accesos; sin pendientes no llama a MP)
- Auth: accepts `x-vercel-cron: 1` header OR `Authorization: Bearer CRON_SECRET`

## Environment variables (all set in Vercel)
NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
BREVO_API_KEY,
MP_PUBLIC_KEY_TEST, MP_ACCESS_TOKEN_TEST, MP_PUBLIC_KEY_PROD, MP_ACCESS_TOKEN_PROD,
MP_CLIENT_ID, MP_CLIENT_SECRET, MP_WEBHOOK_SECRET, MP_USE_PRODUCTION,
NEXT_PUBLIC_APP_URL,
GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI,
GEMINI_API_KEY, ORCHARD_API_KEY, CRON_SECRET,
SUPABASE_WEBHOOK_SECRET, PUSHOVER_API_TOKEN, PUSHOVER_USER_KEY,
WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN, WHATSAPP_TOPE_RESPUESTAS_MES,
WEBINAR_ALLOWED_ORIGINS, REVALIDATE_SECRET

## Design system
Custom CSS variables defined in component-level CSS files:
- Colors: --bg, --surface, --surface-2, --surface-3, --border, --border-strong, --ink, --ink-2, --muted, --muted-2, --muted-3
- Semantic: --accent, --ok, --ok-soft, --warn, --warn-soft, --danger, --danger-soft, --green, --green-soft, --green-ink, --amber, --amber-soft, --amber-ink, --red-2, --red-soft, --blue, --blue-soft
- Radii: --r-sm (6px), --r-md (8px), --r-lg (12px), --r-xl (16px)
- Shadows: --shadow-sm, --shadow-md, --shadow-lg
- Fonts: Inter (body), JetBrains Mono (numbers/monospace)

## Supabase project
- Project ID: bdokvwturcbebsjxtbpi
- RLS enabled on all tables
- Storage buckets: firmas-profesionales, firmas-pacientes, obras-sociales (logos), archivos-pacientes

## Cumplimiento Normativo

### Bus de Interoperabilidad — Red Nacional de Salud Digital (T&C vigentes)

Todo endpoint que consuma servicios del Bus de Interoperabilidad (REFEPS, RENAPER, PUCO, etc.) debe cumplir:

- **Logging obligatorio**: registrar cada llamada al Bus en una tabla de auditoría en Supabase (`bus_audit_logs` o similar) con: fecha/hora, usuario autenticado, servicio consultado, IP de origen, y resultado. Conservar por 5 años (Disposición 1/2025, Anexo I).
- **Rate limiting**: implementar límite de llamadas por usuario/IP en todos los endpoints que consulten el Bus, para detección de comportamiento anómalo.
- **Notificación de incidentes**: ante cualquier brecha de seguridad o acceso no autorizado a datos del Bus, notificar al Ministerio de Salud (soporte@sisa.msal.gov.ar) y a la AAIP (Resolución AAIP N° 47/2018) sin dilación.
- **Credenciales**: las credenciales del Bus (Código de dominio, Nombre de aplicación, Password) se almacenan exclusivamente en Vercel Environment Variables. Nunca en código, nunca en logs, nunca en respuestas al cliente.
- **Uso exclusivo**: las credenciales del Bus son para uso exclusivo de KLIA. No compartir ni delegar a terceros.

### Ley 25.326 — Protección de Datos Personales

Todo módulo que trate datos personales de pacientes o profesionales debe:

- **Consentimiento**: no recolectar datos sin consentimiento explícito del titular.
- **Finalidad**: usar los datos exclusivamente para el fin declarado al momento de la recolección. Los datos del Bus (matrículas, identidad profesional) solo pueden usarse para validación interna en KLIA, no para otros fines.
- **Acceso y rectificación**: el profesional puede ver y corregir sus propios datos en Ajustes en todo momento.
- **Confidencialidad**: los datos personales no se exponen en logs del servidor, respuestas de error al cliente, ni en ningún output visible fuera del contexto autenticado del usuario titular.
- **Seguridad**: RLS habilitado en todas las tablas de Supabase que contengan datos personales. Ninguna tabla con datos sensibles accesible sin autenticación.

## Ultimos cambios
_Actualizado el 2027-01-01_

```
28ec9fc fix: salir de /bienvenida con carga completa para que el píxel no siga en el panel
3eeff89 fix: registrar CompleteRegistration al confirmar la cuenta por mail
4c84e10 fix: exigir sesión y state propio al conectar Google
e41f079 fix: exigir sesión y state propio al conectar Mercado Pago
3964a17 fix: mover credenciales de Mercado Pago a tabla solo servidor
```
