/**
 * The presses about asking for a release, by where the ask stands for the reader (`GateRequest`):
 * asking whom they pick, and Take back; for one who was asked, Not now. Each is an account
 * operation (`hqReleaseRequest`), so every opening of the card draws the one press; HQ's refusal is
 * said under it.
 */
import type { GateRequest, ReleaseAskChoice } from "@t3tools/client-runtime/zerops/work/mergedGate";
import type { ActState } from "@t3tools/client-runtime/data";
import { listWords } from "@t3tools/shared/listWords";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { useAccountDataOptional } from "./accountData";
import { HQ_UNFOLLOWED, useAccountOperationsOptional, type PressIntent } from "./accountOperations";
import { actView, type ActView, type ActWords } from "./act";
import { useSecondsNowMs } from "./useNowMs";
import { OPERATION_PRESS_REFUSED } from "./useOperationPresses";

const words = (label: string, working: string): ActWords => ({
  label,
  working,
  waitsOn: "HQ",
  unconfirmed: HQ_UNFOLLOWED,
  failed: ({ reason }) => reason ?? OPERATION_PRESS_REFUSED,
});

/** What the picked people are asked to do: a release, or the first one, which puts it live. */
export type ReleaseAskFor = "release" | "putLive";

/** Up to three people are named on the press; more are counted. */
const NAMED_AT_MOST = 3;

export const RELEASE_ASK_WORDS = {
  /** Several can release: the press opens the list to pick from. */
  open: "Ask for a release…",
  openFirst: "Ask to put it live…",
  /** Somebody was asked already. */
  openMore: "Ask someone else…",
  /** One person can: one press asks them, with no list. */
  one: (name: string, asks: ReleaseAskFor) =>
    asks === "putLive" ? `Ask ${name} to put it live` : `Ask ${name} to release`,
  oneMore: (name: string) => `Ask ${name} too`,
  oneAgain: (name: string) => `Ask ${name} again`,
  who: "Who should release it?",
  whoFirst: "Who should put it live?",
  /** The list's confirm, which names whom it asks. */
  confirm: (names: ReadonlyArray<string>) =>
    names.length === 0
      ? "Choose who to ask"
      : names.length <= NAMED_AT_MOST
        ? `Ask ${listWords(names)}`
        : `Ask ${String(names.length)} people`,
  asking: "Asking…",
  cancel: "Cancel",
  /** Beside the one the list opens with ticked. */
  last: "Released last time",
  declined: "Said not now",
  search: "Search people",
  noMatch: (query: string) => `Nobody matches “${query}”.`,
  takeBack: "Take back",
  takingBack: "Taking back…",
  notNow: "Not now",
  answering: "Answering…",
} as const;

/** A press with nothing to pick: Take back, or Not now. */
export interface ReleaseAskAct {
  readonly view: ActView;
  readonly onPress: () => void;
}

/** Asking whom the reader picks, of `choices`. */
export interface ReleaseAskPick {
  readonly choices: ReadonlyArray<ReleaseAskChoice>;
  readonly asks: ReleaseAskFor;
  /** Somebody was asked already: the press adds to that. */
  readonly more: boolean;
  /** What it would ask for is still read: the press holds. */
  readonly held: boolean;
  /** The press that asks `people`, saying `label` at rest. */
  readonly view: (people: ReadonlyArray<string>, label: string) => ActView;
  readonly onAsk: (people: ReadonlyArray<string>) => void;
}

/** The presses as the card draws them. */
export interface ReleaseAskPress {
  readonly kind: GateRequest["kind"];
  readonly pick?: ReleaseAskPick;
  readonly act?: ReleaseAskAct;
}

const NO_PRESS = Atom.make<ActState | null>(null);
const NOBODY: ReadonlyArray<string> = [];
const samePeople = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  left.length === right.length && left.every((id) => right.includes(id));

/** One intent's act and its press. */
function usePress(intent: PressIntent | undefined) {
  const operations = useAccountOperationsOptional();
  const act = useAtomValue(
    useMemo(
      () => (operations === null || intent === undefined ? NO_PRESS : operations.actOf(intent)),
      [intent, operations],
    ),
  );
  return { operations, act, nowMs: useSecondsNowMs(act?.stage === "working") };
}

/**
 * The reader's presses about asking for application `appId`'s release; `changes`: the merged
 * changes its card lists, by number, `undefined` while they are read.
 */
export function useReleaseAsk(
  appId: string,
  request: GateRequest | undefined,
  changes: ReadonlyArray<number> | undefined,
  asks: ReleaseAskFor,
): ReleaseAskPress | undefined {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  // Whom the last press here asked: its act is drawn while they stay picked. Before a press, the
  // one the list opens with, whose ask another opening of the card may have sent.
  const [sent, setSent] = useState<ReadonlyArray<string>>();
  const choices = request === undefined || request.kind === "askedOf" ? undefined : request.choices;
  const first = choices?.[0]?.id;
  const people = useMemo(() => sent ?? (first === undefined ? NOBODY : [first]), [first, sent]);
  const askOf = useMemo(
    () =>
      (to: ReadonlyArray<string>): PressIntent | undefined =>
        orgId === null || changes === undefined || to.length === 0
          ? undefined
          : { kind: "ask-release", orgId, appId, changes, people: to.toSorted() },
    [appId, changes, orgId],
  );
  const asking = usePress(useMemo(() => askOf(people), [askOf, people]));
  const answer = usePress(
    useMemo((): PressIntent | undefined => {
      if (orgId === null) return undefined;
      if (request?.kind === "askedOf")
        return { kind: "decline-release-asks", orgId, appId, requests: request.requests };
      return request?.kind === "asked" && request.asked.some((each) => each.answer === "waits")
        ? { kind: "take-back-release-ask", orgId, appId }
        : undefined;
    }, [appId, orgId, request]),
  );
  return useMemo(() => {
    const { operations } = asking;
    if (request === undefined || operations === null || orgId === null) return undefined;
    // An act's state is the account's record of it; the promise says nothing more.
    const press = (intent: PressIntent) => void operations.press(intent).catch(() => undefined);
    const quiet = (intent: PressIntent, said: ActWords): ReleaseAskAct => ({
      view: actView(said, answer.act, answer.nowMs),
      onPress: () => {
        if (answer.act?.stage !== "working") press(intent);
      },
    });
    if (request.kind === "askedOf")
      return {
        kind: request.kind,
        act: quiet(
          { kind: "decline-release-asks", orgId, appId, requests: request.requests },
          words(RELEASE_ASK_WORDS.notNow, RELEASE_ASK_WORDS.answering),
        ),
      };
    const more = request.kind === "asked" && request.asked.some((each) => each.answer === "waits");
    return {
      kind: request.kind,
      ...(request.choices.length === 0
        ? {}
        : {
            pick: {
              choices: request.choices,
              asks,
              more,
              held: changes === undefined,
              view: (to: ReadonlyArray<string>, label: string) =>
                actView(
                  words(label, RELEASE_ASK_WORDS.asking),
                  samePeople(to, people) ? asking.act : null,
                  asking.nowMs,
                ),
              onAsk: (to: ReadonlyArray<string>) => {
                const intent = askOf(to);
                if (intent === undefined || asking.act?.stage === "working") return;
                setSent(to);
                press(intent);
              },
            },
          }),
      ...(more
        ? {
            act: quiet(
              { kind: "take-back-release-ask", orgId, appId },
              words(RELEASE_ASK_WORDS.takeBack, RELEASE_ASK_WORDS.takingBack),
            ),
          }
        : {}),
    };
  }, [answer.act, answer.nowMs, appId, askOf, asking, asks, changes, orgId, people, request]);
}
