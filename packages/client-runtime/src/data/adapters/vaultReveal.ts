/**
 * A hidden vault value, decrypted for the person who asked to see it
 * (`GET /project-env/{id}/reveal`, `GET /user-data/{id}/reveal`) and answered only once HQ kept the
 * receipt that they saw it. Both are one call: a surface cannot get the value without the receipt.
 * The value goes to the caller and nowhere else: never the store, never browser storage, never a
 * log, never a Mate. Zerops reveals only in sudo mode: a Zerops session is in it only after the
 * person confirms it in HQ (`403 notInSudoMode` otherwise), and a member who may not read secrets
 * is refused with the platform's code.
 *
 * @module data/adapters/vaultReveal
 */
import { ZeropsApiError } from "../../zerops/errors.ts";
import type { ZeropsApiClient } from "../../zerops/api.ts";
import { revealProjectVariable, revealServiceVariable } from "../../zerops/api/variables.ts";
import type { HqRevealRecord } from "../../zerops/hq/chief.ts";
import { REVEAL_NOT_RECORDED } from "../operations/hqChief.ts";
import { OperationStopped } from "../operations/runToEnd.ts";
import type { VaultScopeRef, VaultView } from "../projections/vaultModel.ts";

export type VaultRevealed =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly code: string | null };

/** One value of a project's vault, as its view holds it. */
export interface VaultRevealTarget {
  readonly projectId: string;
  readonly view: VaultView;
  readonly scope: VaultScopeRef;
  /** The platform's row id. */
  readonly id: string;
}

export interface VaultReveal {
  /** `keepReceipt` resolves once HQ kept the receipt and rejects otherwise. */
  readonly reveal: (
    target: VaultRevealTarget,
    keepReceipt: (receipt: HqRevealRecord) => Promise<unknown>,
  ) => Promise<VaultRevealed>;
}

export function makeVaultReveal(client: Pick<ZeropsApiClient, "door">): VaultReveal {
  const decrypted = async (scope: VaultScopeRef, id: string): Promise<VaultRevealed> => {
    try {
      const value =
        scope.kind === "shared"
          ? await revealProjectVariable(client.door, id)
          : await revealServiceVariable(client.door, id);
      return { ok: true, value };
    } catch (cause) {
      return { ok: false, code: cause instanceof ZeropsApiError ? cause.code : null };
    }
  };
  return {
    reveal: async ({ projectId, view, scope, id }, keepReceipt) => {
      const scopeId = scope.kind === "shared" ? "shared" : scope.serviceId;
      const place = view.scopes.find((each) => each.id === scopeId);
      const held = place?.values.find((each) => each.id === id);
      if (place === undefined || held === undefined) return { ok: false, code: null };
      // Zerops answers first: a value it refuses was not seen, so it leaves no receipt.
      const answer: VaultRevealed = held.sensitive
        ? await decrypted(scope, id)
        : { ok: true, value: held.value ?? "" };
      if (!answer.ok) return answer;
      try {
        await keepReceipt({
          projectId,
          ...(place.hostname === null ? {} : { service: place.hostname }),
          key: held.key,
        });
      } catch (cause) {
        const code = cause instanceof OperationStopped ? cause.code : undefined;
        return { ok: false, code: code ?? REVEAL_NOT_RECORDED };
      }
      return answer;
    },
  };
}
