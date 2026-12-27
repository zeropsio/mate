import { expect, it } from "vite-plus/test";
import {
  OPENCODE_KEY_PROVIDERS,
  openCodeKeyRefusedWords,
} from "@t3tools/shared/openCodeKeyProviders";

import { mateStateChip, type MateChip } from "./mate/mateStatus.ts";
import { mateCardState, mateCardsOf, type MateCardFacts } from "./mate/mateCard.ts";

const mate = (fields: Partial<MateCardFacts>): MateCardFacts => ({
  key: "dax",
  projectId: "dax-project",
  name: "Dax",
  automated: false,
  listed: false,
  person: { mine: false, owned: true, owner: { called: "Jan Saidl" } },
  reach: { work: true, operate: false },
  drafts: [],
  costCents: undefined,
  ...fields,
});

const cardOf = (fields: Partial<MateCardFacts>) => mateCardsOf([mate(fields)]).cards[0]!;

// Recorded words of `mateStateChip`'s `canWork` for a Mate whose run broke off, and for a calm
// Mate with no agent signed in.
const WORK_STOPPED: MateChip = {
  label: "Work stopped",
  kind: "work-stopped",
  tone: "danger",
  needsAttention: true,
  cannotWork: true,
  row: { text: "Work stopped" },
};
const NO_AGENT: MateChip = {
  label: "Needs sign-in",
  kind: "sign-in",
  tone: "warning",
  needsAttention: true,
  cannotWork: true,
  row: { text: "Needs sign-in" },
};

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | verb === "signIn" ? card.reach.operate : elsewhere !== undefined ? false : card.reach.work; → verb === "signIn" ? card.reach.operate : elsewhere !== undefined ? false : true;
it("PJ317: A Mate whose work stopped offers Restart to a Basic-user colleague and not to a Read-only one, who is told who fixes it; breaks: a Read-only colleague is shown a Restart Zerops refuses them", () => {
  const basic = mateCardState(cardOf({ reach: { work: true, operate: false } }), WORK_STOPPED);
  const readOnly = mateCardState(cardOf({ reach: { work: false, operate: false } }), WORK_STOPPED);
  expect(basic.fix).toEqual({ verb: "restart", label: "Restart", offered: true, who: undefined });
  expect(readOnly.fix).toEqual({
    verb: "restart",
    label: "Restart",
    offered: false,
    who: "A Developer, Admin or Owner fixes it",
  });
});

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | verb === "signIn" ? card.reach.operate : → verb === "signIn" ? card.reach.work :
it("PJ318: Sign in is offered only to a Mate's operator; another reader is told only its operator can fix it, by name; breaks: a colleague is offered the operator's agent sign-in", () => {
  const operator = mateCardState(
    cardOf({ person: { mine: true, owner: null }, reach: { work: true, operate: true } }),
    NO_AGENT,
  );
  const colleague = mateCardState(cardOf({ reach: { work: true, operate: false } }), NO_AGENT);
  expect(operator.fix).toMatchObject({ verb: "signIn", offered: true });
  expect(colleague.fix).toEqual({
    verb: "signIn",
    label: "Sign in",
    offered: false,
    who: "Only Jan Saidl can fix it",
  });
});

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | verb === "signIn" || verb === "replaceOwnKey" → verb === "signIn"
it("PJ-OWNKEYWHO: A Mate's own refused key names its operator to whoever cannot replace it, and where it is replaced to the operator; breaks: a colleague is sent to a setting they can only read", () => {
  const refused = mateStateChip({
    ...calm,
    failedRun: { errorLine: openCodeKeyRefusedWords(OPENCODE_KEY_PROVIDERS[0]!, false) },
  }).canWork;
  const who = (operate: boolean) =>
    mateCardState(cardOf({ reach: { work: true, operate } }), refused).fix?.who;
  expect([who(false), who(true)]).toEqual([
    "Only Jan Saidl can fix it",
    "Replace it in the Mate's settings, under Agents",
  ]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | if (automated) return MATE_CARD_WORDS.automated; → if (automated && person?.owner == null) return MATE_CARD_WORDS.automated;
it("PJ319: An automated Mate's card says it is automated and never names a person as its owner, even where HQ names one; breaks: an automated Mate reads as a colleague's", () => {
  expect(cardOf({ automated: true }).whose).toBe("Automated");
  expect(cardOf({ automated: true, person: { mine: true, owner: null } }).whose).toBe("Automated");
});

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | if (first === undefined || cards.length < 2) return undefined; → if (first === undefined) return undefined;
it("PJ320: Whose the Mates are is said once above them only when there are several and every one shares it, and never for one Mate; breaks: a lone Mate's list says All yours, or a mixed list says one owner for all", () => {
  const mine = { person: { mine: true, owner: null } };
  expect(
    mateCardsOf([mate({ ...mine, key: "a" }), mate({ ...mine, key: "b" })]).whoseTogether,
  ).toBe("All yours");
  expect(mateCardsOf([mate({ ...mine, key: "a" }), mate({ key: "b" })]).whoseTogether).toBe(
    undefined,
  );
  expect(mateCardsOf([mate(mine)]).whoseTogether).toBe(undefined);
});

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | costCents: mate.costCents, → costCents: mate.costCents ?? 0,
it("PJ321: A Mate's card carries what its project cost only where billing answered, never $0 in its place; breaks: a reader without billing sees every Mate cost $0", () => {
  expect(cardOf({ costCents: undefined }).costCents).toBe(undefined);
  expect(cardOf({ costCents: 4462 }).costCents).toBe(4462);
});

type ChipFacts = Parameters<typeof mateStateChip>[0];
const calm: ChipFacts = {
  name: "Dax",
  operation: undefined,
  stop: undefined,
  running: true,
  signIn: { kind: "signed-in", viewerCanRun: true, signedInAgents: [], keyAgents: [] },
  working: false,
  needsInput: false,
};
const verbOf = (facts: Partial<ChipFacts>) =>
  mateCardState(cardOf({}), mateStateChip({ ...calm, ...facts }).canWork).fix?.verb;

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | "out-of-credit": "topUp", → "out-of-credit": "restart",
it("PJ375: A Mate's card offers the fix its state names: Start for a stopped Mate, Sign in for one signed out or with no agent signed in, Top up for work stopped out of credit, Replace API key for work stopped on a refused key, the organization's or its own, Restart for other stopped work, a failed update, a failed restart or no answer, Set up Mate for one with no computer, and none where no press fixes it; breaks: a Mate out of credit is offered Restart, or a state loses its fix when its words change", () => {
  const table: ReadonlyArray<readonly [Partial<ChipFacts>, string | undefined]> = [
    [{ stop: "stopped" }, "start"],
    [
      {
        signIn: {
          kind: "needs-sign-in",
          need: "sign-in-again",
          canSignIn: true,
          waitsOnViewer: true,
        },
      },
      "signIn",
    ],
    [{ signIn: { kind: "unknown", signedInAgents: [], keyAgents: [] } }, "signIn"],
    [{ failedRun: { errorLine: "Payment Required: You have exhausted your budget." } }, "topUp"],
    [
      {
        failedRun: {
          errorLine: openCodeKeyRefusedWords(OPENCODE_KEY_PROVIDERS[0]!, true),
        },
      },
      "replaceKey",
    ],
    [
      { failedRun: { errorLine: openCodeKeyRefusedWords(OPENCODE_KEY_PROVIDERS[0]!, false) } },
      "replaceOwnKey",
    ],
    [{ failedRun: { errorLine: "Something broke" } }, "restart"],
    [{ updateFailed: true }, "restart"],
    [{ connection: "not-answering" }, "restart"],
    [{ noContainer: true, connection: "not-answering" }, "setUp"],
    [{ noContainer: true, stop: "stopped" }, "setUp"],
    [{ operation: { kind: "restart-failed", text: "Restart failed" } }, "restart"],
    [{ operation: { kind: "move-stopped", text: "The move stopped" } }, undefined],
    [{ operation: { kind: "deletion-failed", text: "Delete failed" } }, undefined],
    [{ paused: true }, undefined],
    [{ keyRefused: true, updateFailed: true }, undefined],
    [{ stop: "starting" }, undefined],
    [{}, undefined],
  ];
  expect(table.map(([facts]) => verbOf(facts))).toEqual(table.map(([, verb]) => verb));
});
