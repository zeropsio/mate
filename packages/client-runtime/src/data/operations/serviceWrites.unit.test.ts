import type { ProcessStatus } from "../../zerops/platformStatus.ts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { liveZerops, ORG, processValue, zeropsVersion } from "../__fixtures__/account.ts";
import { accountOf, progressOf, zeropsOperations } from "../__fixtures__/operations.ts";
import { detailScopeOf, makeDetailDemands, type DetailDemand } from "../demand.ts";
import { historyScope, processScope, runningScope } from "../families/process.ts";
import type { AccountStore } from "../store.ts";
import { ZeropsApiError } from "../../zerops/errors.ts";
import { serviceRestartExecutor } from "./executors/vaultWrites.ts";
import { makeZeropsExecutor } from "./executors/zerops.ts";
import { makeOperations } from "./coordinator.ts";
import { holdStandingDemands } from "./standing.ts";

const RESTART = { kind: "service-restart", orgId: ORG, projectId: "p1", serviceId: "s1" } as const;

const account = () =>
  accountOf(liveZerops({ running: [], services: [{ id: "s1", projectId: "p1" }] }));

const processRow = (
  store: AccountStore,
  id: string,
  status: ProcessStatus,
  version: number,
  serviceId = "s1",
  actionName = "stack.restart",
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
        }),
        revision: zeropsVersion(version),
      },
    ],
  });

// witness: packages/client-runtime/src/data/operations/executors/vaultWrites.ts | verb(() => platform.restartService(intent.serviceId)) → verb(() => platform.restartService(intent.serviceId).catch(() => platform.restartService(intent.serviceId)))
it.effect(
  "OP7: After a lost answer a service restart adopts only a restart running for its own service and is never sent again",
  () =>
    Effect.gen(function* () {
      const store = account();
      const calls: string[] = [];
      const operations = zeropsOperations(
        store,
        serviceRestartExecutor({
          restartService: async (id) => {
            calls.push(id);
            throw new ZeropsApiError("No answer.", "network");
          },
        }),
      );
      yield* operations.submit(RESTART);
      processRow(store, "proc-other", "RUNNING", 1, "s2");
      yield* operations.retry("r1");
      expect(progressOf(store)).toEqual({ stage: "uncertain", next: "ask-owner-again" });
      processRow(store, "proc-restart", "RUNNING", 1);
      yield* operations.retry("r1");
      expect(progressOf(store)).toEqual({ stage: "reflected", operationId: "proc-restart" });
      expect(calls).toEqual(["s1"]);
    }),
);

// witness: packages/client-runtime/src/data/operations/processEnd.ts | intent.kind === "delete-service" || effectProcessOf(intent) !== null → intent.kind === "delete-service"
it.effect(
  "OP-FOLLOW-ADOPTED: A restart or deletion follows its process by id until it ends, even after a lost answer",
  () =>
    Effect.gen(function* () {
      for (const kind of ["service-restart", "mate-restart", "delete-service"] as const) {
        for (const answer of ["direct", "lost", "ended first", "lost after end"] as const) {
          if (kind === "delete-service" && answer === "lost after end") continue;
          const store = accountOf(
            liveZerops({
              running: [],
              projects: [{ id: "p1" }],
              services: [{ id: "s1", projectId: "p1", status: "STOPPED" }],
            }),
          );
          const demands = makeDetailDemands({ demanded: () => undefined });
          const demandDetail = (demand: DetailDemand) => demands.hold(detailScopeOf(ORG, demand));
          const revalidate = () => undefined;
          const stop = holdStandingDemands({ store, demandDetail, revalidate });
          const id = "proc";
          const actionName = kind === "delete-service" ? "stack.delete" : "stack.restart";
          const zerops = makeZeropsExecutor({
            client: {
              door: async <T>() => {
                if (answer === "ended first")
                  processRow(store, id, "FINISHED", 2, "s1", actionName);
                if (answer === "lost" || answer === "lost after end") {
                  if (kind === "delete-service")
                    processRow(store, id, "RUNNING", 1, "s1", actionName);
                  throw new ZeropsApiError("No answer.", "network");
                }
                return { id } as T;
              },
            },
            store,
            active: () => true,
            viewerOf: () => ({ id: ORG, name: "Org", membershipId: "member", roleCode: "ADMIN" }),
            demandDetail,
            revalidate,
            vaultReceipt: async () => undefined,
            serviceDeletion: async () => ({ deletable: true, reason: null }),
            readDetail: async (demand) => {
              const value = processValue({
                id,
                projectId: "p1",
                actionName,
                serviceStackIds: ["s1"],
                status: answer === "lost after end" ? "FINISHED" : "RUNNING",
              });
              store.dispatch({
                kind: "baseline-commit",
                scope: detailScopeOf(ORG, demand),
                generation: 0,
                via: "zerops-read",
                members: [id],
                rows: [{ family: "process", id, value, revision: zeropsVersion(1) }],
              });
              return true;
            },
          });
          const operations = makeOperations({ store, executors: { zerops }, makeId: () => "r1" });
          yield* operations.submit({ ...RESTART, kind });
          if (answer === "direct" || answer === "lost") {
            expect(demands.scopes(), `${kind} ${answer}`).toEqual([
              historyScope(ORG, "p1"),
              processScope(ORG, id),
            ]);
            processRow(store, id, "FINISHED", 2, "s1", actionName);
          }
          expect(progressOf(store)).toEqual({
            stage: "done",
            outcome: "succeeded",
            operationId: id,
          });
          expect(demands.scopes()).toEqual([]);
          stop();
        }
      }
    }),
);
