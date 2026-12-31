import type { BrowserPress } from "@t3tools/client-runtime/data";
import { zeropsGuiBase } from "@t3tools/client-runtime/zerops/gui";
import { askConfirm } from "~/confirmDialog";
import type { useBrowsers } from "~/zerops/browsers";

type Page = ReturnType<typeof useBrowsers>;
export type Reader = Pick<Page, "claims" | "presses" | "confirm" | "end">;
type Row = Page["rows"][number];

/** Sign-outs without an answer, except where the list shows them with their own press. */
export function missingEnds(
  { presses, rows, claims, end }: Pick<Page, "presses" | "rows" | "claims" | "end">,
  inSettings: boolean,
) {
  return [...presses].filter(
    ([id, press]) =>
      press.act === "end" &&
      (press.state === "unknown" || (press.state === "ending" && press.unsure)) &&
      (!inSettings || !end || claims === "unread" || !rows.some((row) => row.id === id)),
  );
}

export function browserRows({
  claims,
  rows,
  questions,
  own,
}: Pick<Page, "claims" | "rows" | "questions" | "own">) {
  const comparable = rows.some((row) => row.known);
  return rows
    .toSorted((a, b) => Date.parse(b.lastUsedAt) - Date.parse(a.lastUsedAt))
    .map((row) => ({
      ...row,
      question: questions.find((q) => q.id === row.id),
      /** Its code to show, where a confirmed browser could compare it. */
      code: row.own && comparable && own?.id === row.id ? own.code : undefined,
      signsOut: claims !== "unread" && !row.signedOutAt,
    }));
}

/** Where the person changes the password a signed-out browser could sign in with again. */
export const passwordPage = () => zeropsGuiBase() + "/settings/security";

export async function askSignOut(row: Row, end: NonNullable<Page["end"]>) {
  if (row.own) {
    const accepted = await askConfirm({
      title: "Sign out this browser?",
      description: "You'll need to sign in again here.",
      confirm: "Sign out",
      tone: "destructive",
    });
    if (!accepted) return;
  }
  await end(row.id);
}

export const browserTitle = (name: string | undefined) => name?.trim() || "A browser we can't name";

export function browserOutcome(press: BrowserPress) {
  const name = browserTitle(press.name);
  const title = name + " is signed out";
  switch (press.state) {
    case "confirmed":
      return { type: "success", title: name + " is confirmed as yours" } as const;
    case "ended":
      if (press.own) return "signOut";
      return {
        type: "warning",
        title,
        description:
          "If it wasn't you, somebody knows your password. Change it at Zerops, or they can sign in again.",
        timeout: 0,
      } as const;
    case "gone":
      return { type: "info", title, description: press.failure, timeout: 0 } as const;
    default:
      return null;
  }
}

export function comparePresses(
  question: Page["questions"][number],
  { confirm, end }: Pick<Reader, "confirm" | "end">,
) {
  return {
    confirm: () => void confirm?.(question),
    end: () => void end?.(question.id),
  };
}
