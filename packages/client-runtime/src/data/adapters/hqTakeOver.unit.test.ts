import { expect, it } from "vite-plus/test";
import { AtomRegistry } from "effect/reactivity";
import type { HqTakeOverList, HqTakeOverStarted } from "@t3tools/shared/hqTakeOver";
import { ORG } from "../__fixtures__/account.ts";
import { hqStructuresScope, placementsScope } from "../families/hqNavigation.ts";
import { linkKeys } from "../model.ts";
import { memberTakeOver } from "../projections/hqTakeOver.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeTakeOver } from "./hqTakeOver.ts";

const KEY = { orgId: ORG, userId: "leaver" };
type Operation = { readonly id: string; readonly kind: HqTakeOverStarted["kind"] } & Partial<{
  readonly failure: object;
}>;

/** A member's page over HQ's list as `left` holds it now, and what navigation shows. */
function page(left: () => HqTakeOverList["items"]) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  let made = 0;
  const host = makeTakeOver({
    store,
    makeId: () => `op-${++made}`,
    api: {
      takeOverList: async () => ({ items: left(), otherTokens: 0 }),
      takeOver: async (_userId, tokenId, { id }) => ({
        operationId: id,
        kind: tokenId.startsWith("deploy") ? "deploy_key" : "mate_handover",
      }),
    },
  });
  const scopes = [placementsScope(ORG), hqStructuresScope(ORG)];
  for (const key of [linkKeys.hq(ORG), ...scopes]) {
    store.dispatch({ kind: "stream", key, now: 0, event: { kind: "demand", demanded: true } });
    store.dispatch({ kind: "stream", key, now: 0, event: { kind: "attempt" } });
  }
  let revision = 0;
  const navigation = (shown: { readonly mate?: Operation; readonly app?: Operation }) => {
    const at = { kind: "hq", incarnation: "i", revision: ++revision } as const;
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: scopes.map((scope) => ({ scope, generation: 1 })),
      reset: revision === 1,
      rows: [
        {
          family: "placement",
          id: "fern",
          revision: at,
          value: { projectId: "fern", appId: "shop", kind: "mate", operation: shown.mate },
        } as never,
        {
          family: "placement",
          id: "stage",
          revision: at,
          value: { projectId: "stage", appId: "shop", kind: "stage" },
        } as never,
        {
          family: "hqStructure",
          id: "shop",
          revision: at,
          value: { id: "shop", projectIds: ["fern", "stage"], births: [], operation: shown.app },
        } as never,
      ],
      removals: [],
    });
  };
  const read = () => memberTakeOver.derive(readsOfState(store.state()), KEY);
  const rows = () => {
    const { list, replacing } = read();
    return list.state === "known"
      ? list.list.items.map(({ tokenId }) => `${tokenId}: ${replacing[tokenId] ?? "offered"}`)
      : list.state;
  };
  return {
    host,
    navigation,
    rows,
    shows: async (wanted: ReadonlyArray<string>) => {
      await expect
        .poll(rows, { timeout: 2_000 })
        .toEqual(wanted)
        .catch(() => undefined);
      expect(rows()).toEqual(wanted);
    },
    close: () => {
      host.close();
      registry.dispose();
    },
  };
}

const MATE_KEY = {
  tokenId: "key",
  kind: "mate-key",
  projectId: "fern",
  label: "Fern",
  inUse: true,
} as const;
const DEPLOY_TOKEN = {
  tokenId: "deploy",
  kind: "deploy-token",
  projectId: "stage",
  label: "stage",
  inUse: true,
} as const;

// witness: packages/client-runtime/src/data/adapters/hqTakeOver.ts | made.value.filter((one) => one.tokenId !== tokenId) → []
it("AD-TAKEOVER-EACH: Every token being replaced stays so while its operation runs, and leaves the list as the operation ends; breaks: a second replace offers the first again, or a replaced token stays until the page is opened anew", async () => {
  let left: HqTakeOverList["items"] = [MATE_KEY, DEPLOY_TOKEN];
  const member = page(() => left);
  member.navigation({});
  const stop = member.host.demand(KEY);
  await member.shows(["key: offered", "deploy: offered"]);

  const mate = await member.host.replace(KEY, "key");
  const deploy = await member.host.replace(KEY, "deploy");
  await member.shows(["key: mate_handover", "deploy: deploy_key"]);
  const running = {
    mate: { id: mate, kind: "mate_handover" },
    app: { id: deploy, kind: "deploy_key" },
  } as const;
  member.navigation(running);
  await member.shows(["key: mate_handover", "deploy: deploy_key"]);

  left = [DEPLOY_TOKEN];
  member.navigation({ app: running.app });
  await member.shows(["deploy: deploy_key"]);
  left = [];
  member.navigation({});
  await member.shows([]);
  stop();
  member.close();
});

// witness: packages/client-runtime/src/data/projections/hqTakeOver.ts | shown.kind === "failed" && shown.id === started.operationId → false
it("AD-TAKEOVER-FAILED: A token whose replacement failed is offered again; breaks: its row says it is being replaced until the page is opened anew", async () => {
  const member = page(() => [MATE_KEY]);
  member.navigation({});
  const stop = member.host.demand(KEY);
  await member.shows(["key: offered"]);
  const id = await member.host.replace(KEY, "key");
  member.navigation({ mate: { id, kind: "mate_handover" } });
  await member.shows(["key: mate_handover"]);
  const failure = { step: "key", code: "busy", at: "2026-01-01T00:00:00.000Z", origin: "hq" };
  member.navigation({ mate: { id, kind: "mate_handover", failure } });
  await member.shows(["key: offered"]);
  stop();
  member.close();
});
