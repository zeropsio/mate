import { expect, it } from "vite-plus/test";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { HqAccessOperation } from "@t3tools/shared/hqAccessOperation";
import { HqOperationFailure } from "@t3tools/shared/hqOperationFailure";
import { HqBirthOperation } from "../../zerops/hq/client.ts";
import {
  accessLostLine,
  operationFailureDetails,
  operationFailureWords,
  platformErrorLine,
  waitingWords,
} from "../../zerops/hq/operationFailure.ts";

const at = "2026-11-09T11:04:31.000Z";
const failure = (origin: string, code: string, words?: string | null): HqOperationFailure => ({
  step: "create",
  code,
  at,
  origin,
  ...(words === undefined ? {} : { zerops: { words, status: 403, error: null, request: null } }),
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | if (failure.origin === "zerops") → if (failure.origin !== "")
it("PJ128: A stopped operation reads by who stopped it: Zerops' refusal as Zerops' own words or its code, a failed Zerops process and HQ's own stop each as their own sentence, and a code or origin this build does not know as the code; breaks: HQ's stop or a failed build is blamed on a refusal by Zerops, or Zerops' reason hides behind a code", () => {
  const byOrigin = [
    failure("zerops", "several_containers", null),
    failure("zerops_process", "several_containers"),
    failure("hq", "several_containers"),
  ].map((each) => operationFailureWords(each, "birth"));
  expect(new Set(byOrigin).size).toBe(3);

  const refused = operationFailureWords(
    failure("zerops", "v1", "the project limit is reached"),
    "birth",
  );
  expect(refused).toContain("the project limit is reached");
  expect(refused).not.toContain("v1");
  expect(operationFailureWords(failure("zerops", "v1", null), "birth")).toContain("v1");

  // HQ's stops in spec/protocol.md under Operation failures, including delete_app refusals
  // and environment stops from the project placement, recipe and deploy-token steps.
  const hqCodes = [
    "project_create_failed",
    "token_expired",
    "access_lost",
    "zerops_not_answering",
    "superseded",
    "ended",
    "several_containers",
    "isolation_blocked",
    "maker_project_hidden",
    "another_persons_chief",
    "chief_already_registered",
    "token_delete_refused",
    "project_write_in_flight",
    "project_not_gone",
    "app_has_mate",
    "app_not_found",
    "mate_service_unknown",
    "deploy_token_mint_failed",
    "deploy_token_keep_failed",
    "placed_or_production_taken",
    "access_not_allowed",
    "client_outdated",
    "environment_name_taken",
    "environment_not_found",
    "invalid_recipe",
    "deploy_token_refused",
    "not_member",
    "changed_meanwhile",
    "not_invited",
    "invitation_moved",
    "names_required",
    "busy",
    "renamed_since",
    "rename_refused",
    "project_gone",
    "project_in_other_organisation",
    "renames_left",
    "effect_failed",
    "grant_lost",
    "role_gives_project",
    "project_stays_hidden",
    "project_owner_stays",
  ];
  const isolation = operationFailureWords(failure("hq", "isolation_blocked"), "birth");
  expect(isolation).toContain("sshIsolation or envIsolation");
  expect(isolation).toContain("Remove that rule");
  for (const code of hqCodes)
    expect(operationFailureWords(failure("hq", code), "birth")).not.toBe(
      operationFailureWords(failure("v3", code), "birth"),
    );
  expect(operationFailureWords(failure("zerops_process", "build_failed"), "birth")).not.toContain(
    "build_failed",
  );

  for (const unknown of [
    failure("zerops", "v2", null),
    failure("zerops_process", "v2"),
    failure("hq", "v2"),
    failure("v3", "v2"),
    failure("v3", "token_expired"),
  ])
    expect(operationFailureWords(unknown, "birth")).toContain(unknown.code);
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | if (failure.tokenIds !== undefined && failure.tokenIds.length > 0) return failure.tokenIds; → if (failure.tokenIds !== undefined && failure.tokenIds.length > 0) return failure.tokenIds.slice(0, 1);
it("PJ164: An HQ stop names the deploy token ids HQ sent and what the person does next, whatever its code; breaks: a person is not told which token to delete, or reads a known HQ code", () => {
  const cases: ReadonlyArray<readonly [HqOperationFailure, string]> = [
    [
      {
        step: "key",
        code: "ended",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
        tokenId: "T9",
      },
      "It was ended while it waited. Anything it made stays and can be deleted, and a request already at Zerops may still finish. Delete token T9 in Platform.",
    ],
    [
      {
        step: "key",
        code: "deploy_token_mint_failed",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
        tokenId: "T9",
      },
      "Zerops' answer about the new deploy token was lost, and Zerops lists none. Delete token T9 in Platform, then start it again.",
    ],
    [
      {
        step: "key",
        code: "token_delete_refused",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
        tokenIds: ["T9", "T10"],
      },
      "Only an organization owner can delete this environment's deploy token. Delete tokens T9, T10 in Platform.",
    ],
    [
      { step: "key", code: "ended", at: "2026-11-27T15:00:00.000Z", origin: "hq" },
      "It was ended while it waited. Anything it made stays and can be deleted, and a request already at Zerops may still finish.",
    ],
    [
      {
        step: "key",
        code: "future_code",
        at: "2026-11-27T15:00:00.000Z",
        origin: "zerops",
        tokenId: "T9",
      },
      "Zerops refused: future_code",
    ],
    [
      { step: "key", code: "token_delete_refused", at: "2026-11-27T15:00:00.000Z", origin: "hq" },
      "Only an organization owner can delete this environment's deploy token.",
    ],
    [
      {
        step: "key",
        code: "token_delete_refused",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
        tokenId: "T1",
      },
      "Only an organization owner can delete this environment's deploy token. Delete token T1 in Platform.",
    ],
    [
      {
        step: "key",
        code: "token_delete_refused",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
        tokenId: "T1",
        tokenIds: ["T1", "T2"],
      },
      "Only an organization owner can delete this environment's deploy token. Delete tokens T1, T2 in Platform.",
    ],
    [
      {
        step: "key",
        code: "deploy_token_mint_failed",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
      },
      "Zerops' answer about the new deploy token was lost, and Zerops lists none. Start it again.",
    ],
    [
      {
        step: "key",
        code: "deploy_token_keep_failed",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
      },
      "The deploy token could not be kept, so it was deleted in Platform. Start it again.",
    ],
    [
      {
        step: "key",
        code: "deploy_token_mint_failed",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
        tokenId: "T1",
      },
      "Zerops' answer about the new deploy token was lost, and Zerops lists none. Delete token T1 in Platform, then start it again.",
    ],
    [
      {
        step: "key",
        code: "deploy_token_keep_failed",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
        tokenIds: ["T1", "T2"],
      },
      "The deploy token could not be kept, so it was deleted in Platform. Delete tokens T1, T2 in Platform, then start it again.",
    ],
    [
      {
        step: "key",
        code: "token_delete_refused",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
        tokenId: "T1",
        tokenIds: [],
      },
      "Only an organization owner can delete this environment's deploy token. Delete token T1 in Platform.",
    ],
    [
      {
        step: "key",
        code: "token_delete_refused",
        at: "2026-11-27T15:00:00.000Z",
        origin: "zerops",
        tokenId: "T1",
      },
      "Zerops refused: token_delete_refused",
    ],
    [
      {
        step: "key",
        code: "project_not_gone",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
        tokenId: "T1",
      },
      "Zerops still lists the project after its deletion ended. Delete token T1 in Platform.",
    ],
    [
      {
        step: "key",
        code: "token_delete_refused",
        at: "2026-11-27T15:00:00.000Z",
        origin: "new_origin",
        tokenId: "T1",
      },
      "It stopped: token_delete_refused",
    ],
    [
      { step: "key", code: "future_code", at: "2026-11-27T15:00:00.000Z", origin: "hq" },
      "It stopped: future_code",
    ],
    [
      {
        step: "key",
        code: "future_code",
        at: "2026-11-27T15:00:00.000Z",
        origin: "hq",
        tokenIds: ["T9", "T10"],
      },
      "It stopped: future_code Delete tokens T9, T10 in Platform.",
    ],
  ];
  for (const [input, words] of cases)
    expect(operationFailureWords(input, "deploy_key")).toBe(words);

  const withIds = {
    step: "key",
    code: "token_delete_refused",
    at: "2026-11-27T15:00:00.000Z",
    origin: "hq",
    tokenId: "T1",
    tokenIds: ["T1", "T2"],
  };
  const decode = Schema.decodeUnknownSync(HqOperationFailure);
  expect(decode(withIds)).toEqual(withIds);
  expect(decodeFailure(withIds)).toEqual(withIds);
  const withoutIds = {
    step: "key",
    code: "token_delete_refused",
    at: "2026-11-27T15:00:00.000Z",
    origin: "hq",
  };
  const decodedWithoutIds = decode(withoutIds);
  expect(decodedWithoutIds).toEqual(withoutIds);
  expect(decodedWithoutIds).not.toHaveProperty("tokenId");
  expect(decodedWithoutIds).not.toHaveProperty("tokenIds");
});

/** `mate-hq spec/protocol.md` "Operation failures", its example with a neutral path. */
const refusedCreate = {
  step: "create",
  code: "insufficientPermissions",
  at,
  origin: "zerops",
  zerops: {
    words: "Insufficient permissions",
    status: 403,
    error: {
      code: "insufficientPermissions",
      message: "Insufficient permissions",
      meta: [
        { error: "Insufficient permissions", code: "insufficientPermissions", metadata: null },
      ],
    },
    request: { method: "GET", path: "/project/v4" },
  },
};
const decodeBirthOperation = Schema.decodeUnknownSync(HqBirthOperation);
const decodeFailure = (failure: unknown) =>
  decodeBirthOperation({
    kind: "birth",
    phase: "project_requested",
    at,
    acceptedAt: at,
    failure,
  }).failure!;

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | const DEPLOY_TOKEN_RESTARTS: ReadonlySet<string> = new Set(["deploy_key"]); → const DEPLOY_TOKEN_RESTARTS: ReadonlySet<string> = new Set(["deploy_key", "environment", "put_live"]);
it("PJ-DEPLOY-TOKEN-RESTART: A deploy-token stop says to start it again only for a deploy key's own operation; a Stage's or a Put live's, which already hold their environment, says which tokens to delete and never to start it again; breaks: a Stage or a Put live stopped at its key tells the person to start it again, and HQ refuses the second start", () => {
  const minted = {
    step: "key",
    code: "deploy_token_mint_failed",
    at: "2026-12-16T10:00:00.000Z",
    origin: "hq",
    tokenId: "T9",
  };
  const lost =
    "Zerops' answer about the new deploy token was lost, and Zerops lists none. Delete token T9 in Platform";
  expect(
    ["deploy_key", "environment", "put_live"].map((kind) => operationFailureWords(minted, kind)),
  ).toEqual([`${lost}, then start it again.`, `${lost}.`, `${lost}.`]);
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | return failure.origin === "zerops" ? JSON → return failure.origin !== "" ? JSON
it("PJ129: Zerops' whole answer is given as text for a Zerops refusal and for nothing else; breaks: support gets a sentence without the answer behind it, or Details open on a stop Zerops never answered", () => {
  const details = operationFailureDetails(decodeFailure(refusedCreate));
  for (const part of ["403", "insufficientPermissions", "Insufficient permissions", "/project/v4"])
    expect(details).toContain(part);

  const { request: _request, ...withoutRequest } = refusedCreate.zerops;
  const otherShape = decodeFailure({
    ...refusedCreate,
    zerops: { ...withoutRequest, error: "Insufficient permissions" },
  });
  expect(operationFailureDetails(otherShape)).toContain("Insufficient permissions");

  for (const notZerops of [
    decodeFailure({ step: "import", code: "build_failed", at, origin: "zerops_process" }),
    decodeFailure({ step: "key", code: "token_expired", at, origin: "hq" }),
  ])
    expect(operationFailureDetails(notZerops)).toBeNull();
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | if (failure.origin !== "hq" || failure.code !== ACCESS_LOST) return null; → if (failure.origin !== "hq") return null;
it("PJ145: A birth waiting on lost access has its own line, which differs for a reader HQ offers Continue and never shows HQ's code, and no other failure takes that line; breaks: a person who lost access is told their sign-in ran out, or another stop reads as lost access", () => {
  const lost = { ...failure("hq", "access_lost"), step: "import" };
  const continues = accessLostLine(lost, true);
  const waits = accessLostLine(lost, false);
  expect(continues).not.toBeNull();
  expect(waits).not.toBeNull();
  expect(continues).not.toBe(waits);
  expect(continues).not.toContain(lost.code);
  expect(operationFailureWords(lost, "birth")).not.toContain(lost.code);
  expect(accessLostLine({ ...lost, code: "token_expired" }, true)).toBeNull();
  expect(accessLostLine({ ...lost, origin: "zerops" }, true)).toBeNull();
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | const ZEROPS_NOT_ANSWERING_WORDS = "Zerops has not been answering, so Mate stopped asking."; → const ZEROPS_NOT_ANSWERING_WORDS = "Zerops had an internal error.";
it("PJ151: A read Zerops stopped answering is said as Zerops not answering, never as its internal error; breaks: a person is told Zerops broke when it was only silent.", () => {
  const silent = failure("hq", "zerops_not_answering");
  expect(operationFailureWords(silent, "birth")).not.toContain("internal error");
  expect(operationFailureWords(silent, "birth")).not.toContain(silent.code);
  expect(waitingWords(silent.code).line).not.toContain("internal error");
  expect(waitingWords(silent.code).press).toBe("Try again");
});

// witness: packages/client-runtime/src/zerops/hq/client.ts |         "zerops", →         "zerops_",
it("PJ152: A birth whose Zerops retries are spent decodes with its failure at step `zerops`; breaks: the web refuses the row, draws the birth as running with no Try again, and an application holding it stops updating", () => {
  const spent = { ...failure("hq", "zerops_not_answering"), step: "zerops" };
  const row = Schema.decodeUnknownOption(HqBirthOperation)({
    kind: "birth",
    phase: "project_requested",
    at,
    acceptedAt: at,
    failure: spent,
  });
  expect(Option.getOrNull(row)?.failure?.step).toBe("zerops");
});

// witness: packages/shared/src/hqOperationFailure.ts | zeropsObservation: Schema.optionalKey( → observation: Schema.optionalKey(
it("PJ189: A birth's create failure keeps HQ's optional Zerops observation and its status when supplied; breaks: the web loses the evidence distinguishing no answer from an unexpected reply", () => {
  const stopped = failure("hq", "project_create_failed");
  const decode = Schema.decodeUnknownSync(HqBirthOperation);
  for (const input of [
    { ...stopped, zeropsObservation: { kind: "unavailable" } },
    { ...stopped, zeropsObservation: { kind: "unavailable", status: 503 } },
    { ...stopped, zeropsObservation: { kind: "unexpected_answer", status: 200 } },
    stopped,
  ]) {
    const operation = decode({
      kind: "birth",
      phase: "project_requested",
      at,
      acceptedAt: at,
      failure: input,
    });
    expect(operation.failure).toEqual(input);
  }
});

// witness: packages/shared/src/hqAccessOperation.ts | "invite", "zerops"]), → "invite", "zerops_"]),
it("PJ153: An access change whose Zerops retries are spent decodes with its failure at step `zerops`; breaks: the web refuses the row and draws the change as running with no Try again or End while it holds the person", () => {
  const spent = { ...failure("hq", "zerops_not_answering"), step: "zerops" };
  const row = Schema.decodeUnknownOption(HqAccessOperation)({
    id: "c-1",
    change: { kind: "role", userId: "u-1" },
    operation: { kind: "access", phase: "role_requested", at, acceptedAt: at, failure: spent },
  });
  expect(Option.getOrNull(row)?.operation?.failure?.step).toBe("zerops");
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | if (failure.origin === "zerops" && failure.code === OBSERVATION_REFUSED) → if (failure.origin === "zerops" && failure.code === "")
it("PJ146: A check of an operation that Zerops refused reads in words, never as HQ's internal code; breaks: a person reads `Zerops refused: operation_observation_refused`", () => {
  const refused = failure("zerops", "operation_observation_refused", null);
  expect(operationFailureWords(refused, "birth")).not.toContain(refused.code);
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | ${PLATFORM_ERROR_WAY[way]}` → ${PLATFORM_ERROR_WAY.continue}`
it("PJ141: A Zerops platform error reads as Zerops' fault with the person's project fine, names Continue only for a reader HQ offers it, and a build failed on the person's code keeps its own sentence; breaks: the person is told to fix a project Zerops failed, or is told to Continue where no Continue exists", () => {
  const stopped = { ...failure("zerops_process", "zerops_platform_error"), step: "import" };
  const offersContinue = "Try again when";
  expect(platformErrorLine(stopped, "continue")).toContain(offersContinue);
  expect(platformErrorLine(stopped, "maker-continues")).not.toContain(offersContinue);
  expect(platformErrorLine(stopped, "ended")).not.toContain(offersContinue);
  expect(operationFailureWords(stopped, "birth")).not.toContain(stopped.code);
  expect(operationFailureWords(stopped, "birth")).not.toBe(
    operationFailureWords({ ...stopped, code: "build_failed" }, "birth"),
  );
  expect(platformErrorLine({ ...stopped, code: "build_failed" }, "continue")).toBeNull();
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | if (busy !== undefined) return busy; →
it("PJ-BUSY-KIND: A Mate's stop and start that met a busy project say their own verb; breaks: a refused Stop says a restart stopped", () => {
  const words = ["mate_stop", "mate_start", "mate_restart"].map((kind) =>
    operationFailureWords(failure("hq", "busy"), kind),
  );
  expect(new Set(words).size).toBe(3);
  expect(words[0]).toContain("stop");
  expect(words[0]).not.toContain("restart");
  expect(words[1]).not.toContain("restart");
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | ["mate_restart", new Map([["stopped", → ["mate_restart", new Map([["stoped",
it("PJ-RESTARTSTOPPED: A restart that found the Mate stopped says nothing was restarted and to start it; breaks: the page prints HQ's code", () => {
  expect(operationFailureWords(failure("hq", "stopped"), "mate_restart")).toBe(
    "Not restarted. It is stopped. Start it.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | "Nothing was stopped, because a service → "The stop did not finish, because a service
it("PJ-BUSY-NOTHING: A Mate's stop or start HQ refused before any write says nothing was stopped or started, and one that turned busy partway says some services were; breaks: a person whose Mate runs on reads that its stop did not finish, or one whose database stopped reads that nothing did", () => {
  const words = (code: string, kind: string) => operationFailureWords(failure("hq", code), kind);
  expect(words("busy", "mate_stop")).toMatch(/^Nothing was stopped.*Press Stop again/u);
  expect(words("busy", "mate_start")).toMatch(/^Nothing was started.*Press Start again/u);
  expect(words("busy_partway", "mate_stop")).toMatch(/^Some of its services stopped/u);
  expect(words("busy_partway", "mate_start")).toMatch(/^Some of its services started/u);
});

// witness: packages/client-runtime/src/zerops/hq/operationFailure.ts | Hand the Mate over to another person first → Ask an admin first
it("PJ-OWNMATE: A refused change to a Mate owner's access explains how to hand it over; breaks: an admin tries to remove the Zerops grant again", () => {
  expect(operationFailureWords(failure("hq", "project_owner_stays"), "projects")).toBe(
    "One of these projects is their own Mate, so nothing was saved. Hand the Mate over to another person first, then change their access.",
  );
  expect(operationFailureWords(failure("hq", "grant_lost"), "projects")).toBe(
    "Zerops still didn't show the change after it was made several times. Check their access and change it again.",
  );
  expect(operationFailureWords(failure("hq", "grant_lost"), "readAccess")).toContain(
    "The request stays open",
  );
});
