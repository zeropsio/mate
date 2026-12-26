/**
 * Settings' Vault presses for one project, as HQ offers them (`POST /api/vault/offers`): asked once
 * the Vault read ended, joined to its rows by id, asked again when its rows change.
 */
import { readVaultOffers, type VaultView } from "@t3tools/client-runtime/data";
import { useCallback, useEffect, useState } from "react";

import { useOfficialHq } from "~/zerops/accountHq";

import { valuesOfferAsk, valuesOfferOf, valuesPanelKind, type ValuesOffers } from "./values.logic";

const READING: ValuesOffers = { status: "reading" };
const FAILED: ValuesOffers = { status: "failed" };
const NONE: ValuesOffers = { status: "ready", byId: new Map() };

export function useValues(
  project: { readonly orgId: string; readonly projectId: string } | null,
  view: VaultView,
) {
  const api = useOfficialHq()?.api ?? null;
  const projectId = project?.projectId ?? null;
  const ask = valuesOfferAsk(view);
  const key = ask === null ? null : JSON.stringify(ask);
  const [answer, setAnswer] = useState<{
    readonly projectId: string;
    readonly offers: ValuesOffers;
  } | null>(null);
  useEffect(() => {
    if (api === null || projectId === null || key === null || key === "{}") return;
    const controller = new AbortController();
    readVaultOffers(api)(projectId, JSON.parse(key), controller.signal).then(
      (values) =>
        setAnswer({
          projectId,
          offers: { status: "ready", byId: new Map(Object.entries(values)) },
        }),
      () => {
        if (!controller.signal.aborted) setAnswer({ projectId, offers: FAILED });
      },
    );
    return () => controller.abort();
  }, [api, projectId, key]);
  // A vault whose rows changed keeps what HQ said of the rows it knew until HQ answers again.
  const offers =
    api === null
      ? FAILED
      : key === "{}"
        ? NONE
        : answer !== null && answer.projectId === projectId
          ? answer.offers
          : READING;
  const offerOf = useCallback((id: string) => valuesOfferOf(offers, id), [offers]);
  return { kind: valuesPanelKind(view, offers), offerOf };
}
