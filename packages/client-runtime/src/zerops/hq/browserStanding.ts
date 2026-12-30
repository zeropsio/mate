import type { KeptSessionStorage } from "../keptSessions.ts";

export const HQ_BROWSERS_KEY = "hq-browsers.v1";
export const BROWSER_SIGNED_OUT = "This browser was signed out from another one.";

export interface BrowserStanding {
  readonly id: string;
  readonly known: boolean;
  readonly doubted?: boolean;
}

export function browserToCheck(standing: BrowserStanding | null) {
  return standing && (!standing.known || standing.doubted) ? standing : null;
}

function load(storage: Pick<KeptSessionStorage, "getItem">): Record<string, unknown> {
  try {
    const raw: unknown = JSON.parse(storage.getItem(HQ_BROWSERS_KEY) ?? "null");
    if (raw && typeof raw === "object" && !Array.isArray(raw))
      return raw as Record<string, unknown>;
  } catch {
    // Storage can be unavailable even while the account is open.
  }
  return {};
}

export function readStanding(
  storage: Pick<KeptSessionStorage, "getItem">,
  address: string,
): BrowserStanding | null {
  const entry = load(storage)[address];
  if (!entry || typeof entry !== "object" || !("id" in entry) || !("known" in entry)) return null;
  const { id, known } = entry;
  if (typeof id !== "string" || !id || typeof known !== "boolean") return null;
  return { id, known, ...("doubted" in entry && entry.doubted === true ? { doubted: true } : {}) };
}

export function browserStanding(storage: KeptSessionStorage, address: string) {
  const read = () => readStanding(storage, address);
  const save = (value: BrowserStanding | null) => {
    const entries = load(storage);
    if (value === null) delete entries[address];
    else entries[address] = value;
    try {
      if (Object.keys(entries).length) storage.setItem(HQ_BROWSERS_KEY, JSON.stringify(entries));
      else storage.removeItem(HQ_BROWSERS_KEY);
    } catch {
      // The session still works without storage.
    }
  };
  return {
    read,
    keep: ({ id, known }: BrowserStanding) => save({ id, known }),
    forget: () => save(null),
    doubt: () => {
      const current = read();
      if (current) save({ ...current, doubted: true });
    },
  };
}
