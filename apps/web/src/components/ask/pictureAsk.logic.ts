/**
 * A picture a Mate asks the person for, set up in its answer as a `picture-ask` fence: one to make
 * from words, pictures to edit, or a design. The conversation draws it as an ask. A person with
 * Adobe Express opens it there already set up (the prompt, the shape, a picture to match or start
 * from, the editing tool, a template search); anyone can answer with their own picture. What comes
 * back is the person's next message, its pictures named for the ask and the step they answer, so
 * the card reads its progress from the conversation itself.
 */
import { agentCard, PICTURE_TOOLS, type PictureAsk } from "@t3tools/shared/agentCards";
import { oneOrMany } from "@t3tools/shared/listWords";
import { type ChatImageAttachment, type ChatMessage, isImageAttachment } from "~/types";

/** How many presses the ask takes: one per picture to edit, else one. */
export function pictureAskSteps(ask: PictureAsk): number {
  return ask.kind === "edit" ? ask.pictures.length : 1;
}

/** The picture a step starts from, if it starts from one. */
export function pictureAskSource(ask: PictureAsk, step: number): string | undefined {
  switch (ask.kind) {
    case "generate":
      return ask.styleLike;
    case "edit":
      return ask.pictures[step];
    case "design":
      return ask.startWith;
  }
}

export const fileNameOf = (path: string) => path.split(/[\\/]/u).findLast(Boolean) ?? path;

const ANSWER = /^ask-([a-z0-9]+)-(\d+)-/u;

/** A picture's name as it answers a step: the ask and the step lead, then its own name. */
export function pictureAnswerName(key: string, step: number, name: string): string {
  return `ask-${key}-${step}-${name}`;
}

/** The ask and step a picture's name answers, or `null` for any other picture. */
function pictureAnswerOf(name: string): { readonly key: string; readonly step: number } | null {
  const match = ANSWER.exec(name);
  return match === null ? null : { key: match[1]!, step: Number(match[2]) };
}

/** Where the answer came from, for the words the Mate is sent. */
type PictureAnswerSource =
  | { readonly kind: "express"; readonly prompt: string | undefined }
  | { readonly kind: "upload" };

/**
 * The words sent with an answer's picture, which the person's message shows as theirs: what it is
 * and what it came from, in their words. Where it goes and which file it replaces are the Mate's
 * own ask, which the picture's name points to (`pictureAnswerName`).
 */
export function pictureAnswerWords(
  ask: PictureAsk,
  step: number,
  source: PictureAnswerSource,
): string {
  const from = source.kind === "express" ? " from Adobe Express" : "";
  switch (ask.kind) {
    case "generate": {
      const prompt =
        source.kind === "express" && source.prompt !== undefined && source.prompt !== ask.prompt
          ? ` I changed the prompt to: ${source.prompt}`
          : "";
      return `Here's the picture for “${ask.title}”${from}.${prompt}`;
    }
    case "edit": {
      const picture = ask.pictures[step] ?? "";
      const count = oneOrMany(ask.pictures.length, "", ` (${step + 1} of ${ask.pictures.length})`);
      return `Here's ${fileNameOf(picture)}${from}, edited: ${PICTURE_TOOLS[ask.tool].toLowerCase()}${count}.`;
    }
    case "design":
      return `Here's the design for “${ask.title}”${from}.`;
  }
}

/**
 * What the person sent for a step, as their message carries it: the picture, which the card draws
 * as the conversation draws its attached pictures, from the Mate's own store; none for a file that
 * is no picture, which still answers its step.
 */
export interface PictureAnswer {
  readonly picture: ChatImageAttachment | undefined;
}

interface StepAnswer extends PictureAnswer {
  readonly key: string;
  readonly step: number;
}

// A conversation's messages keep their identity until they change: only a changed one is read again.
const read = new WeakMap<ChatMessage, ReadonlyArray<StepAnswer>>();

/** What each ask has had answered in a conversation, step by step: the pictures the person sent. */
export function pictureAnswersOf(
  messages: ReadonlyArray<ChatMessage>,
): ReadonlyMap<string, ReadonlyMap<number, PictureAnswer>> {
  const answers = new Map<string, Map<number, PictureAnswer>>();
  for (const message of messages) {
    if (message.role !== "user") continue;
    let answered = read.get(message);
    if (answered === undefined) {
      answered = (message.attachments ?? []).flatMap((attachment): StepAnswer[] => {
        const answer = pictureAnswerOf(attachment.name);
        if (answer === null) return [];
        // A message read back carries no address of its own: a picture is known by its type.
        return [{ ...answer, picture: isImageAttachment(attachment) ? attachment : undefined }];
      });
      read.set(message, answered);
    }
    for (const { key, step, ...answer } of answered) {
      const steps = answers.get(key) ?? new Map<number, PictureAnswer>();
      steps.set(step, answer);
      answers.set(key, steps);
    }
  }
  return answers;
}

const FENCE = /```picture-ask[^\n]*\n([\s\S]*?)```/gu;
const asked = new WeakMap<ChatMessage, ReadonlyArray<string>>();

/** The asks a Mate's message sets up, by key. */
function asksIn(message: ChatMessage): ReadonlyArray<string> {
  let keys = asked.get(message);
  if (keys === undefined) {
    keys = [...message.text.matchAll(FENCE)].flatMap((match) => {
      const ask = agentCard("picture-ask", match[1] ?? "");
      return ask === null ? [] : [ask.key];
    });
    asked.set(message, keys);
  }
  return keys;
}

/**
 * The asks the person moved past: they wrote something that answers none of an ask's pictures
 * while it was still open. Such an ask offers nothing more; answering a picture keeps it open.
 */
export function pictureAsksPassed(messages: ReadonlyArray<ChatMessage>): ReadonlySet<string> {
  const passed = new Set<string>();
  const open = new Set<string>();
  for (const message of messages) {
    if (message.role === "assistant") {
      for (const key of asksIn(message)) open.add(key);
      continue;
    }
    if (message.role !== "user" || open.size === 0) continue;
    const answering = new Set(
      (message.attachments ?? []).flatMap((attachment) => {
        const answer = pictureAnswerOf(attachment.name);
        return answer === null ? [] : [answer.key];
      }),
    );
    for (const key of open) {
      if (answering.has(key)) continue;
      passed.add(key);
      open.delete(key);
    }
  }
  return passed;
}
