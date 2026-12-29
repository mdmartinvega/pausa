# Pausa

Microaplicación en español: un gesto humano al día, pausas para respirar y un diario sereno. Es una PWA instalable en iPhone y Android. De momento la interfaz de cuenta está oculta: al abrir, Pausa crea una sesión anónima de Supabase para sincronizar el diario, las pausas y los avisos push.

El frontend se construye en este repositorio. En local:

```bash
npm install
npm run dev
```

La app abre en `http://localhost:5173` y funciona aunque no existan variables de Supabase.

## Desplegar

### 1. Ejecutar el SQL en el SQL Editor de Supabase

1. Crea un proyecto en [Supabase](https://supabase.com).
2. Abre **SQL Editor**.
3. Pega y ejecuta [`supabase/migrations/20261223000000_initial_pausa_schema.sql`](supabase/migrations/20261223000000_initial_pausa_schema.sql).
4. Después pega y ejecuta [`supabase/migrations/20261223210000_push_subscriptions.sql`](supabase/migrations/20261223210000_push_subscriptions.sql).
5. Después pega y ejecuta [`supabase/migrations/20261229120000_gesture_contexts_preferences.sql`](supabase/migrations/20261229120000_gesture_contexts_preferences.sql).
6. Por último pega y ejecuta [`supabase/migrations/20261229193000_visit_arrivals_and_usage_events.sql`](supabase/migrations/20261229193000_visit_arrivals_and_usage_events.sql).

El primer archivo crea `public.journal_entries` y `public.breathing_pauses`. El segundo añade `public.push_subscriptions`, la columna `last_notified_date` y las políticas RLS para que cada persona gestione solo sus avisos. El tercero añade la columna opcional `journal_entries.context` y la tabla `public.gesture_preferences`, con RLS estricto `(select auth.uid()) = user_id`. El cuarto crea `public.visit_arrivals` y `public.usage_events`: la app solo puede insertar llegadas y eventos anónimos; no puede leerlos.

Las políticas actuales usan el rol `authenticated` y `(select auth.uid()) = user_id`. Los usuarios anónimos de Supabase también tienen el rol `authenticated`, así que no hace falta otra migración.

En **Authentication → Sign In / Providers**, activa **Allow anonymous sign-ins**. Sin eso, Pausa sigue en modo local y no puede guardar la suscripción push.

En **Authentication → URL Configuration**, pon la URL de Vercel como Site URL y añade esa misma URL (y `http://localhost:5173` si pruebas en local) en Redirect URLs. Así siguen funcionando la confirmación de cuenta y los enlaces de correos antiguos, por si más adelante se vuelve a mostrar el inicio de sesión.

Para entrar sin contraseña, Pausa pide un **código numérico** y lo comprueba dentro de la app. En **Authentication → Email Templates**:

1. En **Magic link or OTP**, incluye el código, por ejemplo: `Tu código para entrar en Pausa es {{ .Token }}`.
2. En **Confirm signup**, incluye también `{{ .Token }}`. Si la confirmación de correo está activa, las cuentas nuevas reciben esa plantilla.

Si esas plantillas solo tienen un enlace, el correo no mostrará el código. Puedes dejar el enlace además del código: Pausa sigue aceptando un enlace antiguo si alguien lo pulsa.

### 2. Importar `mdmartinvega/pausa` en Vercel

1. Entra en [Vercel](https://vercel.com) e importa el repositorio `mdmartinvega/pausa`.
2. Framework: Vite. Build command: `npm run build`. Output: `dist`.
3. Despliega. `vercel.json` cubre las rutas de la SPA (`/`, `/privacidad`, `/aviso-legal`), deja libre `/api` y configura el service worker.

### 3. Generar las claves VAPID (gratis)

En tu ordenador:

```bash
npm install
npm run generate-vapid
```

Copia las claves que aparecen. La pública va al frontend. La privada solo al servidor.

### 4. Añadir las variables de entorno

En Vercel, **Project Settings → Environment Variables**, añade:

Frontend (llegan al navegador):

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_VAPID_PUBLIC_KEY`

Si tu proyecto todavía muestra la clave heredada, puedes usar `VITE_SUPABASE_ANON_KEY` en lugar de la publishable.

Servidor (nunca uses el prefijo `VITE_`):

- `SUPABASE_URL` — la misma URL del proyecto
- `SUPABASE_SERVICE_ROLE_KEY` — clave `service_role` o secreta, solo para `/api/send-pauses`
- `VAPID_PUBLIC_KEY` — la misma clave pública
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT` — por ejemplo `mailto:tu-correo@dominio.com`
- `CRON_SECRET` — una frase larga que solo conozcan Vercel y el cron

Nunca añadas la clave `service_role` ni una clave secreta (`sb_secret_...`) en variables `VITE_` ni en el frontend.

Copia [`.env.example`](.env.example) a `.env.local` para desarrollo. Vuelve a desplegar después de guardar las variables.

### 5. Programar el aviso cada minuto (gratis)

El endpoint `https://TU-DOMINIO.vercel.app/api/send-pauses` envía los avisos de las pausas. Hay que llamarlo cada minuto con la cabecera:

```http
Authorization: Bearer TU_CRON_SECRET
```

La opción gratuita más sencilla es [cron-job.org](https://cron-job.org):

1. Crea una cuenta.
2. Nuevo cron: URL `https://TU-DOMINIO.vercel.app/api/send-pauses`.
3. Intervalo: cada 1 minuto.
4. Añade la cabecera `Authorization` con el valor `Bearer TU_CRON_SECRET`.
5. Guarda y deja el cron activo.

Si tu plan de Vercel permite Cron cada minuto, puedes usarlo en su lugar. En el plan Hobby de Vercel el Cron no puede ejecutarse cada minuto; para avisos a la hora exacta usa cron-job.org.

En iPhone, los avisos con la app cerrada solo funcionan si Pausa está añadida a la pantalla de inicio y se abre desde ese icono. El permiso se pide al pulsar **Activar avisos con la app cerrada**.

## Qué incluye

- Gesto diario al azar para cada persona o dispositivo (se mantiene durante el día y evita repetir los recientes), con personalización opcional por ámbitos del día a día (niños, personas mayores, trabajo, libros, hobbies y otros). Diario editable y pausas con alarma suave (Web Audio API y notificaciones opcionales).
- Avisos Web Push para que las pausas lleguen aunque la app esté cerrada.
- Guía de respiración de un minuto.
- Tarjeta para compartir el gesto del día (historia 1080×1920 o cuadrada 1080×1080), generada en el dispositivo y lista para Instagram o WhatsApp.
- Modo local con `localStorage` y sincronización con una sesión anónima de Supabase, incluidos los intereses de los gestos cuando existe la tabla `gesture_preferences`. La interfaz de entrar, crear cuenta, código al correo y cerrar sesión está oculta; se puede volver a mostrar con `SHOW_ACCOUNT_UI` en `src/lib/flags.ts` o con `VITE_SHOW_LOGIN=true`.
- Registro anónimo en Supabase de las llegadas con UTM o referrer externo, y de los eventos de uso que también se envían a Vercel Analytics. Los parámetros UTM se limpian de la barra de direcciones después de leerlos.
- Manifest, iconos, service worker y aviso de instalación para Android e iOS. Si alguien llega desde Instagram, Facebook u otro navegador integrado, Pausa explica cómo abrirla en Safari o Chrome; en el navegador normal muestra cómo añadirla a la pantalla de inicio.
- Política de privacidad en `/privacidad` y aviso legal en `/aviso-legal`. El nombre y el email del titular están en `src/lib/legal.ts`.

## Scripts

- `npm run dev` — desarrollo
- `npm run build` — comprobación de tipos y build de producción
- `npm run preview` — sirve el build
- `npm run icons` — regenera los PNG de la PWA
- `npm run generate-vapid` — genera el par de claves VAPID
