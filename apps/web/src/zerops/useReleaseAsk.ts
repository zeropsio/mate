/**
 * The presses about asking for a release. Whoever can't release asks whom they pick and takes it
 * back, on the release's card (`useReleaseAsk`); who was asked says Not now on their Needs you row
 * (`useReleaseNotNow`). Each is an account operation (`hqReleaseRequest`), so every place of it draws
 * the one press; HQ's refusal is said under it.
 */
import { releaseAskOf, type GateRequest } from "@t3tools/client-runtime/zerops/work/mergedGate";
import type { AskChoice } from "@t3tools/client-runtime/zerops/work/mergeAsk";
import type { ActState } from "@t3tools/client-runtime/data";
import { listWords } from "@t3tools/shared/listWords";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { useAccountDataOptional } from "./accountData";
import { HQ_UNFOLLOWED, useAccountOperationsOptional, type PressIntent } from "./accountOperations";
import { actView, type ActView, type ActWords } from "./act";
import { useZeropsSessionOptional } from "./sessionContext";
import { useSecondsNowMs } from "./useNowMs";
import { OPERATION_PRESS_REFUSED } from "./useOperationPresses";

const words = (label: string, working: string): ActWords => ({
  label,
  working,
  waitsOn: "Mate's servers",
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
  /** Beside the one the list opens with ticked. */
  last: "Released last time",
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
  readonly choices: ReadonlyArray<AskChoice>;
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

/** An act's state is the account's record of it; the promise says nothing more. */
const send = (
  operations: NonNullable<ReturnType<typeof useAccountOperationsOptional>>,
  intent: PressIntent,
) => void operations.press(intent).catch(() => undefined);

const TAKE_BACK = words(RELEASE_ASK_WORDS.takeBack, RELEASE_ASK_WORDS.takingBack);
const NOT_NOW = words(RELEASE_ASK_WORDS.notNow, RELEASE_ASK_WORDS.answering);

/** One intent's press with nothing to pick; none without an intent. */
function useAct(intent: PressIntent | undefined, said: ActWords): ReleaseAskAct | undefined {
  const { operations, act, nowMs } = usePress(intent);
  return useMemo(
    () =>
      intent === undefined || operations === null
        ? undefined
        : {
            view: actView(said, act, nowMs),
            onPress: () => {
              if (act?.stage !== "working") send(operations, intent);
            },
          },
    [act, intent, nowMs, operations, said],
  );
}

/**
 * The reader's one answer to everybody who asked them for application `appId`'s release: Not now to
 * exactly the `requests` their row stands for, so a newer one still asks; none while nobody asks.
 */
export function useReleaseNotNow(
  appId: string,
  requests: ReadonlyArray<{ readonly by: string; readonly at: string }>,
): ReleaseAskAct | undefined {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  return useAct(
    useMemo(
      (): PressIntent | undefined =>
        orgId === null || requests.length === 0
          ? undefined
          : { kind: "decline-release-asks", orgId, appId, requests },
      [appId, orgId, requests],
    ),
    NOT_NOW,
  );
}

/** The reader's Not now to whoever asked them at `askedAt` to merge the change; none where nobody did. */
export function useMergeNotNow(
  appId: string,
  number: number,
  askedAt: string | undefined,
): ReleaseAskAct | undefined {
  const orgId = useAccountDataOptional()?.orgId ?? null;
  return useAct(
    useMemo(
      (): PressIntent | undefined =>
        orgId === null || askedAt === undefined
          ? undefined
          : { kind: "decline-version-merge-ask", orgId, link: { appId, number }, askedAt },
      [appId, askedAt, number, orgId],
    ),
    NOT_NOW,
  );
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
  const first = request?.choices[0]?.id;
  const people = useMemo(() => sent ?? (first === undefined ? NOBODY : [first]), [first, sent]);
  // Each ask names the not nows it follows, so a newer one leaves the next press fresh.
  const asked = request?.kind === "asked" ? request.asked : undefined;
  const askOf = useMemo(
    () =>
      (to: ReadonlyArray<string>): PressIntent | undefined =>
        orgId === null || changes === undefined || to.length === 0
          ? undefined
          : {
              kind: "ask-release",
              orgId,
              appId,
              changes,
              people: to.toSorted(),
              after: (asked ?? [])
                .flatMap(({ id, answer, at }) =>
                  answer === "declined" && to.includes(id) ? [at] : [],
                )
                .toSorted(),
            },
    [appId, asked, changes, orgId],
  );
  const asking = usePress(useMemo(() => askOf(people), [askOf, people]));
  const more = request?.kind === "asked" && request.asked.some((each) => each.answer === "waits");
  const askedAt = request?.kind === "asked" && more ? request.at : undefined;
  const takeBack = useAct(
    useMemo(
      (): PressIntent | undefined =>
        orgId === null || askedAt === undefined
          ? undefined
          : { kind: "take-back-release-ask", orgId, appId, at: askedAt },
      [appId, askedAt, orgId],
    ),
    TAKE_BACK,
  );
  return useMemo(() => {
    const { operations } = asking;
    if (request === undefined || operations === null || orgId === null) return undefined;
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
                send(operations, intent);
              },
            },
          }),
      ...(takeBack === undefined ? {} : { act: takeBack }),
    };
  }, [askOf, asking, asks, changes, more, orgId, people, request, takeBack]);
}

/** Where the signed-in reader stands with asking for `release` (`releaseAskOf`). */
export function useReleaseStandingAsk(release: Parameters<typeof releaseAskOf>[0]) {
  return releaseAskOf(release, useZeropsSessionOptional()?.user?.id);
}
