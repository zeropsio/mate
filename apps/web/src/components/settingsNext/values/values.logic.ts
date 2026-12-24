import { oneOrMany } from "@t3tools/shared/listWords";
import type {
  VaultRevealed,
  VaultScopeRef,
  VaultValue,
  VaultView,
} from "@t3tools/client-runtime/data";
import type { HqRevealRecord } from "@t3tools/client-runtime/zerops/hq";
import type { VaultOffer, VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";
import { vaultGroups } from "~/components/zerops/vault/vaultGroups.logic";

export type ValuesPanelKind = "edit" | "read" | "pending";

/** HQ's offers on one project's Vault: being asked, answered by id, or not answered. */
export type ValuesOffers =
  | { readonly status: "reading" }
  | { readonly status: "failed" }
  | { readonly status: "ready"; readonly byId: ReadonlyMap<string, VaultOffer> };

const NO_OFFER: VaultOffer = { edit: false, reveal: false };

/**
 * What Settings asks HQ once the Vault read ended: each place's and each row's editability before
 * the viewer's role, by id. A place names where a new value goes.
 */
export function valuesOfferAsk(view: VaultView): Readonly<Record<string, boolean>> | null {
  if (!view.complete && view.status !== "failed") return null;
  const ask: Record<string, boolean> = {};
  for (const scope of view.scopes) {
    ask[scope.id] = scope.editable;
    for (const value of scope.values) ask[value.id] = scope.editable;
  }
  return ask;
}

/** HQ's offer on one place or row, joined by its id: none where HQ named none. */
export function valuesOfferOf(offers: ValuesOffers, id: string): VaultOffer {
  return offers.status === "ready" ? (offers.byId.get(id) ?? NO_OFFER) : NO_OFFER;
}

/** The presses one value shows: its editor and Reveal, each only where HQ offers it. */
export function valuesPresses(
  offerOf: ((id: string) => VaultOffer) | undefined,
  value: VaultValue,
) {
  const offer = offerOf?.(value.id) ?? NO_OFFER;
  return { edit: offer.edit, reveal: offer.reveal && value.sensitive };
}

export function vaultCount(view: VaultView): {
  /** "4 values", "No values yet", or while it is read or failed, what stands for the count. */
  readonly words: string;
  /** How many values it holds once that is known; undefined while read or where reading failed. */
  readonly values: number | undefined;
} {
  const count = vaultGroups(view, { kind: "everything" }, "").reduce(
    (total, { entries }) => total + entries.length,
    0,
  );
  // A count while the vault is still read says a part of it: "3 values" became "10 values".
  if (!view.complete && (count === 0 || view.status !== "failed"))
    return {
      words: view.status === "failed" ? "Couldn't read values" : "Reading values",
      values: undefined,
    };
  return {
    words: count === 0 ? "No values yet" : `${count} ${oneOrMany(count, "value", "values")}`,
    values: count,
  };
}

export function valuesPanelKind(view: VaultView, offers: ValuesOffers): ValuesPanelKind {
  if (view.scopes.some((scope) => valuesOfferOf(offers, scope.id).edit)) return "edit";
  if (offers.status === "reading") return "pending";
  return view.complete || view.status === "failed" ? "read" : "pending";
}

/** The Vault as Settings draws it: a place takes new values only where HQ offers editing it. */
export function valuesPanel(input: VaultPanelBodyProps) {
  const { offerOf } = input;
  const view = {
    ...input.view,
    scopes: input.view.scopes.map((scope) => ({
      ...scope,
      editable: scope.editable && (offerOf?.(scope.id) ?? NO_OFFER).edit,
    })),
  };
  const panel = { ...input, view, offerOf: offerOf ?? (() => NO_OFFER) };
  if (view.scopes.some((scope) => scope.editable)) return { kind: "edit", panel } as const;
  return { kind: "read", panel } as const;
}

export type ValuesPanel = ReturnType<typeof valuesPanel>;

/**
 * A hidden value shown through Zerops' own reveal (sudo included), then disclosed only once HQ
 * recorded the reveal: a refused or failed record shows nothing.
 */
export function recordedReveal(input: {
  readonly projectId: string;
  readonly view: VaultView;
  readonly reveal: (scope: VaultScopeRef, id: string) => Promise<VaultRevealed>;
  readonly record: (
    record: HqRevealRecord,
  ) => Promise<{ readonly ok: true } | { readonly ok: false; readonly code: string | null }>;
}): (scope: VaultScopeRef, id: string) => Promise<VaultRevealed> {
  return async (scope, id) => {
    const scopeId = scope.kind === "shared" ? "shared" : scope.serviceId;
    const held = input.view.scopes.find((each) => each.id === scopeId);
    const value = held?.values.find((each) => each.id === id);
    if (held === undefined || value === undefined) return { ok: false, code: null };
    const answer = await input.reveal(scope, id);
    if (!answer.ok) return answer;
    const recorded = await input.record({
      projectId: input.projectId,
      ...(held.hostname === null ? {} : { service: held.hostname }),
      key: value.key,
    });
    return recorded.ok ? answer : { ok: false, code: recorded.code };
  };
}
