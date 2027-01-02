/**
 * The account reads and writes the organization's API keys and each application's intake for
 * automated Mates. A screen demands what it shows, and an intake's secret lives only while the
 * screen that set it stays open.
 */
import { orgMateRows } from "@t3tools/client-runtime/data/projections/mate";
import {
  appIntake,
  monthSpend,
  orgAiKeys,
  type AppIntakeRead,
  type OrgAiKeysRead,
} from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useEffect, useLayoutEffect, useMemo } from "react";

import { automatedKeyState, type AutomatedKeyState } from "./automatedMate.logic";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useHqDetailTarget } from "./useHqDetailTarget";
import { useOrgTaskSource } from "./useTaskSourceSettings";
import { useAccountOrgId, useAccountStoreForAdapters, useProjection } from "./ZeropsAccountData";

const NO_MATE_ROWS = Atom.make<ReturnType<typeof orgMateRows.derive>>({});

const KEYS_UNREAD = Atom.make<OrgAiKeysRead>({
  keys: { state: "unread" },
  action: { kind: "idle" },
});
const INTAKE_UNREAD = Atom.make<AppIntakeRead>({
  intake: undefined,
  action: { kind: "idle" },
  answer: null,
});

/** The organization's API keys, read while `shown`; set, replaced and removed from here. */
export function useOrgAiKeys(shown: boolean) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("automation");
  const key = useMemo(() => (orgId === null ? null : { orgId }), [orgId]);
  const read = useAtomValue(
    store === null || key === null ? KEYS_UNREAD : store.data.project(orgAiKeys, key),
  );
  useEffect(() => {
    if (shown && host !== null && key !== null) return host.demandKeys(key);
  }, [host, key, shown]);
  // Each press says the key this read showed: HQ leaves one set meanwhile.
  const shownAt = (provider: string): string | null =>
    read.keys.state === "known"
      ? (read.keys.keys.find((held) => held.provider === provider)?.setAt ?? null)
      : null;
  return {
    read,
    setKey: (provider: string, value: string) => {
      if (host !== null && key !== null) void host.setKey(key, provider, value, shownAt(provider));
    },
    removeKey: (provider: string) => {
      const seen = shownAt(provider);
      if (host !== null && key !== null && seen !== null) void host.removeKey(key, provider, seen);
    },
    again: () => {
      if (host !== null && key !== null) host.againKeys(key);
    },
  };
}

/** An application's intake, held while its screen is open: what HQ answered from here stays. */
export function useAppIntake(appId: string) {
  const { store, key: target } = useHqDetailTarget("app", appId);
  const key = useMemo(
    () => (target === null ? null : { orgId: target.orgId, appId: target.id }),
    [target],
  );
  const host = useSettingsReadHost("automation");
  const read = useAtomValue(
    store === null || key === null ? INTAKE_UNREAD : store.data.project(appIntake, key),
  );
  useLayoutEffect(() => {
    if (host !== null && key !== null) return host.holdIntake(key);
  }, [host, key]);
  return {
    read,
    set: (repo: string, label: string, takesPublic = false) => {
      if (host !== null && key !== null)
        void host.setIntake(key, repo, label, read.intake?.repo ?? null, takesPublic);
    },
    stop: () => {
      if (host !== null && key !== null && read.intake != null)
        void host.stopIntake(key, read.intake.repo);
    },
  };
}

/**
 * Whether the organization holds the key its automated Mates run on, as read for the account
 * (`automatedKeyState`). The read is held from the app's root while signed in
 * (`useHoldAutomatedKey`), once a session, so New Mate and every automated Mate's row find it
 * read rather than learning it after they paint.
 */
export function useAutomatedKey(): AutomatedKeyState {
  const orgId = useAccountOrgId();
  const key = useMemo(() => (orgId === null ? null : { orgId }), [orgId]);
  return automatedKeyState(useProjection(orgAiKeys, key, KEYS_UNREAD).keys);
}

/**
 * Whether the organization's automated Mates spent this month's budget, as read for the account:
 * `false` while it is not read. Held from the app's root with the key (`useHoldAutomatedKey`).
 */
export function useAutomatedBudgetReached(): boolean {
  const { setting } = useOrgTaskSource("hqTaskLimits", false).read;
  return setting.state === "known" && monthSpend(setting.held).reached;
}

/**
 * Holds the organization's keys and its month's budget read from the app's root once the account
 * lists an automated Mate, whose row says when no key is set or the budget is spent. Never on a
 * load's first frames: HQ's session is in by the time a Mate is listed, so the read enters no door
 * of its own. New Mate and Settings read the keys themselves when they open.
 */
export function useHoldAutomatedKey(): void {
  const listsAutomated = Object.values(
    useProjection(orgMateRows, useAccountOrgId(), NO_MATE_ROWS),
  ).some((row) => row.automated);
  useOrgAiKeys(listsAutomated);
  useOrgTaskSource("hqTaskLimits", listsAutomated);
}
