import { expect, it } from "vite-plus/test";
import { environmentOffersOf } from "./addEnvironment.ts";
import {
  environmentSlots,
  halfMadeGroupEnvironments,
  productionOffer,
} from "./groupEnvironments.ts";

// witness: packages/client-runtime/src/zerops/groupEnvironments.ts | if (input.operating?.(membership.groupId) === true) continue; → if (input.operating?.(membership.groupId) === false) continue;
it("ZV164: A stage of an application whose environment operation is open is not half made, and the same stage is once none is open; breaks: Finish setting up is offered beside a stage being added, and a second start is refused as operation_in_flight", () => {
  const input = {
    projects: [
      {
        id: "p-stage",
        name: "shop - stage",
        hq: { appId: "shop", appName: "Shop", kind: "stage" as const, mate: null },
      },
    ],
    registry: { groups: [{ groupId: "shop", name: "Shop", projects: [] }] },
    environments: new Map([["shop", []]]),
    mayKey: () => true,
  };
  expect(halfMadeGroupEnvironments({ ...input, operating: (appId) => appId === "shop" })).toEqual(
    [],
  );
  expect(halfMadeGroupEnvironments({ ...input, operating: () => false })).toEqual([
    {
      groupId: "shop",
      projectId: "p-stage",
      projectName: "shop - stage",
      tier: "stage",
      registered: false,
    },
  ]);
});

const noProduction = { stages: 0, production: false };
const offeredBoth = { stage: true, production: true };

// witness: packages/client-runtime/src/zerops/groupEnvironments.ts |   if (zerops) return { kind: "offered" }; →   if (false) return { kind: "offered" };
it("ZV-PRODUCTION-OFFER: Production's slot offers Put live exactly where HQ's Put live verdict allows the reader, beside a production outside Mate too; it says who can, in HQ's words, where HQ refuses, and nothing where production is held or HQ has not said; breaks: a reader HQ allows reads nothing, or one HQ refuses is pressed into a sheet that cannot start", () => {
  const offer = (input: Partial<Parameters<typeof productionOffer>[0]>) =>
    productionOffer({ held: noProduction, offered: offeredBoth, ...input });
  const refusal = { reason: "Who can", code: "not_app_merger" };
  expect([
    offer({}),
    offer({ held: { stages: 0, production: true } }),
    offer({ offered: null }),
    offer({ offered: { stage: false, production: false } }),
    offer({ offered: { stage: false, production: false, productionRefusal: refusal } }),
  ]).toEqual([
    { kind: "offered" },
    { kind: "none" },
    { kind: "none" },
    { kind: "none" },
    { kind: "refused", reason: "Who can" },
  ]);
});

// witness: packages/client-runtime/src/zerops/groupEnvironments.ts | if (zerops && held !== undefined) return { kind: "held", reason: held }; → if (zerops && held !== undefined) return NO_PRODUCTION_OFFER;
it("ZV-PUT-LIVE-HELD: Put live stays in its slot, held with its reason, while something passing holds it; who can and nothing merged go first; breaks: Put live vanishes from its row while the project is renamed", () => {
  const offered = { ...offeredBoth, held: { production: "The project is being renamed." } };
  expect(productionOffer({ held: noProduction, offered })).toEqual({
    kind: "held",
    reason: "The project is being renamed.",
  });
  const refusal = { reason: "Who can", code: "not_app_merger" };
  expect(
    productionOffer({
      held: noProduction,
      offered: { ...offered, production: false, productionRefusal: refusal },
    }),
  ).toEqual({ kind: "refused", reason: "Who can" });
  expect(productionOffer({ held: { stages: 0, production: true }, offered }).kind).toBe("none");
});

// witness: packages/client-runtime/src/zerops/groupEnvironments.ts |   if (zerops) return { kind: "offered" }; →   if (zerops || input.offered.git === true) return { kind: "offered" };
it("ZV-PUT-LIVE-ALLOW-ONLY: Where HQ refuses an Owner Put live because production's setup files hold no production, production's slot says HQ's sentence and offers no Put live, though HQ offers them a branch of their repository; breaks: the Owner presses Put live and lands on Already live elsewhere, or on a start HQ refuses", () => {
  const absent = {
    reason: "This project's setup has no production tier.",
    code: "release_tier_absent",
  };
  expect(
    productionOffer({
      held: noProduction,
      offered: environmentOffersOf({
        add_stage: { allow: true },
        add_git_environment: { allow: true },
        add_production: { allow: false, ...absent },
      }),
    }),
  ).toEqual({ kind: "refused", reason: absent.reason });
});

// witness: packages/client-runtime/src/zerops/groupEnvironments.ts |   if (refusal?.code === NOTHING_MERGED) return { kind: "nothing-yet", reason: refusal.reason }; →   if (false) return { kind: "nothing-yet", reason: refusal.reason };
it("ZV-NOTHING-MERGED: Production's slot says nothing is put live yet exactly where HQ's Put live verdict says nothing is merged, in HQ's words, Git setup offered beside it or not; breaks: the slot says nothing is merged in words of the client's own or while HQ would admit the start, or offers Put live that HQ's start refuses", () => {
  const nothing = { reason: "Nothing is merged to put live yet.", code: "nothing_merged" };
  const offer = (offered: Parameters<typeof productionOffer>[0]["offered"]) =>
    productionOffer({ held: noProduction, offered }).kind;
  expect(
    productionOffer({
      held: noProduction,
      offered: { stage: true, production: false, productionRefusal: nothing },
    }),
  ).toEqual({ kind: "nothing-yet", reason: nothing.reason });
  expect(
    offer({
      stage: true,
      production: true,
      git: true,
      zerops: { stage: true, production: false },
      productionRefusal: nothing,
    }),
  ).toBe("nothing-yet");
  expect(offer(offeredBoth)).toBe("offered");
});

// witness: packages/client-runtime/src/zerops/groupEnvironments.ts |       .filter(({ id }) => !recorded.has(id)) →       .filter(() => true)
it("ZV-DEVSTAGE-ONCE: a Mate born as a Stage, which HQ records as a Stage environment, stands once as that Stage, and a devstage HQ does not record still stands as deployed by its agent; breaks: the Stage shows twice, once more as deployed by its agent", () => {
  const facts = {
    environments: [
      {
        id: "env-stage-2",
        tier: "stage" as const,
        target: { kind: "zerops" as const, projectId: "mate-project" },
      },
    ],
    devstages: [
      { id: "mate-project", name: "Wren" },
      { id: "old-devstage", name: "Ivy" },
    ],
    pending: [],
    recipeTiers: [],
    recipeRead: true,
    offered: null,
    halfMade: [],
    productionRuns: "unknown" as const,
    waiting: { count: 0, atLeast: false },
    mainHasCode: undefined,
    releaseAvailable: false,
    releasing: undefined,
  };
  const rows = environmentSlots(facts as unknown as Parameters<typeof environmentSlots>[0]);
  expect(rows.filter((row) => row.kind === "devstage")).toEqual([
    { kind: "devstage", id: "old-devstage", line: "Ivy — deployed by its agent" },
  ]);
  expect(rows.filter((row) => row.kind === "environment" && row.tier === "stage")).toHaveLength(1);
});
