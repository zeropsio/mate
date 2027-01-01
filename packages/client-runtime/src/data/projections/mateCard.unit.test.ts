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

const WORK_STOPPED: MateChip = {
  label: "Work stopped",
  kind: "work-stopped",
  tone: "danger",
  cannotWork: true,
};
const NO_AGENT: MateChip = {
  label: "Needs sign-in",
  kind: "sign-in",
  tone: "warning",
  cannotWork: true,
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
  const refused = failed(openCodeKeyRefusedWords(OPENCODE_KEY_PROVIDERS[0]!, false));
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

function failed(errorLine: string) {
  return mateStateChip(
    {
      word: "work_stopped",
      label: "Work stopped",
      line: null,
      tone: "danger",
      turn: "owner",
      failedRun: { errorLine },
      beside: {},
    },
    "Mate",
  );
}

// witness: packages/client-runtime/src/data/projections/mate/mateCard.ts | "out-of-credit": "topUp", → "out-of-credit": "restart",
it("PJ375: A card offers the repair for the failed run and only offers a hand-over where the menu does.", () => {
  const key = OPENCODE_KEY_PROVIDERS[0]!;
  const card = cardOf({});
  const refused = { label: "Stopped", tone: "neutral", kind: "zerops-key-refused" } as const;
  expect(
    [
      failed("Payment Required: You have exhausted your budget."),
      failed(openCodeKeyRefusedWords(key, true)),
      failed(openCodeKeyRefusedWords(key, false)),
      failed("Something broke"),
      refused,
    ].map((chip) => mateCardState(card, chip).fix?.verb),
  ).toEqual(["topUp", "replaceKey", "replaceOwnKey", "restart", undefined]);
  expect(mateCardState(card, refused, true).fix?.verb).toBe("handOver");
});
