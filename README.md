# Pausa

Microaplicación en español: un gesto humano al día, pausas para respirar y un diario sereno. Es una PWA instalable en iPhone y Android, funciona sin cuenta (guarda en el dispositivo) y puede sincronizarse con Supabase.

El frontend se construye en este repositorio. En local:

```bash
npm install
npm run dev
```

La app abre en `http://localhost:5173` y funciona aunque no existan variables de Supabase.

## Desplegar en 3 pasos

### 1. Ejecutar el SQL en el SQL Editor de Supabase

1. Crea un proyecto en [Supabase](https://supabase.com).
2. Abre **SQL Editor**.
3. Pega y ejecuta el contenido de [`supabase/migrations/20261223000000_initial_pausa_schema.sql`](supabase/migrations/20261223000000_initial_pausa_schema.sql).

Ese archivo crea `public.journal_entries` y `public.breathing_pauses`, activa RLS y deja políticas para que cada persona vea solo sus filas.

En **Authentication → URL Configuration**, pon la URL de Vercel como Site URL y añade esa misma URL (y `http://localhost:5173` si pruebas en local) en Redirect URLs. Así funcionan el acceso con correo, la confirmación de cuenta y el enlace mágico.

### 2. Importar `mdmartinvega/pausa` en Vercel

1. Entra en [Vercel](https://vercel.com) e importa el repositorio `mdmartinvega/pausa`.
2. Framework: Vite. Build command: `npm run build`. Output: `dist`.
3. Despliega. `vercel.json` ya cubre las rutas de la SPA y las cabeceras del service worker.

### 3. Añadir las variables de entorno

En Vercel, **Project Settings → Environment Variables**, añade:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Si tu proyecto todavía muestra la clave heredada, puedes usar `VITE_SUPABASE_ANON_KEY` en su lugar.

Nunca añadas la clave `service_role` ni una clave secreta (`sb_secret_...`) en Vercel ni en el frontend.

Copia [`.env.example`](.env.example) a `.env.local` para desarrollo. Vuelve a desplegar después de guardar las variables.

## Qué incluye

- Gesto diario determinista, diario editable y pausas con alarma suave (Web Audio API y notificaciones opcionales).
- Guía de respiración de un minuto.
- Modo local con `localStorage` y sincronización opcional con Supabase Auth: entrar, crear cuenta o enlace mágico.
- Manifest, iconos, service worker y aviso de instalación para Android e iOS.

## Scripts

- `npm run dev` — desarrollo
- `npm run build` — comprobación de tipos y build de producción
- `npm run preview` — sirve el build
- `npm run icons` — regenera los PNG de la PWA
