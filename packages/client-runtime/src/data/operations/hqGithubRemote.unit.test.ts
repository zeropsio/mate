import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { HqError } from "../../zerops/hq/client.ts";
import { hqRefusalWords } from "../../zerops/hq/refusals.ts";
import { afterResends } from "../__fixtures__/operations.ts";
import { hqAppDetailScope, type HqAppDetailValue } from "../families/hqAppDetail.ts";
import { operationProgress } from "../projections/operation.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { makeOperations } from "./coordinator.ts";
import { makeHqExecutor, type HqWrites } from "./executors/hq.ts";

const ID = "f0b1f7ae-2a5e-4a0b-9d5e-6a1f3f0f7c11";
const connect = {
  kind: "connect-git-remote-via-app",
  orgId: "org",
  appId: "shop",
  id: ID,
  repo: "web",
  repository: "acme/web",
  githubAppId: 7,
} as const;

function operationsOf(store: AccountStore, startConnect: HqWrites["startConnect"]) {
  return makeOperations({
    store,
    makeId: () => ID,
    executors: { hq: makeHqExecutor({ apiOf: () => ({ startConnect }) as unknown as HqWrites }) },
  });
}

/** HQ's app-detail stream saying one value of the application. */
function told(store: AccountStore, revision: number, value: HqAppDetailValue) {
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [{ scope: hqAppDetailScope("org", "shop"), generation: 0 }],
    reset: false,
    rows: [
      {
        family: "hqAppDetail",
        id: `shop/${value.kind}`,
        revision: { kind: "hq", incarnation: "i", revision },
        value,
      },
    ],
    removals: [],
  });
}

/** The repository's record shows it connected to `acme/web` through the app since `keptAt`. */
const mirrored = (store: AccountStore, revision: number, keptAt: string) =>
  told(store, revision, {
    kind: "repos",
    value: [
      {
        role: "project",
        name: "web",
        mainHead: null,
        updatedAt: keptAt,
        main: { branch: "main", head: null, movedAt: null, movedBy: null },
        remote: {
          url: "https://github.com/acme/web",
          repositoryId: "1",
          keptAt,
          keptBy: "u1",
          expiresAt: null,
          invalidSince: null,
          via: "app",
          githubAppId: 7,
        },
      },
    ],
  });

/** Where HQ says the connection stands. */
function connects(
  store: AccountStore,
  revision: number,
  standing: Pick<
    Extract<HqAppDetailValue, { readonly kind: "connects" }>["value"][number],
    "state" | "refused"
  >,
) {
  told(store, revision, {
    kind: "connects",
    value: [{ id: ID, repo: "web", by: "u1", at: "2026-01-01T00:00:00Z", ...standing }],
  });
}

// witness: packages/client-runtime/src/data/operations/hqGithubRemote.ts | if (end?.state === "failed") → if (end?.state === undefined)
it.effect(
  "OP-CONNECT-END: A connection through a GitHub app that HQ took goes on while HQ says it runs, and ends in the words of the refusal HQ recorded; breaks: the dialog says Saving… for good, or says connected, where GitHub refused",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const progress = () => operationProgress.derive(readsOfState(store.state()), ID);
      yield* operationsOf(store, async () => undefined).submit(connect, ID);
      connects(store, 1, { state: "running" });
      expect(progress().stage).toBe("accepted");
      const refused = { code: "remote_refused", reason: "repository_archived" };
      connects(store, 2, { state: "failed", refused });
      expect(progress()).toMatchObject({
        stage: "done",
        outcome: "failed",
        reason: hqRefusalWords(refused),
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/hqGithubRemote.ts | replacedKeptAt == null || Date.parse(remote.keptAt) → true || Date.parse(remote.keptAt)
it.effect(
  "OP-CONNECT-SAME: A connection to the repository the record already shows goes on until HQ ends it or the record shows a newer one; breaks: the press counts the connection it replaces as its own, and GitHub's refusal is never said",
  () =>
    Effect.gen(function* () {
      const before = "2026-12-01T08:00:00.5Z";
      const intent = { ...connect, keptAt: before };
      const store = makeAccountStore(AtomRegistry.make());
      const progress = () => operationProgress.derive(readsOfState(store.state()), ID);
      // One moment, written by two reads of HQ.
      mirrored(store, 1, "2026-12-01T08:00:00.500Z");
      yield* operationsOf(store, async () => undefined).submit(intent, ID);
      expect(progress().stage).toBe("accepted");
      const refused = { code: "remote_refused", reason: "repository_archived" };
      connects(store, 2, { state: "failed", refused });
      expect(progress()).toMatchObject({ stage: "done", outcome: "failed" });

      const newer = makeAccountStore(AtomRegistry.make());
      yield* operationsOf(newer, async () => undefined).submit(intent, ID);
      mirrored(newer, 1, "2026-12-02T08:00:00Z");
      expect(operationProgress.derive(readsOfState(newer.state()), ID)).toMatchObject({
        stage: "done",
        outcome: "succeeded",
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/hqGithubRemote.ts | replayByRequestId: true as const, →
it.effect(
  "OP-CONNECT-AGAIN: A connection whose answer was lost is sent again under the press's own id, whether HQ creates the repository or it stands on GitHub already; breaks: a press after a lost answer makes a second repository on GitHub",
  () =>
    Effect.gen(function* () {
      const asked: unknown[] = [];
      const { repository: _repository, githubAppId: _githubAppId, ...place } = connect;
      const create = {
        ...place,
        kind: "create-git-remote-via-app",
        installationId: 3,
        account: "acme",
        name: "web",
      } as const;
      for (const intent of [connect, create]) {
        let lost = true;
        const operations = operationsOf(
          makeAccountStore(AtomRegistry.make()),
          async (_appId, repo, request) => {
            asked.push({ repo, request });
            if (lost) {
              lost = false;
              throw new HqError({ kind: "uncertain", code: "network", message: "lost" });
            }
          },
        );
        yield* afterResends(operations.submit(intent, ID));
      }
      const found = { repo: "web", request: { id: ID, repository: "acme/web", githubAppId: 7 } };
      const made = { repo: "web", request: { id: ID, installationId: 3, name: "web" } };
      expect(asked).toEqual([found, found, made, made]);
    }),
);
