/**
 * Zerops writes to a project's vault and the restart that makes a value live, each answered with
 * its process (`processReceipt`). A write's value goes on the wire and nowhere else: a refusal says
 * the key and the platform's code, never what Zerops echoed of the content.
 *
 * @module data/operations/executors/vaultWrites
 */
import * as Effect from "effect/Effect";

import type { ZeropsVariableWrite } from "../../../zerops/api/variables.ts";
import { ZeropsWriteNotSent } from "../../../zerops/errors.ts";
import { HqError } from "../../../zerops/hq/client.ts";
import type { StreamFault } from "../../streamMachine.ts";
import type { UncertainAcceptance } from "../coordinator.ts";
import type { IntentOf } from "../kind.ts";
import { hidesValue } from "../vaultWrite.ts";
import { processReceipt } from "./serviceWrites.ts";
import { verb } from "./write.ts";

type Answer = Promise<{ readonly processId: string | undefined }>;

export interface VaultPlatform {
  readonly addProjectVariable: (projectId: string, write: ZeropsVariableWrite) => Answer;
  readonly updateProjectVariable: (id: string, write: ZeropsVariableWrite) => Answer;
  readonly removeProjectVariable: (id: string) => Answer;
  readonly addServiceVariable: (serviceId: string, write: ZeropsVariableWrite) => Answer;
  readonly updateServiceVariable: (id: string, write: ZeropsVariableWrite) => Answer;
  readonly removeServiceVariable: (id: string) => Answer;
  /** When a variable was last written, read now (`variableWrittenAt`). */
  readonly variableWrittenAt: (
    of: { readonly projectId: string } | { readonly serviceId: string },
    id: string,
  ) => Promise<string | null | undefined>;
  /** The vault this write goes to changed unseen: what shows it reads it again. */
  readonly vaultOvertaken: () => void;
}

/** Has HQ record that the person changes the project's Vault; resolves once HQ kept the record. */
export type VaultReceipt = (orgId: string, projectId: string) => Promise<void>;

/**
 * Refuses, before anything is sent, a write over a value somebody wrote or removed since the
 * person saw it. Zerops takes no condition with a write, so it is read right before: one written
 * between this read and Zerops taking ours, some seconds at most, is still replaced.
 */
async function stillAsShown(platform: VaultPlatform, intent: IntentOf<"vault-write">) {
  const { scope, write, projectId } = intent;
  if (write.kind === "add") return;
  let now: string | null | undefined;
  try {
    now = await platform.variableWrittenAt(
      scope.kind === "shared" ? { projectId } : { serviceId: scope.serviceId },
      write.id,
    );
  } catch {
    throw new ZeropsWriteNotSent({
      message: `Couldn't read ${write.key} before changing it, so nothing was saved. Try again.`,
    });
  }
  if (now === write.from) return;
  platform.vaultOvertaken();
  throw new ZeropsWriteNotSent({
    message:
      now === undefined
        ? `Somebody removed ${write.key} meanwhile, so nothing was saved.`
        : `Somebody changed ${write.key} meanwhile, so nothing was saved. Check it and change it again.`,
  });
}

/**
 * HQ's record of the change, kept before Zerops is asked for it: a browser closed after the save
 * would leave a change nobody can find. Nothing recorded, nothing sent.
 */
async function recorded(receipt: VaultReceipt, intent: IntentOf<"vault-write">) {
  try {
    await receipt(intent.orgId, intent.projectId);
  } catch (cause) {
    throw new ZeropsWriteNotSent({
      message:
        cause instanceof HqError && cause.status === 403
          ? "HQ does not let you change this Vault, so nothing was saved."
          : "Couldn't record this change in Activity, so nothing was saved. Try again.",
    });
  }
}

/** The send a vault write is. */
function sendOf(platform: VaultPlatform, intent: IntentOf<"vault-write">): () => Answer {
  const { scope, write } = intent;
  const shared = scope.kind === "shared";
  switch (write.kind) {
    case "add": {
      const body = { key: write.key, content: write.value, sensitive: hidesValue(write) };
      return shared
        ? () => platform.addProjectVariable(intent.projectId, body)
        : () => platform.addServiceVariable(scope.serviceId, body);
    }
    case "update": {
      const body = { key: write.key, content: write.value, sensitive: hidesValue(write) };
      return shared
        ? () => platform.updateProjectVariable(write.id, body)
        : () => platform.updateServiceVariable(write.id, body);
    }
    case "remove":
      return shared
        ? () => platform.removeProjectVariable(write.id)
        : () => platform.removeServiceVariable(write.id);
  }
}

/** The person's words for a refusal Zerops named by its code; `null` for one it did not. */
function refusalText(code: string | undefined, intent: IntentOf<"vault-write">): string | null {
  const { key } = intent.write;
  switch (code) {
    case "projectEnvDuplicateKey":
      return `${key} is already in Shared.`;
    case "userDataDuplicateKey":
      return `${key} is already in this service, as a value or in its zerops.yml.`;
    case "projectEnvKeyInvalid":
    case "userDataKeyInvalid":
      return `${key} is not a name Zerops takes: letters, digits and underscores.`;
    default:
      return null;
  }
}

/** A fault that never carries the write's value, whatever Zerops or the transport echoed. */
function withoutValue(
  fault: StreamFault | UncertainAcceptance,
  intent: IntentOf<"vault-write">,
): StreamFault | UncertainAcceptance {
  const named = refusalText(
    fault.outcome === "uncertain-acceptance" ? undefined : fault.code,
    intent,
  );
  if (named !== null) return { ...fault, message: named };
  const value = intent.write.kind === "remove" ? "" : intent.write.value;
  return value !== "" && fault.message.includes(value)
    ? { ...fault, message: `Zerops did not take ${intent.write.key}.` }
    : fault;
}

export function vaultWriteExecutor(platform: VaultPlatform, receipt: VaultReceipt) {
  return (requestId: string, intent: IntentOf<"vault-write">) =>
    verb(async () => {
      await stillAsShown(platform, intent);
      await recorded(receipt, intent);
      if (intent.write.kind !== "add") await stillAsShown(platform, intent);
      return sendOf(platform, intent)();
    }).pipe(
      Effect.mapError((fault) => withoutValue(fault, intent)),
      Effect.map(({ processId }) =>
        processReceipt(
          requestId,
          intent.scope.kind === "shared"
            ? { family: "projectVariables", id: intent.projectId }
            : {
                family: "serviceVariable",
                id: intent.write.kind === "add" ? intent.scope.serviceId : intent.write.id,
              },
          processId,
        ),
      ),
    );
}

export function serviceRestartExecutor(platform: {
  readonly restartService: (serviceId: string) => Answer;
}) {
  return (requestId: string, intent: IntentOf<"service-restart">) =>
    Effect.map(
      verb(() => platform.restartService(intent.serviceId)),
      ({ processId }) =>
        processReceipt(requestId, { family: "service", id: intent.serviceId }, processId),
    );
}
