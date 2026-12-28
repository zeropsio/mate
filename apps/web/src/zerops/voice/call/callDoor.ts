/**
 * The one way out of a call to OpenAI: the event line, and what the Mate builds the session
 * from. Everything that is told goes through `told`, so no credential leaves and nothing is longer
 * than it may be. The line itself is held here alone: nobody else can send on it.
 * What a message says in its own words may still name a secret the mask does not know: a stated limit,
 * told where a key is typed and on the Voice pages. Variables, files, terminal output and tool results are
 * no such text and never come here.
 */
import {
  VOICE_CALL_FACT_MAX_CHARS,
  VOICE_NAME_MAX_CHARS,
  type VoiceCallSessionInput,
  type VoiceLanguage,
} from "@t3tools/contracts";
import { maskSecrets } from "@t3tools/shared/messagePreview";

import { spokenNames } from "~/zerops/voice/spokenNames";

import type { Here } from "./callEngine";
import { hereOf, type WorkNow } from "./callWork";

type Json = Readonly<Record<string, unknown>>;

/** The most one text on the line may hold: a whole result with the words around it. */
const TOLD_MOST_CHARS = 4_000;
const MESSAGES_TOLD = 4;
/** The protocol's own words, never a person's or the Mate's. */
const PROTOCOL = new Set(["type", "event_id", "call_id", "role", "delegation_id"]);

/** Every text in it, however deep: masked whole first, then cut. */
function told<T>(value: T, most: number): T;
function told(value: unknown, most: number): unknown {
  if (typeof value === "string") return maskSecrets(value).slice(0, most);
  if (Array.isArray(value)) return value.map((each) => told(each, most));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, told(each, most)]));
}

/** An event as it leaves. What a function gave is masked text by text before it becomes one. */
const toldEvent = (event: unknown): unknown => {
  if (Array.isArray(event)) return event.map(toldEvent);
  if (typeof event !== "object" || event === null) return told(event, TOLD_MOST_CHARS);
  return Object.fromEntries(
    Object.entries(event).map(([key, each]: readonly [string, unknown]) => [
      key,
      PROTOCOL.has(key)
        ? each
        : key === "output"
          ? JSON.stringify(told(each, TOLD_MOST_CHARS))
          : toldEvent(each),
    ]),
  );
};

/** The line of events beside the voices, closed to everything but `post`. */
export function openDoor(peer: Pick<RTCPeerConnection, "createDataChannel">) {
  const wire = peer.createDataChannel("oai-events");
  const waiting: string[] = [];
  const send = (raw: string): boolean => {
    try {
      wire.send(raw);
      return true;
    } catch (cause) {
      // It broke under the send: its own `close` says so, and the call's end goes on.
      console.warn("The call's line did not take an event.", cause);
      return false;
    }
  };
  wire.addEventListener("open", () => {
    for (const raw of waiting.splice(0)) send(raw);
  });
  return {
    /** Whether the line took it, or will once it opens. */
    post: (event: Json): boolean => {
      const raw = JSON.stringify(toldEvent(event));
      if (wire.readyState === "open") return send(raw);
      if (wire.readyState !== "connecting") return false;
      waiting.push(raw);
      return true;
    },
    isOpen: () => wire.readyState === "open",
    listen: (hears: (raw: string) => void, closed: () => void) => {
      wire.addEventListener("message", ({ data }) => hears(String(data)));
      wire.addEventListener("close", closed);
    },
  };
}

/** Who is on the call and what may be named on it. */
export interface CallWho {
  /** What the person speaks. */
  readonly language: VoiceLanguage;
  readonly mateName: string;
  readonly personName: string | undefined;
  readonly projectName: string | undefined;
  /** The names known here, the likeliest first. */
  readonly known: ReadonlyArray<string | null | undefined>;
  /** The page can show a version or a page of its panel beside the conversation. */
  readonly shows: boolean;
  /** The page tells what stands around the call as it changes. */
  readonly pictures: boolean;
}

const factsOf = (here: Here): Pick<VoiceCallSessionInput, "work" | "lastResult" | "waits"> => {
  const { question } = here;
  const waits =
    question === null ? here.needs_press : [question.text, ...question.choices].join(" / ");
  const work = [here.work, here.last_remark].filter((part) => part !== null);
  return {
    ...(here.work === "resting" ? {} : { work: work.join("; ") }),
    ...(here.last_result === null ? {} : { lastResult: here.last_result }),
    ...(waits === null ? {} : { waits }),
  };
};

/** The page had not read the work in time: it is not told as resting. */
const NOT_READ = "not read yet";

/** What the session is built from; `work` is absent where the page had not read it in time. */
export function openingOf(
  { language, mateName, personName, projectName, known, shows, pictures }: CallWho,
  work: WorkNow | undefined,
  now: number,
): VoiceCallSessionInput {
  const said = work?.messages.filter(({ closed }) => closed) ?? [];
  const names = {
    mateName,
    ...(personName === undefined ? {} : { personName }),
    ...(projectName === undefined ? {} : { projectName }),
    names: spokenNames({ first: known, messages: said.map(({ text }) => text) }),
  };
  const facts = {
    ...(work === undefined
      ? { work: NOT_READ, lastResult: NOT_READ, waits: NOT_READ }
      : factsOf(hereOf(work, now))),
    messages: said.slice(-MESSAGES_TOLD).map(({ by, text }) => ({ by, text: text.trim() })),
  };
  return {
    language,
    ...(shows ? { shows } : {}),
    ...(pictures ? { pictures } : {}),
    ...told(names, VOICE_NAME_MAX_CHARS),
    ...told(facts, VOICE_CALL_FACT_MAX_CHARS),
  };
}
