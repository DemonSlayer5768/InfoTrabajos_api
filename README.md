# InfoTrabajos API

API REST de InfoTrabajos, construida con NestJS, TypeScript y Prisma. Proporciona registro e inicio de sesión, perfiles de usuarios y trabajadores, validación de correo y envío de correo mediante Gmail.

## Tecnologías

- Node.js, TypeScript y NestJS 12 (ESM).
- MySQL/MariaDB mediante Prisma ORM 7 y `@prisma/adapter-mariadb`.
- JWT Bearer para autenticación, bcrypt para contraseñas y guards globales de roles.
- Gmail API para la integración de correo.
- DeBounce para validación externa de direcciones de correo.
- NestJS Observe para observabilidad en producción.
- Vitest para pruebas unitarias y E2E.

## Requisitos

- Node.js compatible con las versiones de NestJS y Prisma del proyecto.
- MySQL o MariaDB accesible desde la aplicación.
- npm.

## Instalación y configuración

Instala las dependencias:

```bash
npm ci
```

Crea un archivo `.env` en la raíz a partir de este ejemplo. Sustituye los marcadores localmente; **no guardes ni compartas credenciales reales en Git**.

```dotenv
PORT=3000
FRONTEND_URL="http://localhost:5173"
FRONTEND_ORIGINS="http://localhost:5173"
DATABASE_URL="mysql://USUARIO:CONTRASENA@localhost:3306/infotrabajos_db"
TURNSTILE_SECRET_KEY=""
TURNSTILE_ALLOWED_HOSTNAMES="localhost"

JWT_ACCESS_SECRET="reemplazar-con-un-secreto-aleatorio-de-al-menos-32-bytes"
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d

# true consulta DeBounce; false usa el resultado simulado indicado abajo.
DEBOUNCE_ENABLED=false
DEBOUNCE_MOCK_RESULT="Safe to Send"
DEBOUNCE_API_KEY=""

GMAIL_CLIENT_ID=""
GMAIL_CLIENT_SECRET=""
GMAIL_REDIRECT_URI="http://localhost:3000/api/email/google/callback"
GMAIL_REFRESH_TOKEN=""
GMAIL_SENDER=""

OBSERVE_APP_KEY=""
OBSERVE_APP_SECRET=""
```

`FRONTEND_URL` es la URL base única del frontend y se usa para formar enlaces de verificación por correo. `FRONTEND_ORIGINS` acepta los orígenes autorizados por CORS, separados por comas. En desarrollo local usa `localhost`; al desplegar, configura el origen del frontend del servidor.

`TURNSTILE_SECRET_KEY` debe contener la clave secreta del widget de Cloudflare. `TURNSTILE_ALLOWED_HOSTNAMES` acepta los hostnames exactos devueltos por Turnstile, separados por comas; no incluyas esquema ni puerto. En local usa `localhost`; en el servidor, agrega el hostname real también en **Hostname Management** del widget de Cloudflare.

`DEBOUNCE_MOCK_RESULT` acepta `Safe to Send`, `Risky`, `Invalid` o `Unknown`. Con `DEBOUNCE_ENABLED=false`, el registro no consulta el servicio externo y utiliza ese resultado simulado; el valor predeterminado del código es `Safe to Send`. Configura `DEBOUNCE_ENABLED=true` y una clave válida para validar con DeBounce.

El `GMAIL_REDIRECT_URI` debe coincidir exactamente con el URI autorizado en la configuración OAuth de Google. El endpoint de callback actual es `/api/email/google/callback`.

El módulo de Observe se activa únicamente cuando `NODE_ENV=production`. Puedes configurar Observe con `npx @nestjs/observe link` en desarrollo o proporcionar `OBSERVE_APP_KEY` y `OBSERVE_APP_SECRET` desde el entorno de despliegue. No incluyas esas claves en el repositorio.

## Ejecución

```bash
# Inicio normal
npm start

# Desarrollo con recarga automática
npm run start:dev

# Compilar
npm run build

# Ejecutar la versión compilada
npm run start:prod
```

La API escucha en `PORT` o, si no está definido, en el puerto `3000`. Las rutas de la aplicación usan el prefijo `/api`; por ejemplo, `GET /api`.

`npm start` y los comandos de desarrollo cargan `.env` mediante Nest CLI. `npm run start:prod` ejecuta `node dist/main` y espera que las variables estén disponibles en el entorno del proceso o del proveedor de despliegue.

## Endpoints

Salvo donde se indique **público**, las rutas requieren:

```http
Authorization: Bearer <accessToken>
```

### Autenticación

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| `POST` | `/api/auth/register` | Público | Registra una cuenta `PENDING`, asigna sus roles y envía el enlace de verificación. |
| `POST` | `/api/auth/verify-email` | Público | Valida el token, activa la cuenta y devuelve tokens de sesión. |
| `POST` | `/api/auth/resend-verification` | Público | Reenvía la verificación solo a cuentas pendientes. Límite: 3 solicitudes por IP cada 15 minutos. |
| `POST` | `/api/auth/login` | Público | Inicia sesión y entrega tokens. |
| `POST` | `/api/auth/refresh` | Público | Rota el refresh token y entrega nuevos tokens. |
| `POST` | `/api/auth/logout` | Público | Revoca el refresh token recibido. |

Ejemplo de registro:

```json
{
  "name": "Ana",
  "lastName": "Pérez",
  "email": "ana@example.com",
  "password": "una-contrasena-segura",
  "intent": "CLIENT",
  "phone": "+521234567890"
}
```

`intent` acepta `CLIENT`, `WORKER` o `BOTH`. `phone` es opcional. Los endpoints de inicio de sesión, renovación y cierre de sesión reciben un JSON con `email` y `password`, o `refreshToken`, según corresponda.

El registro no inicia sesión inmediatamente. El enlace enviado por correo abre la ruta web `/verify-email`; al confirmar el token, la API activa la cuenta y entrega access y refresh tokens. La web los guarda y dirige al usuario al dashboard correspondiente a sus roles.

Para solicitar otro enlace, envía el correo a `POST /api/auth/resend-verification`:

```json
{
  "email": "ana@example.com"
}
```

La respuesta es genérica, incluso si el correo no está registrado o la cuenta ya está activa, para no revelar el estado de una cuenta:

```json
{
  "success": true,
  "message": "Si existe una cuenta pendiente con ese correo, recibirás un nuevo enlace de verificación."
}
```

Solo las cuentas `PENDING` reciben un mensaje. Cada reenvío invalida sus tokens anteriores, genera un token criptográficamente seguro con expiración de 24 horas y envía la plantilla `EMAIL_VERIFICATION`. El endpoint permite 3 solicitudes por IP cada 15 minutos; las solicitudes excedentes reciben `429 Too Many Requests`. El contador se guarda en memoria por instancia, así que los despliegues con varias instancias requieren almacenamiento compartido y una configuración de proxy que conserve la IP real del cliente.

### Usuarios y roles

| Método | Ruta | Acceso |
|---|---|---|
| `GET` | `/api/users/me` | Autenticado |
| `POST` | `/api/users/me/roles` | Autenticado |
| `GET` | `/api/users/worker-only` | Rol `WORKER` |
| `GET` | `/api/users/client-only` | Rol `CLIENT` |

`POST /api/users/me/roles` recibe `{ "role": "CLIENT" }` o `{ "role": "WORKER" }`.

### Perfil de trabajador

Las rutas requieren autenticación y el rol `WORKER`.

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/workers/me/profile` | Obtiene el perfil del trabajador actual. |
| `PUT` | `/api/workers/me/profile` | Crea o actualiza el perfil del trabajador actual. |

El cuerpo de actualización acepta `description`, `experienceYears`, `occupation` y `availability`. La disponibilidad puede ser `AVAILABLE`, `BUSY` o `UNAVAILABLE`.

### Correo de Google

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| `GET` | `/api/email/google` | Público | Genera la URL de autorización OAuth de Google. |
| `GET` | `/api/email/google/callback` | Público | Procesa la respuesta OAuth. |
| `POST` | `/api/email/google/test-send` | Autenticado | Envía un mensaje de prueba a `GMAIL_SENDER`. |

**Importante:** el callback devuelve el refresh token de Google cuando la autorización tiene éxito. Trátalo como una credencial: no lo publiques, registres en logs ni compartas en capturas. Protege el proceso de configuración de Gmail y guarda el token únicamente en el entorno seguro del servidor.

## Organización del código

```text
src/
  auth/              Registro, login, refresh y estrategia JWT
  common/            Decoradores y guards globales de autenticación/roles
  email/             OAuth y envío mediante Gmail API
  email-validation/  Validación de correo con modo simulado o DeBounce
  lib/               Cliente HTTP de DeBounce
  prisma/            Módulo y servicio de Prisma
  users/             Perfil del usuario y asignación de roles
  workers/           Perfil de trabajador
  generated/prisma/  Prisma Client generado
  app.module.ts      Módulo raíz
  main.ts            Bootstrap, CORS, validación y prefijo HTTP
prisma/
  schema.prisma      Modelos y relaciones de la base de datos
```

El guard JWT es global: las rutas son privadas por defecto y se marcan públicas con `@Public()`. El guard de roles aplica los metadatos de `@Roles(...)`. La validación global de entrada usa `class-validator`, elimina propiedades no declaradas y rechaza cuerpos con propiedades adicionales.

## Prisma y base de datos

El esquema está en `prisma/schema.prisma`; Prisma Client se genera en `src/generated/prisma`.

```bash
# Revisar el esquema
npx prisma validate
npx prisma format --check

# Regenerar Prisma Client después de cambiar el esquema
npx prisma generate

# Consultar estado de migraciones
npx prisma migrate status
```

**Estado actual:** el esquema valida, pero el repositorio no contiene migraciones en `prisma/migrations` y Prisma Migrate informa que la base de datos no está administrada por migraciones. Antes de desplegar cambios de esquema, determina si la base ya tiene datos y prepara una migración inicial o una línea base apropiada. No ejecutes comandos que reinicien o borren datos como una forma de inicializar una base existente.

## Pruebas y calidad

```bash
npm run build
npm run lint
npm test
npm run test:e2e
npm run test:cov
```

## Consideraciones para despliegue

- Configura las variables secretas en el gestor de secretos del entorno y mantén `.env` fuera de Git.
- En producción, configura `DEBOUNCE_ENABLED=true` si el registro debe validar con DeBounce; el modo simulado no comprueba que la dirección pueda recibir correo.
- CORS está limitado actualmente a `http://localhost:5173` en `src/main.ts`. Actualiza el origen permitido antes de conectar un frontend desplegado. Aunque `FRONTEND_URL` puede estar en `.env`, el código actual no lo utiliza para configurar CORS.
- El registro establece el estado del usuario en `PENDING`; la cuenta se activa y recibe tokens al verificarse el correo. El reenvío está limitado a tres solicitudes por IP cada 15 minutos y usa almacenamiento en memoria por instancia.
- Configura y aplica migraciones como paso de despliegue una vez que exista una estrategia de migración para la base actual.
- NestJS Observe se habilita con `NODE_ENV=production` y credenciales configuradas.
