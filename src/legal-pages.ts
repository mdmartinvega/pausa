import {
  LEGAL_NOTICE_PATH,
  LEGAL_OWNER_EMAIL,
  LEGAL_OWNER_NAME,
  LEGAL_UPDATED_AT,
  PRIVACY_PATH,
  mailtoOwner,
} from "./lib/legal";

export interface PrivacyPageState {
  confirmErase: boolean;
  eraseBusy: boolean;
  eraseMessage: string;
  eraseNoticeKind: "info" | "success" | "error";
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function ownerEmailLink(): string {
  const email = escapeHtml(LEGAL_OWNER_EMAIL);
  return `<a href="${mailtoOwner()}">${email}</a>`;
}

function legalNav(current: "privacy" | "legal"): string {
  return `
    <nav class="legal-nav" aria-label="Documentos legales">
      <a href="/" data-route>Volver a Pausa</a>
      ${
        current === "privacy"
          ? `<a href="${LEGAL_NOTICE_PATH}" data-route>Aviso legal</a>`
          : `<a href="${PRIVACY_PATH}" data-route>Privacidad</a>`
      }
    </nav>
  `;
}

function renderEraseBlock(state: PrivacyPageState): string {
  if (state.eraseMessage && !state.confirmErase) {
    return `<p class="auth-feedback ${state.eraseNoticeKind}" role="status">${escapeHtml(state.eraseMessage)}</p>`;
  }

  if (!state.confirmErase) {
    return `
      <button class="danger" data-action="ask-erase-data">Borrar mis datos</button>
      <p class="legal-note">Se borran el diario, los momentos para respirar, los intereses y las suscripciones push de esta sesión, en el servidor y en este dispositivo. Esta acción no se puede deshacer.</p>
    `;
  }

  return `
    <div class="erase-confirm" role="group" aria-labelledby="erase-confirm-title">
      <p id="erase-confirm-title"><strong>¿Borrar tus datos de Pausa?</strong></p>
      <p>Se eliminarán el diario, los momentos, los intereses y los avisos de esta sesión. Después, Pausa empezará de nuevo en este dispositivo.</p>
      <div class="row">
        <button class="danger" data-action="confirm-erase-data" ${state.eraseBusy ? "disabled" : ""}>${
          state.eraseBusy ? "Borrando…" : "Sí, borrar mis datos"
        }</button>
        <button class="ghost" data-action="cancel-erase-data" ${state.eraseBusy ? "disabled" : ""}>Conservar</button>
      </div>
      ${
        state.eraseMessage
          ? `<p class="auth-feedback ${state.eraseNoticeKind}" role="status">${escapeHtml(state.eraseMessage)}</p>`
          : ""
      }
    </div>
  `;
}

export function renderPrivacyPage(state: PrivacyPageState): string {
  const owner = escapeHtml(LEGAL_OWNER_NAME);
  return `
    <article class="legal-page card">
      ${legalNav("privacy")}
      <p class="kicker">PRIVACIDAD</p>
      <h1>Política de privacidad</h1>
      <p class="legal-lead">Pausa es un proyecto personal y gratuito, sin actividad económica. Aquí te contamos, con claridad, qué ocurre con tus datos.</p>
      <p class="legal-updated">Última actualización: ${escapeHtml(LEGAL_UPDATED_AT)}.</p>

      <h2>Quién es responsable</h2>
      <p>La responsable es ${owner}. Puedes escribir a ${ownerEmailLink()}.</p>
      <p>No hay NIF ni domicilio publicados porque se trata de un proyecto personal, no de una empresa.</p>

      <h2>Qué datos se tratan y para qué</h2>
      <p>No hay registro. Cada dispositivo crea una sesión anónima, sin email, nombre ni teléfono. Esa sesión sirve para guardar tu diario y tus pausas si cambias de pestaña o vuelves otro día.</p>
      <p>Si Supabase está disponible, se guarda por esa sesión anónima:</p>
      <ul>
        <li>Entradas del diario: el gesto, la categoría, el ámbito, cómo te sentiste y, si quieres, una nota que escribes tú.</li>
        <li>Momentos para respirar: la hora y el nombre que les das.</li>
        <li>Los intereses o ámbitos que eliges para personalizar los gestos.</li>
        <li>Si activas los avisos con la app cerrada: el endpoint del servicio push de Apple, Google o Mozilla, las claves de cifrado de esa suscripción y la zona horaria del dispositivo.</li>
      </ul>
      <p>En el propio dispositivo, el almacenamiento local del navegador guarda el gesto del día, el historial reciente, las preferencias, el diario, las pausas y otros datos técnicos para que Pausa funcione.</p>
      <p>La tarjeta para compartir se genera en tu dispositivo. Solo sale de ahí si tú decides compartirla.</p>
      <p>El alojamiento está en Vercel. Vercel Web Analytics recoge datos agregados, sin cookies: páginas vistas, país, dispositivo, navegador, web de origen y algunos eventos de uso (gesto hecho por categoría, otro gesto, respirar ahora, intereses guardados, ayuda de instalación, copiar enlace y app instalada). Esos eventos no incluyen tu nombre, tu email ni la nota del diario. El recuento de visitantes usa un identificador en forma de hash que se renueva cada día, así que no se te sigue de un día para otro ni entre sitios distintos.</p>
      <p>Además, si Supabase está disponible, Pausa guarda en su propio servidor un registro anónimo de llegadas y de esos mismos eventos de uso. De cada llegada se anota el canal de la visita (por ejemplo Instagram, Facebook o un enlace compartido), el tipo de enlace, la campaña si viene en la URL, solo el dominio de la web de origen, si la app está abierta como instalada y la fecha. De cada evento se anota el tipo, algunos detalles cortos como la categoría del gesto y la fecha. Si ya existe la sesión anónima, puede quedar asociado su identificador interno. No se guarda la IP, ni el email, ni el texto del diario. La app no puede leer esos registros: solo sirven para saber, de forma agregada, de dónde llega cada visita y qué se usa.</p>
      <p>Hay código de inicio de sesión con email, pero ahora mismo está oculto. Si en el futuro se activan cuentas con email, actualizaremos esta política.</p>
      <p>No hay publicidad, ni venta o cesión de datos, ni perfiles comerciales.</p>

      <h2>Base legal</h2>
      <ul>
        <li>Para prestarte Pausa —diario, pausas, intereses y sincronización— la base es la ejecución del servicio que nos pides al usar la app.</li>
        <li>Para los avisos push, la base es tu consentimiento. Puedes retirarlo cuando quieras desde los ajustes del móvil o desactivando los avisos en Pausa.</li>
        <li>Para las analíticas agregadas, las llegadas por canal y los eventos de uso, la base es el interés legítimo de entender, de forma anónima, si la app se usa, de dónde llega cada visita y qué partes ayudan más.</li>
      </ul>

      <h2>Quién nos ayuda a prestar el servicio</h2>
      <p>Usamos encargados del tratamiento:</p>
      <ul>
        <li><strong>Supabase</strong>, que guarda los datos de la sesión anónima. El proyecto está en eu-west-1, Irlanda, dentro de la Unión Europea.</li>
        <li><strong>Vercel</strong>, que aloja la app, ejecuta la función que envía los avisos y ofrece las analíticas agregadas.</li>
        <li>Los <strong>servicios push</strong> del navegador o del sistema (Apple, Google o Mozilla), que entregan el aviso a tu dispositivo.</li>
      </ul>
      <p>Vercel es una empresa de Estados Unidos. Cuando haya una transferencia internacional, se apoyará en las garantías que correspondan, como el Marco de Privacidad de Datos UE-EE. UU. o las cláusulas contractuales tipo, según el caso.</p>

      <h2>Cuánto tiempo se conservan</h2>
      <p>Mientras uses Pausa. Si borras la app o los datos del navegador, se pierde el acceso a la sesión anónima de ese dispositivo. También puedes borrar tus datos cuando quieras, aquí o escribiendo a ${ownerEmailLink()}.</p>
      <p>Los registros anónimos de llegadas y de eventos de uso se conservan para comparar canales y uso a lo largo del tiempo. No incluyen el diario ni las notas. Si pides que se borren y podemos asociarlos a tu sesión anónima, lo haremos.</p>

      <h2>Tus derechos</h2>
      <p>Puedes pedir acceso, rectificación, supresión, oposición, limitación y portabilidad. Escríbenos a ${ownerEmailLink()} y te responderemos.</p>
      <p>También puedes reclamar ante la Agencia Española de Protección de Datos en <a href="https://www.aepd.es" rel="noopener noreferrer" target="_blank">aepd.es</a>.</p>
      <div class="erase-block">
        <h3>Borrar mis datos</h3>
        ${renderEraseBlock(state)}
      </div>

      <h2>Menores</h2>
      <p>Pausa no está dirigida a menores de 14 años.</p>

      <h2>Cookies y almacenamiento local</h2>
      <p>No usamos cookies de terceros. El almacenamiento local del navegador solo sirve para el funcionamiento técnico de la app: recordar el gesto del día, el diario, las pausas, las preferencias y la sesión anónima. Por eso no hace falta un banner de cookies.</p>
    </article>
  `;
}

export function renderLegalNoticePage(): string {
  const owner = escapeHtml(LEGAL_OWNER_NAME);
  return `
    <article class="legal-page card">
      ${legalNav("legal")}
      <p class="kicker">AVISO LEGAL</p>
      <h1>Aviso legal</h1>
      <p class="legal-lead">Pausa es una app gratuita de bienestar personal. Un gesto al día, un minuto para respirar y un diario sereno.</p>
      <p class="legal-updated">Última actualización: ${escapeHtml(LEGAL_UPDATED_AT)}.</p>

      <h2>Titular y contacto</h2>
      <p>El titular es ${owner}. Contacto: ${ownerEmailLink()}.</p>
      <p>Es un proyecto personal, sin actividad económica. No hay NIF ni domicilio publicados.</p>

      <h2>Objeto</h2>
      <p>Pausa ofrece un gesto humano al día, pausas para respirar y un diario personal. El uso es gratuito.</p>

      <h2>No sustituye la ayuda profesional</h2>
      <p>Pausa no sustituye la ayuda médica o psicológica profesional. Si lo estás pasando mal, habla con un profesional; en España puedes llamar al 024.</p>

      <h2>Propiedad intelectual</h2>
      <p>Los textos, el diseño y el contenido de Pausa pertenecen a ${owner}, salvo que se indique otra cosa. No está permitido copiarlos o reutilizarlos con fines comerciales sin permiso.</p>

      <h2>Responsabilidad</h2>
      <p>Los gestos se hacen con sentido común y respetando a los demás. Tú decides si un gesto encaja en tu día y cómo lo llevas a cabo. Pausa no se hace responsable del uso que cada persona haga de esas propuestas.</p>

      <h2>Enlaces externos</h2>
      <p>Si Pausa enlaza a otra web, como la de la Agencia Española de Protección de Datos, esa web tiene sus propias condiciones. No controlamos su contenido.</p>

      <h2>Legislación</h2>
      <p>Este aviso se rige por la legislación española.</p>
      <p>Consulta también la <a href="${PRIVACY_PATH}" data-route>política de privacidad</a>.</p>
    </article>
  `;
}

export function renderSiteFooter(): string {
  return `
    <footer class="footer">
      <p>Sin likes, sin seguidores, sin prisa. Solo un gesto al día.</p>
      <p class="footer-legal">
        <a href="${PRIVACY_PATH}" data-route>Privacidad</a>
        <span aria-hidden="true"> · </span>
        <a href="${LEGAL_NOTICE_PATH}" data-route>Aviso legal</a>
      </p>
    </footer>
  `;
}
