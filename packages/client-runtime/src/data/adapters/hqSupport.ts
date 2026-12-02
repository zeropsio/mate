import { HqError, type HqApi } from "../../zerops/hq/client.ts";

export type SupportEntry =
  | { readonly kind: "go"; readonly exchange: string }
  | { readonly kind: "denied" }
  | { readonly kind: "signed-out" }
  | { readonly kind: "unavailable" };

export function supportEntryOf(
  outcome:
    | { readonly ok: true; readonly exchange: string }
    | { readonly ok: false; readonly error: unknown },
): SupportEntry {
  if (outcome.ok) {
    return outcome.exchange.length > 0
      ? { kind: "go", exchange: outcome.exchange }
      : { kind: "unavailable" };
  }
  if (outcome.error instanceof HqError && outcome.error.kind === "refused") {
    if (outcome.error.code === "forbidden" && outcome.error.reason === "operator_not_listed")
      return { kind: "denied" };
    if (outcome.error.status === 401) return { kind: "signed-out" };
  }
  return { kind: "unavailable" };
}

export async function supportEntry(hq: Pick<HqApi, "operatorExchange">): Promise<SupportEntry> {
  try {
    const { exchange } = await hq.operatorExchange();
    return supportEntryOf({ ok: true, exchange });
  } catch (error) {
    return supportEntryOf({ ok: false, error });
  }
}
