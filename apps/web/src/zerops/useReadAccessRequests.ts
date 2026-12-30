/**
 * The organization's open read access requests and the answers to the viewer's own, read while
 * `shown`. A person asks for read access to an environment Zerops does not show them; an Admin
 * grants it — one access change HQ runs (`start-access-changes`, `readAccess`), which gives
 * `READ_ONLY` on that one project unless the person reaches it already and then deletes the
 * request — or declines it, which HQ keeps as the asker's answer.
 */
import {
  NO_ACCESS_OPERATIONS,
  orgReadAccessRequests,
  type AccessOperationRow,
  type ReadAccessRead,
} from "@t3tools/client-runtime/data";
import type { ReadAccessRequest } from "@t3tools/client-runtime/zerops/hq";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { captureAccountLifetime } from "./accountLifetime";
import { accessChangePress } from "./accessChangePress";
import { useAccountOperationsOptional, type PressIntent } from "./accountOperations";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";
import { writeTrouble } from "./zeropsWrite";

const UNREAD = Atom.make<ReadAccessRead>({ state: "unread" });

export function useReadAccessRequests(
  /** Names the view that shows them, false for none: another view reads the list again. */
  shown: string | false,
  changes: ReadonlyArray<AccessOperationRow> = NO_ACCESS_OPERATIONS,
) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const operations = useAccountOperationsOptional();
  const key = useMemo(() => (orgId === null ? null : { orgId }), [orgId]);
  const host = useSettingsReadHost("readAccessRequests");
  const read = useAtomValue(
    store === null || key === null ? UNREAD : store.data.project(orgReadAccessRequests, key),
  );
  useEffect(() => {
    if (!shown || host === null || key === null) return;
    const release = host.demand(key);
    host.opened(key);
    return release;
  }, [host, key, shown]);

  // HQ closes the request when its grant finishes, including a grant continued from another page.
  const grants = useMemo(
    () => new Set(changes.filter(({ kind }) => kind === "readAccess").map(({ id }) => id)),
    [changes],
  );
  const previous = useRef({ key, grants });
  useEffect(() => {
    const last = previous.current;
    previous.current = { key, grants };
    if (
      host !== null &&
      key !== null &&
      last.key === key &&
      [...last.grants].some((id) => !grants.has(id))
    )
      void host.again(key);
  }, [grants, host, key]);

  /** Projects and requests being written now, and what a refusal said, by the same key. */
  const [busy, setBusy] = useState<ReadonlyMap<string, string | undefined>>(() => new Map());
  const [troubles, setTroubles] = useState<Readonly<Record<string, string>>>({});
  /** The requests granted or declined from here. */
  const [answered, setAnswered] = useState<ReadonlyMap<string, ReadAccessRequest>>(() => new Map());

  /**
   * One write; the list is read again after, and `at` stays busy until that read lands, so nothing
   * asks, grants or declines twice.
   */
  const run = useCallback(
    (at: string, intent: PressIntent, grantee?: string) => {
      if (operations === null || host === null || key === null) return;
      const isCurrent = captureAccountLifetime();
      const said = (trouble: string | null) =>
        setTroubles(({ [at]: _was, ...rest }) =>
          trouble === null ? rest : { ...rest, [at]: trouble },
        );
      setBusy((held) => new Map(held).set(at, grantee));
      said(null);
      void operations
        .press(intent)
        .then(({ progress, evidence }) => writeTrouble(progress, evidence))
        .then(
          (trouble) => {
            if (isCurrent()) said(trouble);
          },
          (cause: unknown) => {
            if (isCurrent()) said(zeropsErrorMessage(cause));
          },
        )
        .then(() => host.again(key))
        .finally(() => {
          if (!isCurrent()) return;
          setBusy((held) => {
            const left = new Map(held);
            left.delete(at);
            return left;
          });
        });
    },
    [host, key, operations],
  );

  const available = operations !== null && host !== null && key !== null;
  return {
    read,
    busy: useMemo(() => new Set(busy.keys()), [busy]),
    sending: useMemo(() => [...busy.values()].filter((id) => id !== undefined), [busy]),
    troubles,
    /** The requests answered from here whose answer was refused. */
    refused: useMemo(
      () => [...answered.values()].filter(({ id }) => troubles[id] !== undefined),
      [answered, troubles],
    ),
    available,
    retry: () => {
      if (host !== null && key !== null) void host.again(key);
    },
    ask: (projectId: string) => {
      if (key !== null) run(projectId, { kind: "ask-read-access", orgId: key.orgId, projectId });
    },
    /**
     * The request granted at HQ: the person's `READ_ONLY` on its project, or nothing at Zerops
     * where they reach it already, and the request ends with it.
     */
    grant: (request: ReadAccessRequest) => {
      if (key === null) return;
      setAnswered((held) => new Map(held).set(request.id, request));
      run(
        request.id,
        accessChangePress(key.orgId, [{ kind: "readAccess", requestId: request.id }]),
        request.userId,
      );
    },
    decline: (request: ReadAccessRequest) => {
      if (key === null) return;
      setAnswered((held) => new Map(held).set(request.id, request));
      run(request.id, {
        kind: "close-read-access",
        orgId: key.orgId,
        id: request.id,
        outcome: "declined",
      });
    },
  };
}
