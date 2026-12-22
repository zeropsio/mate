/**
 * The one press about asking for a release, by where the ask stands for the reader (`GateRequest`):
 * Ask for a release, Take back, Ask again after a not now, and Not now for one who can release. Each
 * is an account operation (`hqReleaseRequest`), so every opening of the card draws the one press;
 * HQ's refusal is said under it.
 */
import type { GateRequest } from "@t3tools/client-runtime/zerops/work/mergedGate";
import type { ActState } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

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

/** One press asks everyone who can release, so where they are several it says all of them. */
function askLabel(asks: number | null): string {
  if (asks === null) return "Ask everyone who can release";
  if (asks === 1) return "Ask for a release";
  return asks === 2 ? "Ask both for a release" : `Ask all ${String(asks)} for a release`;
}

/** The press's words for where the ask stands. */
function releaseAskWords(request: GateRequest): ActWords {
  switch (request.kind) {
    case "mayAsk":
      return words(askLabel(request.asks), "Asking…");
    case "asked":
      return words("Take back", "Taking back…");
    case "declined":
      return words("Ask again", "Asking…");
    case "askedOf":
      return words("Not now", "Answering…");
  }
}

/** The press as the card draws it. */
export interface ReleaseAskPress {
  readonly kind: GateRequest["kind"];
  readonly view: ActView;
  /** What it would ask for is still read: the press holds. */
  readonly held: boolean;
  readonly onPress: () => void;
}

/** The press for `request`, over where its act stands. */
const releaseAskPress = (
  request: GateRequest,
  act: ActState | null,
  nowMs: number,
  press: Pick<ReleaseAskPress, "held" | "onPress">,
): ReleaseAskPress => ({
  kind: request.kind,
  view: actView(releaseAskWords(request), act, nowMs),
  ...press,
});

const NO_PRESS = Atom.make<ActState | null>(null);

/**
 * The reader's press about asking for application `appId`'s release; `changes`: the merged changes
 * its card lists, by number, `undefined` while they are read.
 */
export function useReleaseAsk(
  appId: string,
  request: GateRequest | undefined,
  changes: ReadonlyArray<number> | undefined,
): ReleaseAskPress | undefined {
  const operations = useAccountOperationsOptional();
  const orgId = useAccountDataOptional()?.orgId ?? null;
  const intent = useMemo((): PressIntent | undefined => {
    if (request === undefined || orgId === null) return undefined;
    switch (request.kind) {
      case "mayAsk":
      case "declined":
        return { kind: "ask-release", orgId, appId, changes: changes ?? [] };
      case "asked":
        return { kind: "take-back-release-ask", orgId, appId };
      case "askedOf":
        return { kind: "decline-release-asks", orgId, appId, requests: request.requests };
    }
  }, [appId, changes, orgId, request]);
  const act = useAtomValue(
    useMemo(
      () => (operations === null || intent === undefined ? NO_PRESS : operations.actOf(intent)),
      [intent, operations],
    ),
  );
  const nowMs = useSecondsNowMs(act?.stage === "working");
  const asks = request?.kind === "mayAsk" || request?.kind === "declined";
  const held = asks && changes === undefined;
  return useMemo(
    () =>
      request === undefined || intent === undefined || operations === null
        ? undefined
        : releaseAskPress(request, act, nowMs, {
            held,
            onPress: () => {
              if (held || act?.stage === "working") return;
              // Its state is the account's record of it; the promise says nothing more.
              void operations.press(intent).catch(() => undefined);
            },
          }),
    [act, held, intent, nowMs, operations, request],
  );
}
