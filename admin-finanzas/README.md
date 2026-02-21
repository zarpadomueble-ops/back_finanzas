# Admin Finanzas (Backend)

Módulo aislado en `backend/admin-finanzas` para gestionar finanzas con seguridad real:
- Login con bcrypt (`ADMIN_FIN_PASSWORD_HASH` en ENV)
- Sesión server-side con cookie `httpOnly` (`express-session` + `express-mysql-session`)
- CSRF con `csurf` (token por header `X-CSRF-Token`)
- Rate limit + lockout temporal anti-bruteforce
- CORS estricto con credenciales
- API REST completa para clientes/categorías/movimientos/dashboard/import-export

## 1) Instalar y ejecutar

```bash
cd backend/admin-finanzas
npm install
cp .env.example .env
npm run start
```

Por defecto levanta en `http://localhost:3000`.

## 2) Generar `ADMIN_FIN_PASSWORD_HASH` (bcrypt)

```bash
cd backend/admin-finanzas
npm run hash-password -- "TU_PASSWORD_SUPER_SEGURA"
```

Copiá el hash resultante en `.env` / variables de Railway:

```env
ADMIN_FIN_USER=admin
ADMIN_FIN_PASSWORD_HASH=$2b$12$...
```

## 3) Variables Railway requeridas

```env
NODE_ENV=production
PORT=3000

ADMIN_FIN_USER=admin
ADMIN_FIN_PASSWORD_HASH=$2b$12$...
ADMIN_FIN_TENANT_ID=main

SESSION_SECRET=REEMPLAZAR_CON_32_BYTES_O_MAS
SESSION_NAME=admin_fin_sid
SESSION_MAX_AGE_MS=43200000
CSRF_COOKIE_NAME=admin_fin_csrf

DB_HOST=...
DB_PORT=3306
DB_USER=...
DB_PASSWORD=...
DB_NAME=...
DB_SSL=true

CORS_ALLOWED_ORIGINS=https://zarpadomueble.com,https://www.zarpadomueble.com,http://localhost:5173,http://localhost:5500

LOGIN_RATE_LIMIT_WINDOW_MS=900000
LOGIN_RATE_LIMIT_MAX=20
LOCKOUT_THRESHOLD=5
LOCKOUT_WINDOW_MS=600000
```

Notas:
- `SESSION_SECRET` mínimo 32 caracteres.
- Con `credentials: true`, **no usar `*` en CORS**.
- Cookies `secure=true` en producción.

## 4) Migraciones MySQL (Railway)

Ejecutar `backend/admin-finanzas/migrations.sql` contra tu base MySQL 8:

```bash
mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" -p"$DB_PASSWORD" "$DB_NAME" < backend/admin-finanzas/migrations.sql
```

## 5) Endpoints

Base: `https://api.zarpadomueble.com`

### Auth
- `GET /api/admin/csrf` (alias)
- `GET /api/admin/auth/csrf`
- `POST /api/admin/auth/login`
- `POST /api/admin/auth/logout`
- `GET /api/admin/auth/me`

### Finanzas
- `GET /api/admin/finanzas/summary?from=&to=&customerId=&type=&categoryId=`
- `GET /api/admin/finanzas/customers`
- `POST /api/admin/finanzas/customers`
- `PUT /api/admin/finanzas/customers/:id`
- `DELETE /api/admin/finanzas/customers/:id`
- `GET /api/admin/finanzas/customers/:id/summary?from=&to=`

- `GET /api/admin/finanzas/categories`
- `POST /api/admin/finanzas/categories`
- `PUT /api/admin/finanzas/categories/:id`
- `DELETE /api/admin/finanzas/categories/:id`

- `GET /api/admin/finanzas/transactions?from=&to=&customerId=&type=&categoryId=&q=&page=&limit=`
- `POST /api/admin/finanzas/transactions`
- `PUT /api/admin/finanzas/transactions/:id`
- `DELETE /api/admin/finanzas/transactions/:id`

- `GET /api/admin/finanzas/export`
- `POST /api/admin/finanzas/import`

## 6) Integración con frontend

El frontend debe:
- hacer `fetch(..., { credentials: 'include' })`
- enviar `X-CSRF-Token` en mutaciones (`POST/PUT/DELETE`)
- pedir token con `GET /api/admin/auth/csrf` antes de login y antes de operar

## 7) Seguridad implementada

- Contraseña nunca hardcodeada: solo hash bcrypt en ENV
- Cookie de sesión `httpOnly` (`secure` en prod, `sameSite=lax`)
- CSRF token obligatorio en acciones mutables
- `express-rate-limit` en login
- Lockout temporal por `IP + usuario` tras `N` fallos
- `helmet` habilitado
- Logs mínimos de intentos fallidos (sin contraseña)

aca puedo escribir cualquier cosa