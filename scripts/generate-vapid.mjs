import { generateVAPIDKeys } from "web-push";

const keys = generateVAPIDKeys();

console.log("Claves VAPID generadas. Guárdalas en Vercel y en .env.local. No subas la privada al repositorio.\n");
console.log(`VITE_VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log("VAPID_SUBJECT=mailto:tu-correo@dominio.com");
