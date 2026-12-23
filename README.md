# Pausa

Microaplicación en español para hacer **un gesto humano al día**, fuera de la pantalla. Incluye una guía de respiración de un minuto, pausas programables y un diario personal.

Pausa es una **PWA instalable** en iPhone y Android. Funciona al momento **sin cuenta** (guarda en `localStorage`) y, si configuras Supabase, permite sincronizar el diario y las pausas entre dispositivos.

## Qué incluye

- Gesto diario determinista, con más de 70 propuestas en categorías como Escucha, Cariño, Gratitud, Presencia, Amabilidad, Conexión y Cuidado.
- Respiración guiada de 60 segundos (`Inhala`, `Mantén`, `Exhala`) con sonido suave opcional.
- Alarmas suaves en el navegador y avisos opcionales con la API de notificaciones.
- Diario editable, modo local inmediato y sincronización opcional con Supabase Auth.
- Manifiesto, iconos, service worker y aviso de instalación para móvil.

## Los 3 pasos para desplegar

1. **Ejecuta el SQL en Supabase.** Abre el SQL Editor de tu proyecto y pega el contenido de [`supabase/migrations/20261223000000_initial_pausa_schema.sql`](supabase/migrations/20261223000000_initial_pausa_schema.sql). Ese archivo crea `journal_entries` y `breathing_pauses`, activa RLS y deja las políticas para que cada persona solo vea sus filas.

2. **Importa `mdmartinvega/pausa` en Vercel.** En [vercel.com/new](https://vercel.com/new) elige este repositorio. Vercel detecta Vite: comando de build `npm run build` y carpeta de salida `dist`.

3. **Añade las variables de entorno** en Vercel (Project Settings → Environment Variables) y vuelve a desplegar:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`  
     Si tu proyecto aún usa la clave clásica, puedes poner `VITE_SUPABASE_ANON_KEY` en su lugar.

Nunca añadas la clave `service_role` ni ninguna clave secreta al frontend.

En Supabase, configura también la URL del sitio (Authentication → URL Configuration) con el dominio de Vercel, para que el enlace mágico y la confirmación de correo vuelvan a Pausa.

## Desarrollo local

```bash
npm install
cp .env.example .env.local
npm run dev
```

Si dejas vacías las variables de Supabase, la app sigue funcionando en modo local.

```bash
npm run build
npm run preview
```

## Seguridad

- El cliente usa solo la URL pública y la clave publicable (o `anon` de respaldo).
- RLS está activo en todas las tablas, con políticas separadas `TO authenticated` y `(select auth.uid()) = user_id`.
- El trigger de `updated_at` es `SECURITY INVOKER`.
