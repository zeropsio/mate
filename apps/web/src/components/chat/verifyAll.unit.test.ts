import {
  operationLineWords,
  reduceZeropsOperations,
  type ZeropsOperation,
} from "@t3tools/client-runtime/zerops/model";
import { expect, it } from "vite-plus/test";

import { deriveOutcome, unrecoveredFailures } from "./conversation.logic";

type Check = { readonly name: string; readonly status: string; readonly detail?: string };

const passes: Check = { name: "service_running", status: "pass" };
const down: Check = { name: "service_running", status: "fail", detail: "service is STOPPED" };
const noHomePage = {
  name: "http_public",
  status: "fail",
  detail: "HTTP 404: Not Found",
  httpStatus: 404,
};

const service = (hostname: string, status: string, checks: ReadonlyArray<Check>) => ({
  hostname,
  type: "runtime",
  status,
  checks,
});

const verified = (
  input: Record<string, unknown>,
  document: Record<string, unknown>,
): ZeropsOperation => {
  const id = JSON.stringify(document);
  const [operation] = reduceZeropsOperations(
    [
      {
        id,
        turnId: "turn",
        toolName: "zerops_verify",
        input,
        status: "completed",
        resultText: id,
        truncated: false,
        startedAt: "2026-12-26T23:00:00.000Z",
        settledAt: "2026-12-26T23:00:10.000Z",
        anchorActivityId: "call",
        rowIds: new Set(["call"]),
        agentInternal: false,
      },
    ],
    { projectId: "project", builds: () => "unobservable" },
  ).operations;
  return operation!;
};

const all = (status: string, summary: string, ...services: ReadonlyArray<object>) =>
  verified({}, { summary, status, services });
const one = (hostname: string, status: string, checks: ReadonlyArray<Check>) =>
  verified({ serviceHostname: hostname }, service(hostname, status, checks));

const tiles = (...operations: ReadonlyArray<ZeropsOperation>) =>
  (
    deriveOutcome({
      turn: {
        key: "turn",
        live: false,
        limitOnly: false,
        span: { opener: null },
        stretches: [{ entries: operations.map((operation) => ({ kind: "operation", operation })) }],
      } as unknown as Parameters<typeof deriveOutcome>[0]["turn"],
      landed: [],
      stoodBy: [],
    })?.live ?? []
  ).map(({ hostname, word, failure }) => [hostname, word, failure?.reason ?? null]);

const db = service("db", "healthy", [passes]);
const apiDown = all("degraded", "1/2 healthy", service("api", "unhealthy", [down]), db);

// witness: packages/client-runtime/src/zerops/operations/phrases.ts | "degraded", → "slow",
it("CS-VERIFYALL: A check of every service fails where one of them is degraded or down, and its line counts them; breaks: the card says Healthy over a service that is down", () => {
  const degraded = all("degraded", "1/2 healthy", service("api", "degraded", [passes, down]), db);
  const fine = all("healthy", "1/1 healthy", db);
  expect(
    [apiDown, degraded, fine].map((operation) => [operation.phase, operationLineWords(operation)]),
  ).toEqual([
    ["failed", "1 of 2 services healthy"],
    ["failed", "1 of 2 services healthy"],
    ["done", "1 service healthy"],
  ]);
});

// witness: packages/client-runtime/src/zerops/model/verifyAll.ts | steps: step.checks ?? [], → steps: [],
it("CS-VERIFYALLTILES: What a check of every service found stands at the service it is about, in its own check's words, until a later check finds that service well; a service that only has no home page is not broken; breaks: the turn ends on all services Healthy over one that is down, or on a fault already repaired", () => {
  const wellAgain = one("api", "healthy", [passes]);
  expect({
    down: tiles(apiDown),
    wellFirst: tiles(all("healthy", "1/1 healthy", db), apiDown),
    repaired: tiles(apiDown, wellAgain),
    noHomePage: tiles(all("degraded", "1/2 healthy", service("api", "degraded", [noHomePage]), db)),
    fine: tiles(all("healthy", "1/1 healthy", db)),
  }).toEqual({
    down: [["api", "Not healthy", "Service running: service is STOPPED"]],
    wellFirst: [["api", "Not healthy", "Service running: service is STOPPED"]],
    repaired: [["api", "Healthy", null]],
    noHomePage: [],
    fine: [["all services", "Healthy", null]],
  });
});

// witness: apps/web/src/components/chat/conversation.logic.ts | operation.kind === "verify" ? rest.flatMap((later) => later.services ?? [later]) : rest; → rest;
it("CS-VERIFYALLRECOVERED: A failed check of every service stands no more once each service it found broken passed a later check, alone or among all; breaks: a finished run keeps a failed step for a service that was repaired", () => {
  const wellAgain = one("api", "healthy", [passes]);
  const allWell = all("healthy", "2/2 healthy", service("api", "healthy", [passes]), db);
  expect({
    stands: unrecoveredFailures([apiDown]).length,
    another: unrecoveredFailures([apiDown, one("db", "healthy", [passes])]).length,
    alone: unrecoveredFailures([apiDown, wellAgain]).length,
    amongAll: unrecoveredFailures([apiDown, allWell]).length,
    oneThenAll: unrecoveredFailures([one("api", "unhealthy", [down]), allWell]).length,
  }).toEqual({ stands: 1, another: 1, alone: 0, amongAll: 0, oneThenAll: 0 });
});

// witness: apps/web/src/components/chat/conversation.logic.ts | unrecoveredFailures([service, ...after]).includes(service) → unrecoveredFailures([service, ...after]).length > 0
it("CS-VERIFYALLOTHER: A failed check of every service stands no more once its broken service passed, whatever else breaks after; breaks: a repaired step keeps its failure because another service went down later", () => {
  const apiWell = service("api", "healthy", [passes]);
  const dbDown = all("degraded", "1/2 healthy", apiWell, service("db", "unhealthy", [down]));
  expect(unrecoveredFailures([apiDown, one("api", "healthy", [passes]), dbDown])).toEqual([dbDown]);
});
