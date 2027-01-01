/** A work state's example with what HQ offers and says of it, as the card and the sheet read it. */
import { DateTime } from "effect";
import { handOffers, now } from "@t3tools/shared/__fixtures__/changeOffers";
import type { HqChangePress } from "@t3tools/shared/hqChanges";
import type { Says } from "@t3tools/shared/says";

import { checkWords } from "../checkWords.ts";
import type { ProcessAccept, WorkProcess } from "../processSteps.ts";
import { changePressWords } from "../../applicationLadder.ts";
import { wordsOfChange } from "../../changeWords.ts";
import { HQ_SAYS } from "../../standingLiterals.ts";

export type ExampleWork = WorkProcess & {
  readonly clashes?: "mate" | "people" | "mate-asks" | "mate-away";
  readonly movedIn?: string;
  readonly clashIn?: string;
  readonly mayStop?: true;
  readonly checkFrom?: string;
  readonly checkParts?: number;
  readonly rebuilding?: true;
  readonly waitsForMate?: true;
  readonly retry?: { readonly at: string };
  /** Accepted with a merge: the check's pass merges it. */
  readonly merges?: true;
};
type HqWord = keyof typeof HQ_SAYS | keyof typeof HQ_WORDS;

/** HQ's words the shared table of standings has no example of (its `changes/standing/say.go`). */
const HQ_WORDS = {
  "accept-undone": {
    label: "Accept no longer counts",
    line: "The Draft changed after it was accepted.",
    tone: "warning",
    moving: false,
  },
  "clash-asks": {
    label: "Waiting for an answer",
    line: "The Mate needs an answer to resolve the clash.",
    tone: "info",
    moving: false,
  },
  "clash-mate-away": {
    label: "Clash with merged code",
    line: "The Mate is offline. It can resolve the clash when it returns.",
    tone: "warning",
    moving: false,
  },
  "github-checks-mate": {
    label: "GitHub check failed",
    line: "The Mate is fixing it.",
    tone: "info",
    moving: true,
  },
  "github-checks-people": {
    label: "Required check failed",
    line: "It has to pass before this can merge.",
    tone: "danger",
    moving: false,
  },
  "github-optional-mate": {
    label: "GitHub check failed",
    line: "The Mate is fixing an optional GitHub check.",
    tone: "info",
    moving: true,
  },
  "github-refused": {
    label: "GitHub refused the push",
    line: "GitHub doesn’t have this version.",
    tone: "danger",
    moving: false,
  },
  "nothing-left": {
    label: "Nothing to merge",
    line: "The merged code already contains this work.",
    tone: "neutral",
    moving: false,
  },
} as const satisfies Record<string, Omit<Says, "word" | "since" | "seen">>;

/** HQ's own label, line and tone for a word, where the examples hold it. */
export const hqSays = (word: string): Omit<Says, "word" | "since" | "seen"> | undefined =>
  new Map<string, Omit<Says, "word" | "since" | "seen">>([
    ...Object.entries(HQ_SAYS),
    ...Object.entries(HQ_WORDS),
  ]).get(word);

/** What HQ offers with a word whatever else the example says, its first press in the seat. */
export const HQ_OFFERS: { readonly [Word in HqWord]?: ReadonlyArray<HqChangePress> } = {
  "clash-mate": [],
  "clash-asks": [],
  "clash-mate-away": [],
  "failed-people": ["send-back", "accept"],
  "recheck-failed-people": ["send-back", "rebuild"],
  "failed-mate": ["send-back", "accept"],
  "main-moved": ["rebuild"],
  "github-off": [],
  "github-refused": [],
  "nothing-left": [],
  "waits-base": [],
  "ready-mate-old": [],
  making: [],
};

/** Where HQ seats Send back itself; elsewhere the reply stands beside an empty seat. */
const SEATS_REPLY: ReadonlySet<HqWord> = new Set<HqWord>([
  "failed-mate",
  "failed-people",
  "recheck-failed-people",
  "clash-people",
  "github-checks-mate",
]);
/** What the Mate moves by itself. */
const MATE_MOVES: ReadonlySet<HqWord> = new Set<HqWord>([
  "failed-mate",
  "clash-mate",
  "github-checks-mate",
  "github-optional-mate",
]);

/** Who reads the examples. */
const READER = "dana";

/** HQ's word for the standing an example draws. */
function standingWord(process: ExampleWork): HqWord {
  if (process.clashes)
    return process.clashes === "mate-asks" ? "clash-asks" : `clash-${process.clashes}`;
  if (process.at === "draft") {
    if (process.step.word === "working") return "making";
    if (process.mayTryAgain) return "rule-stopped";
    if (process.step.word === "needs a Mate update") return "ready-mate-old";
    return process.changedSinceAccept ? "accept-undone" : "ready";
  }
  if (process.at === "checking") return process.hold?.failed ? "recheck-failed-people" : "checking";
  if (process.at !== "checked") return "mergeable";
  const { hold, mergeAsking: ask } = process;
  if (process.mateFixes) return process.mayMerge ? "github-optional-mate" : "github-checks-mate";
  if (process.checkNotPassed) return hold?.told ? "failed-mate" : "failed-people";
  if (hold?.github) return "github-off";
  if (hold?.press?.act === "check-github") return "github-refused";
  if (hold) return "main-moved";
  if (process.waitsOn) return "waits-base";
  if (process.nothingToMerge) return "nothing-left";
  if (process.step.word === "merging") return "merging";
  if (ask?.mine) return "asked-by-you";
  return process.mayMerge ? "mergeable" : "mergeable-others";
}

export function exampleProcess(process: ExampleWork, end?: "stopped" | "not_checked"): WorkProcess {
  if (
    process.offered ||
    (process.at !== "draft" &&
      process.at !== "checking" &&
      process.at !== "checked" &&
      process.at !== "setup")
  )
    return process;
  let accepts: ReadonlyArray<ProcessAccept> = process.at === "draft" ? (process.accepts ?? []) : [];
  const order: Parameters<typeof handOffers> = accepts.map(({ act }) =>
    act === "accept-draft" ? "accept" : act,
  );
  if ("mayMerge" in process && process.mayMerge) order.push("merge");
  if ("mayStop" in process && process.mayStop) order.push("stop");
  if ("mayDrop" in process && process.mayDrop) order.push("drop");
  if (process.maySendBack) order.push("send-back");
  const checking = process.at === "checking";
  const parts = checking ? process.check : [];
  const failed =
    parts.some((part) => part.state === "failed") ||
    ("checkNotPassed" in process && process.checkNotPassed === true);
  const running = parts.find((part) => part.state === "running");
  const checked = process.at === "checked" && process.checkParts !== undefined;
  const word =
    end ??
    (process.waitsForMate
      ? "mate_offline"
      : process.retry
        ? "retrying"
        : failed
          ? "failed"
          : checked
            ? "passed"
            : running
              ? process.rebuilding
                ? "checking_again"
                : "checking"
              : "queued");
  const label =
    end === "stopped"
      ? "Stopped"
      : end
        ? "Couldn’t be checked"
        : checked && !failed
          ? "Checked"
          : checking
            ? process.rebuilding
              ? "Checking again"
              : "Checking"
            : (process.step.summary ?? process.step.word);
  const says = {
    ...now,
    word,
    label,
    line: running ? "The Mate reported a build step." : label,
    moving: checking && !failed && !process.waitsForMate,
    since: process.checkFrom ?? ("accepted" in process ? process.accepted.at : undefined) ?? null,
  };
  const reason = process.waitsForMate
    ? "queued"
    : process.retry
      ? "unavailable"
      : end || failed
        ? "reported"
        : checked
          ? "passed"
          : running
            ? "build"
            : "waiting";
  const check =
    checking || checked || end
      ? checkWords(
          {
            id: "check",
            origin: process.rebuilding ? "rebuild" : "accept",
            ...(process.retry && { retryAt: process.retry.at }),
            ...(end === "stopped" && { stoppedBy: READER }),
            ...(failed &&
              process.at === "checked" &&
              process.hold?.reason && {
                parts: [
                  {
                    repo: "app",
                    part: "app",
                    setup: "app",
                    role: "changed" as const,
                    outcome: "failed" as const,
                    reason: process.hold.reason,
                  },
                ],
              }),
            ...(running && {
              steps: [{ part: running.name, phase: "build" as const, state: "started" as const }],
            }),
            check: {
              says,
              reason,
              done: checked
                ? (process.checkParts ?? null)
                : parts.filter((part) => part.state === "done").length,
              total: process.checkParts ?? parts.length,
            },
          },
          {
            mate: process.mate.name,
            time: (iso) => iso.slice(11, 16),
            ...(process.merges && { wish: { buildId: "check", action: "merge" } }),
          },
        )
      : undefined;
  const standing = standingWord(process);
  const also = process.at === "checked" ? process.hold?.also?.act : undefined;
  const fixed =
    standing === "main-moved" && also === "update-merge"
      ? ["rebuild" as const, "rebuild-merge" as const]
      : standing === "clash-people"
        ? process.at === "draft"
          ? ["send-back" as const, "accept" as const]
          : ["send-back" as const, "drop" as const]
        : HQ_OFFERS[standing];
  if (fixed) {
    const left = order.filter((act) => act === "drop" || act === "stop" || act === "send-back");
    order.splice(0, order.length, ...new Set([...fixed, ...left]));
  }
  if (fixed?.includes("accept"))
    accepts = [{ act: "accept-draft", label: changePressWords("accept").label }];
  else if (fixed) accepts = [];
  const ask = "mergeAsking" in process ? process.mergeAsking : undefined;
  if (ask && ask.choices.length > 0) order.push("ask");
  const merger =
    "merger" in process && process.merger?.kind === "person" ? process.merger.person : undefined;
  const people = [
    process.owner,
    ...(merger ? [merger] : []),
    ...("accepted" in process && process.accepted.by ? [process.accepted.by] : []),
    ...(ask ? [...ask.choices, ...ask.asked] : []),
  ];
  const repo = standing === "github-off" ? "app" : (process.clashIn ?? process.movedIn);
  const waitsOn = process.at === "checked" ? process.waitsOn : undefined;
  const by =
    standing === "asked-by-you"
      ? ask?.asked[0]?.id
      : standing === "mergeable" || standing === "accept-undone"
        ? "accepted" in process
          ? process.accepted.by?.id
          : READER
        : undefined;
  const wait = process.at === "draft" ? process.mateWait : undefined;
  const at =
    wait?.on === "resume"
      ? "paused"
      : wait?.on === "work"
        ? "holds"
        : wait?.on !== "finish" && "changing" in process && process.changing
          ? "changing"
          : undefined;
  const own =
    standing in HQ_WORDS
      ? HQ_WORDS[standing as keyof typeof HQ_WORDS]
      : HQ_SAYS[standing as keyof typeof HQ_SAYS];
  const who = standing === "ready" || process.step.waits ? process.owner.id : merger?.id;
  const hq = handOffers(...order);
  const reading = wordsOfChange(
    {
      said: {
        ...hq,
        seat: hq.seat === "send-back" && !SEATS_REPLY.has(standing) ? null : hq.seat,
        facts: {
          side: process.at === "draft" || standing.startsWith("failed-") ? "draft" : "change",
          ...(by && { by }),
          ...(repo && { repos: repo.split(" and ") }),
          ...(standing.startsWith("github-") &&
            "mateFixes" in process &&
            process.mateFixes && { checks: ["test"] }),
          ...(waitsOn && { related: waitsOn.number }),
        },
        now:
          (standing === "checking" || end) && check
            ? check.says
            : { ...now, word: standing, ...own },
      },
      next:
        standing === "github-off"
          ? { who: "structure-writers", move: "reconnect" }
          : MATE_MOVES.has(standing)
            ? { who: "mate", move: "describe" }
            : {
                who: who ? [who] : null,
                move: standing.startsWith("mergeable") ? "merge" : "review",
              },
      ...(at && {
        mateWork: {
          at,
          seen: null,
          ...(wait?.on === "resume" &&
            wait.at !== null && { resumes: DateTime.formatIso(DateTime.makeUnsafe(wait.at)) }),
        },
      }),
    },
    {
      mate: process.mate.name,
      reader: READER,
      person: (id) => people.find((person) => person.id === id)?.name,
      time: (iso) => iso.slice(11, 16),
      now: 0,
      check,
      continuingMerge: process.fixMerges === true,
      canCheckRepository: standing === "github-refused",
      repositoryAct: "reconnect",
      ...(ask && { candidates: ask.choices.map(({ id }) => id) }),
      related: () => ({ title: waitsOn?.title ?? "Show opening hours" }),
    },
  );
  if (!reading) return process;
  // A press HQ dims is drawn held, as the conversation draws it.
  const live = order.filter((act) =>
    reading.may.some((item) => item.act === act && !("not" in item)),
  );
  return {
    ...process,
    offered: {
      reading,
      order: live,
      accepts: live.includes("accept") ? accepts : [],
      check,
      waits: process.step.waits,
      mergeAsking: "mergeAsking" in process ? process.mergeAsking : undefined,
    },
  };
}
