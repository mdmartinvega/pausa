import { inject } from "@vercel/analytics";
import "./styles.css";
import { mountApp } from "./app";

inject({ mode: "auto" });

const root = document.querySelector<HTMLDivElement>("#app");
if (!root) {
  throw new Error("No se encontró el contenedor de Pausa.");
}

mountApp(root);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // La app sigue funcionando aunque el service worker no se registre.
    });
  });
}
