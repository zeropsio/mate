/**
 * Settings' Vault presses for one project, as HQ offers them (`POST /api/vault/offers`): asked once
 * the Vault read ended, joined to its rows by id, asked again when its rows change. A Reveal shows
 * the value only after Zerops revealed it and HQ recorded the reveal (`record-reveal`).
 */
import {
  OperationStopped,
  readVaultOffers,
  type VaultScopeRef,
  type VaultView,
} from "@t3tools/client-runtime/data";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useOfficialHq } from "~/zerops/accountHq";
import { HQ_UNFOLLOWED, useAccountOperationsOptional } from "~/zerops/accountOperations";
import { useAccountDataOptional } from "~/zerops/ZeropsAccountData";

import {
  recordedReveal,
  valuesOfferAsk,
  valuesOfferOf,
  valuesPanelKind,
  type ValuesOffers,
} from "./values.logic";

const READING: ValuesOffers = { status: "reading" };
const FAILED: ValuesOffers = { status: "failed" };
const NONE: ValuesOffers = { status: "ready", byId: new Map() };

/** Nothing shows a value where the account cannot reveal and record it. */
const NOT_REVEALED = async (_scope: VaultScopeRef, _id: string) =>
  ({ ok: false, code: null }) as const;

export function useValues(
  project: { readonly orgId: string; readonly projectId: string } | null,
  view: VaultView,
) {
  const api = useOfficialHq()?.api ?? null;
  const reveal = useAccountDataOptional()?.reveal?.reveal;
  const operations = useAccountOperationsOptional();
  const projectId = project?.projectId ?? null;
  const orgId = project?.orgId ?? null;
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
  const onReveal = useMemo(() => {
    if (projectId === null || orgId === null || reveal === undefined || operations === null)
      return NOT_REVEALED;
    return recordedReveal({
      projectId,
      view,
      reveal,
      record: async (record) => {
        try {
          await operations.run(
            { kind: "record-reveal", orgId, reveal: record },
            { orgId, unobserved: HQ_UNFOLLOWED },
          );
          return { ok: true } as const;
        } catch (error) {
          return {
            ok: false,
            code: error instanceof OperationStopped ? (error.code ?? null) : null,
          } as const;
        }
      },
    });
  }, [operations, orgId, projectId, reveal, view]);
  return { kind: valuesPanelKind(view, offers), offerOf, onReveal };
}
