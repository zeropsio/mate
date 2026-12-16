import { expect, it } from "vite-plus/test";
import { halfMadeGroupEnvironments, productionOffer } from "./groupEnvironments.ts";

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

// witness: packages/client-runtime/src/zerops/groupEnvironments.ts | if (input.held.production || input.productionOutside === true || input.offered === null) → if (input.held.production || input.offered === null)
it("ZV-PRODUCTION-OFFER: Production's slot offers Put it live only where HQ offers this reader production, the setup files hold it and main holds merged code; it says who can where HQ refuses, nothing to put live yet where nothing is merged, and nothing where production is held or runs outside Mate; breaks: a production said to run outside Mate offers a second one, or a reader HQ refuses is pressed into a sheet that cannot start", () => {
  const offer = (input: Partial<Parameters<typeof productionOffer>[0]>) =>
    productionOffer({
      held: noProduction,
      offered: offeredBoth,
      addable: true,
      codeMerged: true,
      ...input,
    }).kind;
  expect(offer({})).toBe("offered");
  expect(offer({ codeMerged: false })).toBe("nothing-yet");
  expect(offer({ codeMerged: undefined })).toBe("none");
  expect(offer({ productionOutside: true })).toBe("none");
  expect(offer({ held: { stages: 0, production: true } })).toBe("none");
  expect(offer({ offered: null })).toBe("none");
  expect(offer({ addable: false })).toBe("none");
  expect(offer({ offered: { stage: false, production: false }, addable: false })).toBe("none");
  expect(
    offer({
      offered: { stage: false, production: false, productionRefusal: "Who can" },
      addable: false,
    }),
  ).toBe("refused");
  expect(
    offer({
      offered: {
        stage: true,
        production: true,
        git: true,
        zerops: { stage: false, production: false },
      },
    }),
  ).toBe("offered");
});
