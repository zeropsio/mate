import type { ProcessStatus } from "../../zerops/platformStatus.ts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { ZeropsApiError } from "../../zerops/errors.ts";
import { liveZerops, ORG, processValue, zeropsVersion } from "../__fixtures__/account.ts";
import { accountOf, progressOf, zeropsOperations } from "../__fixtures__/operations.ts";
import { detailScopeOf, makeDetailDemands } from "../demand.ts";
import { processScope, runningScope } from "../families/process.ts";
import { projectServicesScope } from "../families/service.ts";
import { operationEnd } from "../projections/operationEnd.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { cancelBuildExecutor } from "./executors/pipelineWrites.ts";
import { deleteServiceExecutor, enableSubdomainAccessExecutor } from "./executors/serviceWrites.ts";
import { holdStandingDemands } from "./standing.ts";

const lost = () => new ZeropsApiError("No answer.", "network");

const processRow = (
  store: AccountStore,
  id: string,
  serviceId: string,
  actionName: string,
  status: ProcessStatus,
  version: number,
  finished?: string,
) =>
  store.dispatch({
    kind: "rows",
    scope: runningScope(ORG),
    generation: 1,
    method: "push",
    via: "zerops-realtime",
    rows: [
      {
        family: "process",
        id,
        value: processValue({
          id,
          projectId: "p1",
          status,
          actionName,
          serviceStackIds: [serviceId],
          ...(finished === undefined ? {} : { finished }),
        }),
        revision: zeropsVersion(version),
      },
    ],
  });

const serviceRow = (store: AccountStore, id: string, subdomainAccess: boolean, version: number) =>
  store.dispatch({
    kind: "rows",
    scope: projectServicesScope(ORG, "p1"),
    generation: 1,
    method: "push",
    via: "zerops-realtime",
    rows: [
      {
        family: "service",
        id,
        value: { id, projectId: "p1", name: id, status: "ACTIVE", subdomainAccess },
        revision: zeropsVersion(version),
      },
    ],
  });

// witness: packages/client-runtime/src/data/operations/deleteService.ts | process.serviceStackIds.includes(intent.serviceId) → process.serviceStackIds.includes(intent.projectId)
it.effect(
  "OP68: After a lost answer a service deletion adopts only a deletion running for that service",
  () =>
    Effect.gen(function* () {
      const store = accountOf(
        liveZerops({ running: [], services: [{ id: "s1", projectId: "p1" }] }),
      );
      const operations = zeropsOperations(
        store,
        deleteServiceExecutor({
          deleteService: async () => {
            throw lost();
          },
        }),
      );
      yield* operations.submit({
        kind: "delete-service",
        orgId: ORG,
        projectId: "p1",
        serviceId: "s1",
      });
      processRow(store, "other", "s2", "stack.delete", "RUNNING", 1);
      yield* operations.retry("r1");
      expect(progressOf(store)).toEqual({ stage: "uncertain", next: "ask-owner-again" });
      processRow(store, "own", "s1", "stack.delete", "RUNNING", 1);
      yield* operations.retry("r1");
      expect(progressOf(store)).toEqual({ stage: "reflected", operationId: "own" });
    }),
);

// witness: packages/client-runtime/src/data/operations/cancelBuild.ts | new Set(["CANCELING", "CANCELED"]) → new Set(["CANCELED"])
it.effect(
  "OP69: After a lost answer a canceled build is adopted only when its own process says it is canceling",
  () =>
    Effect.gen(function* () {
      const store = accountOf(
        liveZerops({ running: [{ id: "build", projectId: "p1", status: "RUNNING" }] }),
      );
      const operations = zeropsOperations(
        store,
        cancelBuildExecutor({
          cancelBuild: async () => {
            throw lost();
          },
        }),
      );
      yield* operations.submit({
        kind: "cancel-build",
        orgId: ORG,
        projectId: "p1",
        appVersionId: "version",
        processId: "build",
      });
      processRow(store, "other", "s2", "build", "CANCELING", 1);
      yield* operations.retry("r1");
      expect(progressOf(store)).toEqual({ stage: "uncertain", next: "ask-owner-again" });
      processRow(store, "build", "s1", "build", "CANCELING", 2);
      yield* operations.retry("r1");
      expect(progressOf(store)).toMatchObject({ stage: "done", outcome: "succeeded" });
    }),
);

// witness: packages/client-runtime/src/data/operations/addressWrites.ts | service.value.subdomainAccess === enabled → service.value.subdomainAccess !== enabled
it.effect(
  "OP70: After a lost answer opening a subdomain is adopted only when that service is open",
  () =>
    Effect.gen(function* () {
      const store = accountOf(
        liveZerops({
          running: [],
          services: [
            { id: "s1", projectId: "p1", subdomainAccess: false },
            { id: "s2", projectId: "p1", subdomainAccess: false },
          ],
        }),
      );
      const operations = zeropsOperations(
        store,
        enableSubdomainAccessExecutor({
          enableSubdomainAccess: async () => {
            throw lost();
          },
        }),
      );
      yield* operations.submit({
        kind: "enable-subdomain-access",
        orgId: ORG,
        projectId: "p1",
        serviceId: "s1",
      });
      serviceRow(store, "s2", true, 2);
      yield* operations.retry("r1");
      expect(progressOf(store)).toEqual({ stage: "uncertain", next: "ask-owner-again" });
      serviceRow(store, "s1", true, 2);
      yield* operations.retry("r1");
      expect(progressOf(store)).toMatchObject({ stage: "done", outcome: "succeeded" });
    }),
);

// witness: packages/client-runtime/src/data/operations/standing.ts | processesEnded ? reflection : observed → observed
it.effect(
  "OP-PROCESS-REFLECTION: Once the address process finishes, the wait depends on the service read that confirms the change",
  () =>
    Effect.gen(function* () {
      for (const first of ["process", "refusal", "service"] as const) {
        const store = accountOf(
          liveZerops({
            running: [],
            services: [{ id: "s1", projectId: "p1", subdomainAccess: false }],
          }),
        );
        const operations = zeropsOperations(
          store,
          enableSubdomainAccessExecutor({
            enableSubdomainAccess: async () => ({ processId: "turn-on" }),
          }),
        );
        const requestId = yield* operations.submit({
          kind: "enable-subdomain-access",
          orgId: ORG,
          projectId: "p1",
          serviceId: "s1",
        });
        const end = () =>
          operationEnd.derive(readsOfState(store.state()), { requestId, orgId: ORG });
        const finish = () =>
          processRow(store, "turn-on", "s1", "stack.enableSubdomainAccess", "FINISHED", 2);
        const refuse = () =>
          store.dispatch({
            kind: "stream",
            key: detailScopeOf(ORG, { family: "service", listing: "service", ownerId: "s1" }),
            now: 0,
            event: {
              kind: "fault",
              fault: { outcome: "authoritative-denial", message: "Access denied." },
              jitter: 0,
            },
          });
        if (first === "service") {
          const demands = makeDetailDemands({ demanded: () => undefined });
          const stop = holdStandingDemands({
            store,
            demandDetail: (demand) => demands.hold(detailScopeOf(ORG, demand)),
            revalidate: () => {},
          });
          serviceRow(store, "s1", true, 2);
          expect(end()).toMatchObject({ stage: "done", outcome: "succeeded" });
          expect(demands.scopes()).toContain(processScope(ORG, "turn-on"));
          finish();
          expect(demands.scopes()).toEqual([]);
          stop();
          continue;
        }
        if (first === "process") finish();
        else refuse();
        expect(end()).toBeNull();
        if (first === "process") refuse();
        else finish();
        expect(end()).toEqual({ stage: "unobserved" });
      }
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/serviceWrites.ts | { family: "service", id: intent.serviceId }, opening) → { family: "service", id: intent.serviceId }, undefined)
it.effect(
  "OP137: An accepted Zerops address switch stays in flight while the service read predates the write",
  () =>
    Effect.gen(function* () {
      const store = accountOf(
        liveZerops({
          running: [],
          services: [
            {
              id: "s1",
              projectId: "p1",
              subdomainAccess: false,
              lastUpdate: "2026-10-05T18:49:08Z",
            },
          ],
        }),
      );
      const operations = zeropsOperations(
        store,
        enableSubdomainAccessExecutor({
          enableSubdomainAccess: async () => ({ processId: "turn-on" }),
        }),
      );
      yield* operations.submit({
        kind: "enable-subdomain-access",
        orgId: ORG,
        projectId: "p1",
        serviceId: "s1",
      });
      expect(progressOf(store)).toEqual({ stage: "accepted", operationId: "turn-on" });
      processRow(
        store,
        "turn-on",
        "s1",
        "stack.enableSubdomainAccess",
        "FINISHED",
        2,
        "2026-10-05T18:49:10Z",
      );
      expect(progressOf(store)).toEqual({ stage: "accepted", operationId: "turn-on" });
      serviceRow(store, "s1", true, 2);
      expect(progressOf(store)).toMatchObject({ stage: "done", outcome: "succeeded" });
    }),
);
