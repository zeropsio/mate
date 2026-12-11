/**
 * Zerops' word that an organization's balance moved (`client-status`, listed and pushed for the
 * organization, as the Zerops GUI observes it): read by no screen, only as the signal to read the
 * balance again (`organizationBalance`'s `refreshOn`). Its rows are no balance: Zerops lists more
 * than one row per organization, an old promo credit beside the current one, under their own ids,
 * in no promised order (measured 2026-12-11: two rows, their `_version` equal),
 * and a charge pushes the whole row under a new id, then lists it in and the old one out.
 *
 * @module data/families/clientStatus
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import type { Row } from "../reducer.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

interface ClientStatusValue {
  /** The organization whose balance the row says moved. */
  readonly organizationId: string;
  /**
   * What the row says, compared only to tell a row pushed again unchanged from one that moved
   * (Zerops keeps `_version` at 1); never read as a balance.
   */
  readonly said: string;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly clientStatus: ClientStatusValue;
  }
}

const Frame = Schema.Struct({
  id: Schema.String,
  clientId: Schema.String,
  credit: Schema.optionalKey(Schema.Unknown),
  promoCredit: Schema.optionalKey(Schema.Unknown),
  autoTopUp: Schema.optionalKey(Schema.Unknown),
  status: Schema.optionalKey(Schema.Unknown),
});
const decodeFrame = Schema.decodeUnknownOption(Frame);

export const clientStatusFamily: FamilySpec<"clientStatus"> = {
  family: "clientStatus",
  authority: "zerops",
  scope: { source: "zerops", suffix: "client-status", leaving: "removed", demand: "navigation" },
  zerops: {
    entity: "client-status",
    membership: ({ orgId }) => [{ name: "clientId", operator: "eq", value: orgId }],
    updates: ({ orgId }) => [{ name: "clientId", operator: "eq", value: orgId }],
    decode: (raw) =>
      Option.match(decodeFrame(raw), {
        onNone: () => null,
        // No version: every push is the news, whatever `_version` it carries (1 throughout).
        onSome: ({ id, clientId, credit, promoCredit, autoTopUp, status }) => ({
          id,
          value: {
            organizationId: clientId,
            said: JSON.stringify([credit, promoCredit, autoTopUp, status]),
          },
          version: null,
        }),
      }),
    // A member Zerops shows no finances to keeps everything else, however Zerops refuses them.
    refusedAlone: "any-refusal",
  },
};

export const clientStatusScope = (orgId: string): ScopeKey => scopeOf(clientStatusFamily, orgId);

/** Whether a row pushed or let go says the organization's balance moved. */
export const balanceMoved = (orgId: string, row: Row): boolean =>
  row.family === "clientStatus" && row.value.organizationId === orgId;
