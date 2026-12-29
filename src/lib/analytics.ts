import { track as trackVercel } from "@vercel/analytics";
import { insertTelemetryRow, isStandaloneDisplay, sanitizeEventName, sanitizeProps } from "./telemetry";

export function track(eventName: string, properties?: Record<string, string | number | boolean | null>): void {
  trackVercel(eventName, properties);

  const name = sanitizeEventName(eventName);
  if (!name) return;

  void insertTelemetryRow("usage_events", {
    event_name: name,
    props: sanitizeProps(properties ?? {}),
    standalone: isStandaloneDisplay(),
  });
}
