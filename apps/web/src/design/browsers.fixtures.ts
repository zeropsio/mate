import { minutesAgo } from "./time.fixtures";
import type { BrowserPress } from "@t3tools/client-runtime/data";
import type { useBrowsers } from "~/zerops/browsers";

const firstUsedAt = minutesAgo(9000);
const lastUsedAt = minutesAgo(1);
export const question = {
  id: "phone",
  code: "012345",
  name: "Safari on iPhone",
  key: "phone",
  number: "1",
  firstUsedAt,
};
const laptop = {
  id: "laptop",
  name: "Chrome on Mac",
  own: true,
  known: true,
  firstUsedAt,
  lastUsedAt: firstUsedAt,
  signedOutAt: undefined,
};
const phone = {
  id: question.id,
  name: question.name,
  firstUsedAt,
  own: false,
  known: false,
  lastUsedAt,
  signedOutAt: undefined,
};
const done = async () => {};
export const known = {
  claims: "known",
  questions: [question],
  rows: [laptop, phone],
  own: null,
  presses: new Map<string, BrowserPress>(),
  confirm: done,
  end: done,
  said: () => {},
  again: () => {},
  opened: () => {},
  empty: false,
  reading: false,
  failure: null,
} satisfies ReturnType<typeof useBrowsers>;
export const fresh = {
  ...known,
  claims: "new" as const,
  questions: [],
  own: { id: phone.id, code: question.code },
  rows: [
    { ...phone, own: true },
    { ...laptop, own: false },
  ],
};
/** The other browser was signed out from this one, which isn't confirmed. */
export const signedOut = {
  ...fresh,
  rows: [
    { ...phone, own: true },
    { ...laptop, own: false, signedOutAt: minutesAgo(4) },
  ],
};
/** No confirmed browser is left to compare a code in. */
export const alone = { ...fresh, rows: [{ ...phone, own: true }] };
export const unproved = {
  ...known,
  claims: "unread" as const,
  questions: [],
  rows: known.rows.map((row) => ({ ...row, own: false })),
};
export const only = { ...known, rows: [laptop], questions: [] };
export const empty = { ...only, claims: "unread" as const, rows: [], empty: true };
export function pressed(state: BrowserPress["state"], failure: string | null = null): BrowserPress {
  return {
    state,
    act: state === "ending" || state === "ended" || state === "unknown" ? "end" : "confirm",
    name: phone.name,
    failure,
  };
}
