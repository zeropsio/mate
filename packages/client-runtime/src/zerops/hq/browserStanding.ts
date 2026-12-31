import type { KeptSessionStorage } from "../keptSessions.ts";
import type { DoorBrowser } from "./browserKey.ts";

export const HQ_BROWSERS_KEY = "hq-browsers.v1";
export const BROWSER_SIGNED_OUT = "You signed this browser out from another one.";

const SIGNED_OUT_KEY = "mate-browser-signed-out";

/** Why this browser is signed out, the same in each of its tabs: only one of them hears it from HQ. */
export function signedOutLine(storage: () => KeptSessionStorage) {
  let own = false;
  return {
    read: () => {
      let shared = false;
      try {
        shared = storage().getItem(SIGNED_OUT_KEY) !== null;
      } catch {
        // Without storage only the tab that heard it says it.
      }
      return own || shared ? BROWSER_SIGNED_OUT : undefined;
    },
    keep: (ended: boolean) => {
      own = ended;
      try {
        if (ended) storage().setItem(SIGNED_OUT_KEY, "1");
        else storage().removeItem(SIGNED_OUT_KEY);
      } catch {
        // This tab's own word stays.
      }
    },
  };
}

export interface BrowserStanding {
  readonly id: string;
  readonly known: boolean;
  readonly key: string;
  readonly at: number;
  readonly doubted?: boolean;
  /**
   * When another browser last signed this one out, as HQ said it at this sign-in; "" for never. Another value later means
   * that this page was signed out. Absent: kept by a page from before HQ said it, so the next value is taken as it is.
   */
  readonly signedOutAt?: string;
}

export function browserToCheck(standing: BrowserStanding | null, heldKey?: string | null) {
  if (heldKey && heldKey !== standing?.key) return null;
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
  if (!("key" in entry) || !("at" in entry)) return null;
  const { key, at } = entry;
  if (typeof key !== "string" || !key || typeof at !== "number" || !Number.isFinite(at))
    return null;
  return {
    id,
    known,
    key,
    at,
    ...("doubted" in entry && entry.doubted === true ? { doubted: true } : {}),
    ...("signedOutAt" in entry && typeof entry.signedOutAt === "string"
      ? { signedOutAt: entry.signedOutAt }
      : {}),
  };
}

export function browserStanding(storage: KeptSessionStorage, address: string) {
  let current: BrowserStanding | null = null;
  let seenAt = -Infinity;
  /** A later answer for the same key, another tab's, replaces this one; without storage this page's own stays. */
  const read = () => {
    const kept = readStanding(storage, address);
    if (kept && kept.at > seenAt && (!current || kept.key === current.key)) {
      current = kept;
      seenAt = kept.at;
    }
    return current;
  };
  const save = (value: BrowserStanding | null) => {
    read();
    current = value;
    if (value) seenAt = value.at;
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
    keep: ({ doubted: _doubted, ...value }: BrowserStanding) => save(value),
    forget: () => save(null),
    doubt: () => {
      const current = read();
      if (current) save({ ...current, doubted: true });
    },
  };
}

const DAY_MS = 86_400_000;

const signedOutSince = (standing: BrowserStanding, at: unknown) =>
  standing.signedOutAt !== undefined && standing.signedOutAt !== (typeof at === "string" ? at : "");

export function missingBrowser(
  check: BrowserStanding,
  rows: readonly unknown[],
  key: string | null,
  now: number,
) {
  let known = 0;
  for (const row of rows) {
    if (row !== null && typeof row === "object") {
      if ("id" in row && row.id === check.id)
        return key === check.key &&
          signedOutSince(check, "signedOutAt" in row ? row.signedOutAt : undefined)
          ? "ended"
          : "present";
      if ("known" in row && row.known === false) continue;
    }
    known++;
  }
  return key === check.key && now - check.at < 59 * DAY_MS && known < 100 ? "ended" : "unknown";
}

/**
 * What to send when a sign-in shows that this page had been signed out: the browser HQ made in its place goes, and for
 * the same browser only the session just issued.
 */
export function replacementWithdrawal(
  standing: BrowserStanding | null,
  answer: { readonly session: string; readonly browser?: DoorBrowser },
  key: string | undefined,
  now: number,
  origin: string,
) {
  const id = answer.browser?.id;
  if (
    !standing ||
    standing.key !== key ||
    !id ||
    (standing.id === id
      ? !signedOutSince(standing, answer.browser?.signedOutAt)
      : now - standing.at >= 59 * DAY_MS)
  )
    return null;
  return {
    url:
      origin + (standing.id === id ? "/api/session" : "/api/me/browsers/" + encodeURIComponent(id)),
    init: {
      method: "DELETE",
      headers: { Authorization: "Bearer " + answer.session },
      keepalive: true,
      signal: AbortSignal.timeout(5_000),
    },
  };
}
