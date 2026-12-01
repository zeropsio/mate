/**
 * What a task's brief shows a person: its words, and its pictures where they stood in them, never
 * their markdown or their labels. A brief as HQ keeps it names its pictures as markdown
 * (`briefParts`), read from HQ as the person; a brief as its Mate's conversation keeps it (a
 * person's Take sends the agent's words, `briefForAgent`) carries them as its message's own
 * pictures, each at its label (`splitPictureText`).
 */
import { splitPictureText } from "@t3tools/shared/composerPictures";
import { briefParts, type TaskPicture } from "@t3tools/shared/taskPictures";

/** A part of a brief as it is drawn: its words, or a row of the pictures that stand there. */
export type TaskBriefPart =
  | { readonly kind: "words"; readonly text: string }
  | {
      readonly kind: "pictures";
      /** Each with its number among the brief's pictures; HQ's picture where the brief names it. */
      readonly pictures: ReadonlyArray<{ readonly n: number; readonly hq: TaskPicture | null }>;
    };

export interface TaskBriefShown {
  /** Where its pictures are read: from HQ, or from its Mate's conversation. */
  readonly from: "hq" | "attached";
  readonly parts: ReadonlyArray<TaskBriefPart>;
}

/** The brief `text` as a person reads it, its message carrying `attached` pictures. */
export function taskBriefShown(text: string, attached: number): TaskBriefShown {
  const named = briefParts(text);
  if (named.some((part) => part.kind === "pictures"))
    return {
      from: "hq",
      parts: named.map((part) =>
        part.kind === "words"
          ? part
          : {
              kind: "pictures",
              pictures: part.pictures.map(({ n, picture }) => ({ n, hq: picture })),
            },
      ),
    };
  const parts: TaskBriefPart[] = [];
  for (const segment of attached === 0
    ? [{ kind: "text" as const, text }]
    : splitPictureText(text, attached)) {
    const last = parts.at(-1);
    if (segment.kind === "text") {
      parts.push({ kind: "words", text: segment.text });
      continue;
    }
    const picture = { n: segment.n, hq: null };
    if (last?.kind === "pictures" && segment.notes.length === 0)
      parts[parts.length - 1] = { kind: "pictures", pictures: [...last.pictures, picture] };
    else parts.push({ kind: "pictures", pictures: [picture] });
    // A picture's notes under it, numbered as its marks are.
    if (segment.notes.length > 0)
      parts.push({
        kind: "words",
        text: segment.notes.map((note, index) => `${String(index + 1)}. ${note}`).join("\n"),
      });
  }
  return { from: "attached", parts };
}
