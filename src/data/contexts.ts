export type GestureContextId =
  | "ninos"
  | "mayores"
  | "trabajo"
  | "libros"
  | "hobbies"
  | "pareja"
  | "amigos"
  | "familia"
  | "vecinos"
  | "naturaleza"
  | "yo";

export type GestureTag = GestureContextId | "general";

export interface GestureContext {
  id: GestureContextId;
  label: string;
  emoji: string;
}

export const GESTURE_CONTEXTS: GestureContext[] = [
  { id: "ninos", label: "Con niños", emoji: "🧒" },
  { id: "mayores", label: "Con personas mayores", emoji: "🧓" },
  { id: "trabajo", label: "En el trabajo", emoji: "💼" },
  { id: "libros", label: "Libros y lectura", emoji: "📖" },
  { id: "hobbies", label: "Hobbies y creatividad", emoji: "🎨" },
  { id: "pareja", label: "En pareja", emoji: "💞" },
  { id: "amigos", label: "Con amigos", emoji: "🤝" },
  { id: "familia", label: "En familia", emoji: "🏡" },
  { id: "vecinos", label: "Con vecinos y desconocidos", emoji: "👋" },
  { id: "naturaleza", label: "Naturaleza y animales", emoji: "🌿" },
  { id: "yo", label: "Para mí", emoji: "🌙" },
];

const CONTEXT_BY_ID = new Map(GESTURE_CONTEXTS.map((context) => [context.id, context]));

export function isGestureContextId(value: string): value is GestureContextId {
  return CONTEXT_BY_ID.has(value as GestureContextId);
}

export function contextById(id: string): GestureContext | undefined {
  return CONTEXT_BY_ID.get(id as GestureContextId);
}

export function contextLabel(id: string): string {
  return contextById(id)?.label ?? "";
}

export function sanitizeContextIds(values: unknown): GestureContextId[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<GestureContextId>();
  const result: GestureContextId[] = [];
  for (const value of values) {
    if (typeof value !== "string" || !isGestureContextId(value) || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}
