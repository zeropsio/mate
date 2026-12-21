/**
 * A message the Mate sent another Mate of its person (`zerops_message_mate`), as its call's result
 * says it: one text block holding `{ message: { id, chainId, hop, to, delivery }, note }`, the way
 * the proposal tools hand theirs. A refusal is an error result in plain words and reads as none:
 * its call is an ordinary failed call.
 *
 * @module zerops/model/mateMessage
 */
import { mateMessageNamesOf } from "@t3tools/contracts";
import { listWords } from "@t3tools/shared/listWords";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/** The tool a Mate messages another of its person's Mates with. */
const MATE_MESSAGE_TOOL = "zerops_message_mate";

const Sent = Schema.Struct({
  id: Schema.String.check(Schema.isMinLength(1)),
  to: Schema.Struct({
    projectId: Schema.String,
    projectName: Schema.String,
    mateName: Schema.String,
  }),
  delivery: Schema.String,
  words: Schema.optionalKey(Schema.String),
});

const decodeSent = Schema.decodeUnknownOption(Schema.Struct({ message: Sent }));
const decodeSentValue = Schema.decodeUnknownOption(Sent);

/** A message the Mate sent: HQ's id for it and the Mate it went to, as HQ named them. */
export interface MateMessageSent {
  readonly id: string;
  readonly to: {
    readonly projectId: string;
    readonly projectName: string;
    readonly mateName: string;
  };
  /** When the asked Mate gets it: `now`, `on-wake`, `on-sign-in`, `on-update`. */
  readonly delivery: string;
  /** What it asked, from the call's input (`mateMessageWordsOf`); absent where none is read. */
  readonly words?: string;
}

/**
 * What a `zerops_message_mate` call asked, from its input (`<tool>: {"to":…,"words":…}`). An input
 * cut short still gives the words it holds; none where it names no words.
 */
export function mateMessageWordsOf(input: string | undefined): string | undefined {
  const quoted = input === undefined ? null : /"words"\s*:\s*"((?:[^"\\]|\\.)*)/u.exec(input);
  if (quoted === null) return undefined;
  // An escape the cut left half-written is dropped, never shown as a backslash.
  const whole = quoted[1]!.replace(/\\(?:u[0-9a-fA-F]{0,3})?$/u, "");
  try {
    const words = JSON.parse(`"${whole}"`) as unknown;
    return typeof words === "string" && words.trim() !== "" ? words : undefined;
  } catch {
    return undefined;
  }
}

/** The message a `zerops_message_mate` result says was sent; none for any other result. */
export function readMateMessageSent(
  toolName: string | undefined,
  resultText: string | undefined,
): MateMessageSent | undefined {
  // An MCP name's server part may hold underscores itself: stripped as every call's name is.
  if (
    toolName?.replace(/^mcp__[^_]+(?:_[^_]+)*?__/u, "") !== MATE_MESSAGE_TOOL ||
    resultText === undefined
  )
    return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(resultText);
  } catch {
    return undefined;
  }
  return Option.getOrUndefined(Option.map(decodeSent(parsed), (document) => document.message));
}

/**
 * The sent message a call's activity carries (`data.mateMessageSent`, the engine projection's, its
 * project named from the person's navigation); none on any other call.
 */
export function readMateMessageSentData(payload: unknown): MateMessageSent | undefined {
  if (typeof payload !== "object" || payload === null || !("data" in payload)) return undefined;
  const data = payload.data;
  if (typeof data !== "object" || data === null || !("mateMessageSent" in data)) return undefined;
  return Option.getOrUndefined(decodeSentValue(data.mateMessageSent));
}

/**
 * The Mate a message went to, by its own name: HQ's one name split where the menu named neither
 * (`mateMessageNamesOf`), its project's where HQ holds no Mate's.
 */
export const sentToName = (sent: MateMessageSent): string => {
  const { mate, project } = mateMessageNamesOf(sent.to);
  return mate || project || "another Mate";
};

/** The call's line: "Asked Fen (Acme Docs)". */
export function mateMessageAskedLine(sent: MateMessageSent): string {
  const name = sentToName(sent);
  const { project } = mateMessageNamesOf(sent.to);
  return project === "" || project === name ? `Asked ${name}` : `Asked ${name} (${project})`;
}

/**
 * The Mate a waiting ask goes to, by the name zcp gives it ("Billing - Vera"): its own name and its
 * project's, as the menu says them ("Billing · Vera"); the project "" where the name holds none.
 */
export function askedMateNames(to: { readonly mateName: string }): {
  readonly mate: string;
  readonly project: string;
} {
  return mateMessageNamesOf({ mateName: to.mateName, projectName: "" });
}

/** The line at a conversation's end while an answer is awaited: "Waiting for Fen's answer". */
export function mateAnswerWaitLine(names: ReadonlyArray<string>): string {
  const unique = [...new Set(names)];
  if (unique.length <= 1) return `Waiting for ${unique[0] ?? "another Mate"}'s answer`;
  return `Waiting for answers from ${listWords(unique)}`;
}
