import { minutesAgo } from "./time.fixtures";
import { browserView, type BrowserPress } from "@t3tools/client-runtime/data";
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
  code: undefined,
  firstUsedAt,
  lastUsedAt: firstUsedAt,
};
const phone = { ...question, own: false, known: false, lastUsedAt };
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
  hasNotices: true,
  reading: false,
  failure: null,
} satisfies ReturnType<typeof useBrowsers>;
export const fresh = {
  ...known,
  claims: "new" as const,
  questions: [],
  own: { id: phone.id, code: phone.code },
  rows: [
    { ...phone, own: true },
    { ...laptop, own: false },
  ],
};
export const unproved = {
  ...known,
  claims: "unread" as const,
  questions: [],
  rows: known.rows.map((row) => ({ ...row, own: false })),
};
export const only = { ...known, rows: [laptop], questions: [], hasNotices: false };
export const empty = { ...only, ...browserView({ known: false, browsers: [] }, [], null) };
export function pressed(state: BrowserPress["state"], failure: string | null = null): BrowserPress {
  return {
    state,
    act: state === "ending" || state === "ended" || state === "unknown" ? "end" : "confirm",
    name: phone.name,
    failure,
  };
}
