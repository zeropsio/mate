import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { githubSendRefusalWords } from "../../zerops/hq/refusals.ts";
import { hqAppDetailScope, type HqAppDetailValue } from "../families/hqAppDetail.ts";
import { operationProgress } from "../projections/operation.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { makeOperations } from "./coordinator.ts";
import { makeHqExecutor, type HqWrites } from "./executors/hq.ts";

const ID = "5d1c6a52-93a4-4f0e-8d55-0c7f1f4e2b10";
const HEAD = "a".repeat(40);
const sendIntent = {
  kind: "send-change-to-github",
  orgId: "org",
  appId: "shop",
  id: ID,
  change: 13,
  repo: "app",
  repository: "acme/shop",
  branch: "mate/13-checkout",
  title: "Checkout takes cards",
  body: "",
  seen: HEAD,
} as const;

type Send = Extract<HqAppDetailValue, { readonly kind: "githubSends" }>["value"][number];

/** HQ's app-detail stream saying where the send stands. */
function sends(store: AccountStore, revision: number, standing: Partial<Send>) {
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [{ scope: hqAppDetailScope("org", "shop"), generation: 0 }],
    reset: false,
    rows: [
      {
        family: "hqAppDetail",
        id: "shop/githubSends",
        revision: { kind: "hq", incarnation: "i", revision },
        value: {
          kind: "githubSends",
          value: [
            {
              id: ID,
              change: 13,
              repo: "app",
              repository: "acme/shop",
              branch: "mate/13-checkout",
              head: HEAD,
              state: "running",
              by: "u1",
              at: "2027-01-02T10:00:00Z",
              ...standing,
            },
          ],
        },
      },
    ],
    removals: [],
  });
}

// witness: packages/client-runtime/src/data/operations/hqGithubSend.ts | if (send?.state === "failed") → if (send?.state === undefined)
it.effect(
  "OP-SEND-END: A send to GitHub that HQ took goes on while HQ's detail shows it running, is over once it shows it done, and ends failed in the send's own words of the refusal HQ recorded; breaks: the card spins for good, or says the pull request opened where GitHub refused the branch",
  () =>
    Effect.gen(function* () {
      const run = (store: AccountStore) =>
        makeOperations({
          store,
          makeId: () => ID,
          executors: {
            hq: makeHqExecutor({
              apiOf: () => ({ startGithubSend: async () => undefined }) as unknown as HqWrites,
            }),
          },
        }).submit(sendIntent, ID);
      const progress = (store: AccountStore) =>
        operationProgress.derive(readsOfState(store.state()), ID);

      const failing = makeAccountStore(AtomRegistry.make());
      yield* run(failing);
      sends(failing, 1, {});
      expect(progress(failing).stage).toBe("accepted");
      const refused = { code: "remote_refused", reason: "branch_taken" };
      sends(failing, 2, { state: "failed", refused });
      expect(progress(failing)).toMatchObject({
        stage: "done",
        outcome: "failed",
        reason: githubSendRefusalWords(refused),
      });

      const done = makeAccountStore(AtomRegistry.make());
      yield* run(done);
      sends(done, 1, {
        state: "done",
        pullRequest: { number: 412, url: "https://github.com/acme/shop/pull/412" },
      });
      expect(progress(done)).toMatchObject({ stage: "done", outcome: "succeeded" });
    }),
);
