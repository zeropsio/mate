/**
 * What a user message asks — the one reading of a message's text that a thread
 * title, the sidebar's "last ask" and the composer's recall all share, on the
 * server and in every client.
 *
 * Not every user message is an ask. A slash command (`/compact`,
 * `/model opus`) is an instruction to the agent's harness, and the
 * usage-limit resume prompt, a crew task card and a crew run's report are sent by the server,
 * not the person: none of them titles a thread or becomes the last ask. A message that carries only
 * attachments asks by its attachments, whatever placeholder text the client
 * put in front of them for the agent.
 */
import { oneOrMany, listWords } from "./listWords.ts";
import type { CrewLandedPlace } from "@t3tools/contracts";

import { messagePictures, pictureWords } from "./composerPictures.ts";
import { messagePreviewText } from "./messagePreview.ts";

/**
 * Text the web client sends in place of an empty prompt when a message carries
 * only attachments: the agent needs words to answer. A title or a preview
 * reads the attachments instead (see {@link userAskOf}).
 */
export const IMAGE_ONLY_BOOTSTRAP_PROMPT =
  "[User attached one or more images without additional text. Respond using the conversation context and the attached image(s).]";

/**
 * The message the server sends — never the person — when a usage limit that
 * paused a thread resets and the thread resumes by itself
 * (`OrchestrationThreadShell.usagePause.autoResume`). It is stored as a user
 * message because a provider turn starts from one; a client recognises it with
 * {@link isUsageLimitResumePrompt} and renders it as an event, not as the
 * person's bubble.
 */
export const USAGE_LIMIT_RESUME_PROMPT =
  "[The usage limit has reset. Continue the work that was paused, and answer anything that arrived while you waited.]";

/**
 * What the agent hears in front of the person's words on a Put on board: the person asks to put
 * them on the Board (zcp's rule proposes asked work only then), so it proposes them as one
 * self-contained task through its tool and leaves the work to whoever takes it. Within the 240
 * characters a context line holds, so it goes whole.
 */
export const PUT_ON_BOARD_NOTE =
  "The person asks to put this on the Board: propose it with zerops_board_propose as one task anyone can act on without this chat, its brief in the proposal alone (its card shows it). Say so in one sentence, and do not start it.";

/** The ask sent by setup on the person's behalf. */
export const MATE_STAND_UP_MESSAGE = "Stand up development of the project.";

/** The fixed words that open a stand-up's paragraph of unset variables ({@link mateStandUpAsk}). */
const UNSET_OPENER = "These project variables are declared but not set:";

/**
 * The stand-up ask the server sends: {@link MATE_STAND_UP_MESSAGE}, then, where the Mate's birth did
 * not write project variables its tier declares (HQ's `standupUnset`), a paragraph naming them for
 * the agent to ask the person for or set.
 */
export function mateStandUpAsk(unset: ReadonlyArray<string>): string {
  if (unset.length === 0) return MATE_STAND_UP_MESSAGE;
  return `${MATE_STAND_UP_MESSAGE}\n\n${UNSET_OPENER} ${unset.join(", ")}. Ask the person for them, or set them.`;
}

/**
 * Whether text is a stand-up ask ({@link mateStandUpAsk}): the sentence alone, or followed by its
 * paragraph, folded into one line by a preview or not. A person's words after the sentence are not.
 */
export function isMateStandUpAsk(text: string): boolean {
  const ask = text.trim();
  if (ask === MATE_STAND_UP_MESSAGE) return true;
  const rest = ask.slice(MATE_STAND_UP_MESSAGE.length);
  return (
    ask.startsWith(MATE_STAND_UP_MESSAGE) &&
    /^\s/.test(rest) &&
    rest.trimStart().startsWith(UNSET_OPENER)
  );
}

/**
 * The first line of a crew task card: the task the server hands a crewmate
 * (`OrchestrationThreadShell.crew`), written into its thread as a user message
 * because a provider turn starts from one. The card's lines follow it. A
 * client recognises a card with {@link isCrewCard} and renders it as an event,
 * never as the person's bubble. Nothing but this module spells the opener.
 */
export const CREW_CARD_OPENER = "[Crew task card]";

/**
 * The first line of a crew run's report: what the crew tells the Mate's conversation whose crew
 * run card started a run, once that run ends, written as a user message because a provider turn
 * starts from one. The report's words follow it. A client recognises it with
 * {@link isCrewReport} and renders it as the crew's event, never as the person's bubble. Nothing
 * but this module spells the opener.
 */
export const CREW_REPORT_OPENER = "[Crew report]";

/** The effort prefix `applyClaudePromptEffortPrefix` puts in front of the person's text. */
const EFFORT_PREFIX = "Ultrathink:";

const CONTEXT_BLOCK = /<(terminal|data|design)_context>\n([\s\S]*?)\n<\/\1_context>/gu;
const CONTEXT_HEADER = /^- (.+):$/gmu;
const slug = (label: string) => label.trim().toLowerCase().replace(/\s+/gu, "-");

/** What the web's composer writes in the words for a context whose block has this header. */
const contextMention = (header: string): string => {
  const token = /\(@([^\s()]+)\)$/u.exec(header);
  if (token !== null) return `@${token[1]}`;
  const lines = /^(.*) lines? (\d+(?:-\d+)?)$/u.exec(header);
  return lines === null ? `@${slug(header)}` : `@${slug(lines[1]!)}:${lines[2]}`;
};

/**
 * A message's words as every sending of it has them. A selection taken from a terminal, a table or a
 * design stands for one visit of the page (its block, its mention), and the effort prefix goes by
 * what is picked at the time: neither is counted, nor the blanks they leave.
 */
export function keptWords(text: string): string {
  const mentions: string[] = [];
  let words = text.replace(CONTEXT_BLOCK, (_, _kind, body: string) => {
    for (const [, header] of body.matchAll(CONTEXT_HEADER)) mentions.push(contextMention(header!));
    return "";
  });
  for (const mention of mentions) words = words.replace(mention, () => "");
  words = words.trim();
  if (words.startsWith(EFFORT_PREFIX)) words = words.slice(EFFORT_PREFIX.length);
  return words.replace(/\s+/gu, " ").trim();
}

/**
 * `/name`, optionally followed by arguments. Command names come from arbitrary
 * file names (`/deploy.prod`, `/plugin:skill`), so any first token without a
 * second slash is one; an absolute path (`/home/theo/app.ts`) is not.
 */
const SLASH_COMMAND = /^\/[^\s/]+(?:\s|$)/u;

export function isSlashCommand(text: string): boolean {
  return SLASH_COMMAND.test(text.trim());
}

/** A harness compaction maintains context; it does not continue the interrupted task. */
export function isCompactCommandMessage(message: {
  readonly role: string;
  readonly text: string;
  readonly attachments?: ReadonlyArray<unknown> | undefined;
}): boolean {
  return (
    message.role === "user" &&
    (message.attachments?.length ?? 0) === 0 &&
    message.text.trim().toLowerCase() === "/compact"
  );
}

export function isUsageLimitResumePrompt(text: string): boolean {
  return text.trim() === USAGE_LIMIT_RESUME_PROMPT;
}

export function isCrewCard(text: string): boolean {
  return text.trimStart().startsWith(CREW_CARD_OPENER);
}

export function isCrewReport(text: string): boolean {
  return text.trimStart().startsWith(CREW_REPORT_OPENER);
}

export type UserAsk =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "attachments"; readonly images: number; readonly files: number };

export interface UserAskSource {
  readonly text: string;
  /** The engine's typed crew card a message opens its run with: the crew wrote it, not the person. */
  readonly crewCard?: unknown;
  /** A picture's kept original is told apart from a file by its type (`@t3tools/shared/composerPictures`). */
  readonly attachments?:
    | ReadonlyArray<{ readonly type: string; readonly mimeType?: string | undefined }>
    | undefined;
}

/**
 * The ask a user message makes, or null when it asks nothing: a slash command,
 * the server's resume prompt, crew task card or crew report, or no words and no
 * attachments. Words win over attachments; the effort prefix is not part of
 * what the person typed.
 */
export function userAskOf(message: UserAskSource): UserAsk | null {
  if (message.crewCard !== undefined) return null;
  const trimmed = message.text.trim();
  if (
    isSlashCommand(trimmed) ||
    isUsageLimitResumePrompt(trimmed) ||
    isCrewCard(trimmed) ||
    isCrewReport(trimmed)
  ) {
    return null;
  }
  const attachments = message.attachments ?? [];
  const images = attachments.filter((attachment) => attachment.type === "image").length;
  // A picture's kept original goes with its picture: one picture, not a file.
  const originals = messagePictures(
    trimmed,
    attachments.map((attachment) => ({
      type: attachment.type,
      mimeType: attachment.mimeType ?? "",
    })),
  ).filter((picture) => picture.original !== null).length;
  const files = attachments.length - images - originals;
  // A picture's or a file's label is not something the person wrote; a picture's notes are.
  const words = pictureWords(
    trimmed.startsWith(EFFORT_PREFIX) ? trimmed.slice(EFFORT_PREFIX.length).trim() : trimmed,
    images,
    files,
  );
  if (words.length > 0 && words !== IMAGE_ONLY_BOOTSTRAP_PROMPT) {
    return { kind: "text", text: words };
  }
  if (attachments.length === 0) return null;
  return { kind: "attachments", images, files };
}

/** "1 image", "3 images", "2 files", "1 image and 2 files". */
export function attachmentsLabel(counts: {
  readonly images: number;
  readonly files: number;
}): string {
  const parts = [
    ...(counts.images > 0 ? [countLabel(counts.images, "image")] : []),
    ...(counts.files > 0 ? [countLabel(counts.files, "file")] : []),
  ];
  return listWords(parts);
}

function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${oneOrMany(count, "", "s")}`;
}

/**
 * A user message as a list row quotes it (`messagePreviewText`), attachments
 * as their count, or null when the message asks nothing a row could quote.
 */
export function userAskPreviewText(message: UserAskSource): string | null {
  const ask = userAskOf(message);
  if (ask === null) return null;
  return ask.kind === "text" ? messagePreviewText(ask.text) : attachmentsLabel(ask);
}

/*
 * Where each landing of a crew run that did not finish stands, in the words the run's report says
 * it to the Mate (the server's text) and its card says it to the person: one source, so the two
 * never tell different places.
 */
/** Where landings stand, and what takes them on from there; the landings' titles in the order met. */
export interface CrewLandedGroup {
  /** "Landed in Draft #3 (branch first-page)"; "Landed" for a place this build cannot name. */
  readonly heading: string;
  /** What comes of them next, where something does; `null` for none. */
  readonly next: string | null;
  readonly tasks: ReadonlyArray<string>;
}

const placeWords = (place: CrewLandedPlace): Pick<CrewLandedGroup, "heading" | "next"> => {
  switch (place.kind) {
    case "draft":
      return { heading: `Landed in Draft #${place.number} (branch ${place.branch})`, next: null };
    case "copy":
      return {
        heading: `Landed only on ${place.copy}'s copy, not in Draft #${place.number} yet`,
        next: "the crew's next run in it takes it there",
      };
    case "tree":
      return {
        heading:
          place.host === null
            ? "Landed in the Mate's code"
            : `Landed in ${place.host}'s tree${place.branch === null ? "" : ` on branch ${place.branch}`}`,
        next: null,
      };
    case "unknown":
      return { heading: "Landed", next: null };
  }
};

/** Landings grouped by where they stand, each place in the order it is first met. */
export const crewLandedGroups = (
  places: ReadonlyArray<{ readonly task: string; readonly place: CrewLandedPlace }>,
): ReadonlyArray<CrewLandedGroup> => {
  const groups = new Map<string, { words: ReturnType<typeof placeWords>; tasks: Array<string> }>();
  for (const { task, place } of places) {
    const words = placeWords(place);
    const key = `${words.heading}\n${words.next ?? ""}`;
    const group = groups.get(key);
    if (group === undefined) groups.set(key, { words, tasks: [task] });
    else group.tasks.push(task);
  }
  return [...groups.values()].map(({ words, tasks }) => ({ ...words, tasks }));
};
