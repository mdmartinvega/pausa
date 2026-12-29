import {
  insertTelemetryRow,
  isStandaloneDisplay,
  referrerDomain,
  sanitizeToken,
} from "./telemetry";

const ARRIVAL_SESSION_KEY = "pausa.visitArrival.v1";
const ARRIVAL_UTM_KEY = "pausa.arrivalUtm.v1";
const CANONICAL_ORIGIN = "https://toma-una-pausa.vercel.app";

export interface ArrivalUtm {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
}

interface ArrivalCapture {
  utm: ArrivalUtm;
  referrer: string | null;
  standalone: boolean;
  shouldRecord: boolean;
}

let captured: ArrivalCapture | null = null;

function emptyUtm(): ArrivalUtm {
  return { utm_source: null, utm_medium: null, utm_campaign: null };
}

function readUtmFromSearch(search: string): ArrivalUtm {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return {
    utm_source: sanitizeToken(params.get("utm_source"), 80),
    utm_medium: sanitizeToken(params.get("utm_medium"), 80),
    utm_campaign: sanitizeToken(params.get("utm_campaign"), 120),
  };
}

function hasUtm(utm: ArrivalUtm): boolean {
  return Boolean(utm.utm_source || utm.utm_medium || utm.utm_campaign);
}

function rememberArrivalUtm(utm: ArrivalUtm): void {
  if (!hasUtm(utm)) return;
  try {
    sessionStorage.setItem(ARRIVAL_UTM_KEY, JSON.stringify(utm));
  } catch {
    // El enlace de instalación seguirá funcionando aunque no se pueda recordar el UTM.
  }
}

export function readRememberedArrivalUtm(): ArrivalUtm {
  try {
    const raw = sessionStorage.getItem(ARRIVAL_UTM_KEY);
    if (!raw) return emptyUtm();
    const parsed = JSON.parse(raw) as Partial<ArrivalUtm>;
    return {
      utm_source: sanitizeToken(parsed.utm_source, 80),
      utm_medium: sanitizeToken(parsed.utm_medium, 80),
      utm_campaign: sanitizeToken(parsed.utm_campaign, 120),
    };
  } catch {
    return emptyUtm();
  }
}

function alreadyRecordedThisSession(): boolean {
  try {
    return sessionStorage.getItem(ARRIVAL_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function markRecordedThisSession(): void {
  try {
    sessionStorage.setItem(ARRIVAL_SESSION_KEY, "1");
  } catch {
    // Si no hay sessionStorage, como mucho se registraría otra vez al recargar.
  }
}

function cleanUtmFromUrl(): void {
  const url = new URL(window.location.href);
  let changed = false;
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith("utm_")) {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  if (!changed) return;
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState({}, document.title, next || "/");
}

export function captureArrivalFromLocation(): void {
  if (typeof window === "undefined") return;

  const utm = readUtmFromSearch(window.location.search);
  const referrer = referrerDomain();
  rememberArrivalUtm(utm);

  const sourceFromReferrer = !hasUtm(utm) && referrer ? sanitizeToken(referrer, 80) : null;
  captured = {
    utm: {
      utm_source: utm.utm_source ?? sourceFromReferrer,
      utm_medium: utm.utm_medium,
      utm_campaign: utm.utm_campaign,
    },
    referrer,
    standalone: isStandaloneDisplay(),
    shouldRecord: (hasUtm(utm) || Boolean(referrer)) && !alreadyRecordedThisSession(),
  };

  cleanUtmFromUrl();
}

export function recordVisitArrival(): void {
  const arrival = captured;
  if (!arrival?.shouldRecord) return;
  markRecordedThisSession();

  void insertTelemetryRow("visit_arrivals", {
    utm_source: arrival.utm.utm_source,
    utm_medium: arrival.utm.utm_medium,
    utm_campaign: arrival.utm.utm_campaign,
    referrer: arrival.referrer,
    standalone: arrival.standalone,
  });
}

export function shareLandingUrl(medium: string): string {
  const url = new URL(`${CANONICAL_ORIGIN}/`);
  url.searchParams.set("utm_source", "compartir");
  url.searchParams.set("utm_medium", sanitizeToken(medium, 80) ?? "tarjeta");
  return url.toString();
}

export function preservedArrivalUrl(search = typeof window === "undefined" ? "" : window.location.search): string {
  const fromUrl = readUtmFromSearch(search);
  const remembered = hasUtm(fromUrl) ? fromUrl : readRememberedArrivalUtm();
  if (!hasUtm(remembered) || !remembered.utm_source) return CANONICAL_ORIGIN;

  const url = new URL(`${CANONICAL_ORIGIN}/`);
  url.searchParams.set("utm_source", remembered.utm_source);
  if (remembered.utm_medium) url.searchParams.set("utm_medium", remembered.utm_medium);
  if (remembered.utm_campaign) url.searchParams.set("utm_campaign", remembered.utm_campaign);
  return url.toString().replace(/\/\?/, "?");
}
