import type { ComputerView } from "@t3tools/client-runtime/zerops/computers";
import type { BrowserPress } from "@t3tools/client-runtime/data";
import { askConfirm } from "~/confirmDialog";
import type { useBellDevices } from "~/zerops/bellSettings";
import type { useBrowsers } from "~/zerops/browsers";

type Page = ReturnType<typeof useBrowsers>;
export type Reader = Pick<Page, "claims" | "questions" | "own" | "presses" | "confirm" | "end">;
type Row = Page["rows"][number];
export type Here = ReturnType<typeof useBellDevices>["here"];

export function browserNotices(
  { questions, own }: Pick<Reader, "questions" | "own">,
  inSettings: boolean,
  closed: string | null,
) {
  if (inSettings) return { questions: [], own: null };
  return { questions, own: own?.id === closed ? null : own };
}

export function missingEnds({
  presses,
  questions,
  rows,
}: Pick<Page, "presses" | "questions" | "rows">) {
  return [...presses].filter(
    ([id, press]) =>
      press.act === "end" &&
      (press.state === "unknown" || (press.state === "ending" && press.unsure)) &&
      !questions.some((q) => q.id === id) &&
      !rows.some((row) => row.id === id && row.known),
  );
}

export function browserRows({
  claims,
  rows,
  questions,
}: Pick<Page, "claims" | "rows" | "questions">) {
  const known = claims === "known";
  const only = rows.filter((row) => row.known).length === 1;
  return rows
    .toSorted((a, b) => Date.parse(b.lastUsedAt) - Date.parse(a.lastUsedAt))
    .map((row) => {
      const question = questions.find((q) => q.id === row.id);
      const action = !known ? null : row.known ? "take" : question ? "compare" : null;
      return { ...row, question, action, only };
    });
}

export async function takeOut(row: Row, only: boolean, end: NonNullable<Page["end"]>) {
  if (row.own) {
    const accepted = await askConfirm({
      title: "Take out this browser?",
      description:
        "You will be signed out here." +
        (only ? " It comes back as known when you sign in again." : ""),
      confirm: "Take out",
      tone: "destructive",
    });
    if (!accepted) return;
  }
  await end(row.id);
}

export const browserName = (name: string | undefined) => name?.trim() || "A browser we can't name";

export function browserOutcome(press: BrowserPress, own: boolean, mates: readonly string[]) {
  const name = browserName(press.name);
  const title = name + " is signed out here";
  switch (press.state) {
    case "confirmed":
      return {
        type: "success",
        title: name + " can give " + (mates.length === 1 ? mates[0] : "your Mates") + " work",
      } as const;
    case "ended":
      if (own) return "signOut";
      return {
        type: "warning",
        title,
        description: "Change your password at Zerops, it could sign in again.",
        timeout: 0,
      } as const;
    case "gone":
      return { type: "info", title, description: press.failure, timeout: 0 } as const;
    default:
      return null;
  }
}

export function canOfferBell(
  computers: readonly Pick<ComputerView, "presence">[],
  closed: boolean,
) {
  return !closed && computers.some((one) => one.presence === "here");
}

export function offersBell(here: Here, asked = false) {
  return (
    here !== null &&
    here.lone &&
    !here.on &&
    ((!here.disabled && here.blocked === null) ||
      (asked && (here.blocked !== null || here.failure !== null)))
  );
}

export const COMPARE_WORDS =
  "If it's you, it shows the same code. If the codes differ, press Not me.";

export function ownWords(windowOnly: boolean) {
  return (
    "Your other browsers show the same code. Confirm it there." +
    (windowOnly ? " This window forgets who you are, so it counts as new each time." : "")
  );
}

export function comparison(
  question: Reader["questions"][number],
  { confirm, end }: Pick<Reader, "confirm" | "end">,
) {
  return {
    confirm: () => void confirm?.(question),
    end: () => void end?.(question.id),
  };
}
