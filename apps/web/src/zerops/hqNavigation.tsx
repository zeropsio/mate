/**
 * The organization's HQ as the account observes it (ADR 0002): the account's data layer opens the
 * scope stream of the HQ this build names (`configuredHq`) to it
 * (`@t3tools/client-runtime/data`); every surface reads HQ's navigation from the store's
 * projections. What the menu says while HQ does not answer is said here, and nowhere else.
 *
 * - **First paint:** nothing of HQ until it answers: no structure this browser kept. Back in the
 *   organization last left (`HqKept`), what HQ said of it stands from the moment HQ is asked again.
 * - **HQ slow:** its connection holds and it is still working on its first answer: the menu says
 *   so, over what it kept, if anything, and waits.
 * - **HQ unreachable before it answered** (`menuTree`'s `unreachable`): the menu draws no project
 *   row and the header says HQ isn't reachable; the rows come with its first answer.
 * - **HQ away** (`hqLink`): what was read stands and nothing changes; past its budget, longer than
 *   a deploy, the header says since when HQ is restarting or not reachable (SPEC §4). Chat and
 *   terminal to the Mates do not go through HQ and keep working.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  HQ_SLOW,
  hqAwaySaidAt,
  makeHqWire,
  type HqNavigationRead,
  type MenuTreeState,
} from "@t3tools/client-runtime/data";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { useAccountOperationsOptional } from "./accountOperations";
import { useEffect, useMemo, useLayoutEffect } from "react";

import { formatDayAwareTimestamp } from "../timestampFormat";
import { useAccessGivenNotice } from "./accessGiven";
import { accountHqApi, configuredHq } from "./accountHq";
import { keepRingingHere } from "./bellDevice";
import { browserPlatformSignals } from "./browserSignals";
import { holdHqWrites } from "./hqWrites";
import { menuTreeStateAtom } from "./menuRows";
import { useNowMs, useWakeAt } from "./useNowMs";
import { useAccountDataOptional } from "./ZeropsAccountData";
import { useZeropsSession } from "./ZeropsSessionProvider";

/** How the menu says HQ's standing: `null` while it answers, or before anything is known. */
export interface HqOutage {
  /**
   * `syncing`: its first read is catching up, nothing of it shown yet; `slow`: HQ's connection
   * holds and it is still working — nothing to try again; `last-known`: HQ away past its budget,
   * what it last said stands; `unavailable`: retries have reached their backoff cap before it ever
   * answered; `refused`: HQ's actual refusal and the next action, whether or not it answered before.
   */
  readonly kind: "syncing" | "slow" | "last-known" | "unavailable" | "refused";
  readonly line: string;
  /** Whether the person's *Try again* is offered: HQ refused, or it has been away long enough. */
  readonly again: boolean;
}

/**
 * What the menu says of HQ (SPEC §6.2.3). Once HQ answered, it being away (`hqLink`) says nothing
 * until its budget passed (`hqAwaySaidAt`), then that what it said stands, since when and why.
 * Before it ever answered, a spinner while it catches up, that it isn't reachable once the menu's
 * tree says so (`menu`), and "unavailable" once it stopped retrying often. HQ's refusal is said at
 * once.
 */
export function hqOutage(
  navigation: Pick<HqNavigationRead, "link" | "refusal" | "capped" | "retrying" | "slow"> & {
    readonly structure: unknown;
  },
  menu: MenuTreeState,
  timestampFormat: TimestampFormat,
  nowMs: number,
): HqOutage | null {
  const read = navigation.structure !== null;
  if (navigation.refusal !== null)
    return {
      kind: "refused",
      line: `${navigation.refusal}${read ? " Showing the last read." : ""}`,
      again: true,
    };
  if (navigation.slow) return { kind: "slow", line: HQ_SLOW, again: false };
  if (read) {
    const { link } = navigation;
    const saidAt = hqAwaySaidAt(link);
    if (link.kind === "live" || link.since === null || saidAt === null || nowMs < saidAt)
      return null;
    const since = formatDayAwareTimestamp(
      new Date(link.since).toISOString(),
      timestampFormat,
      nowMs,
    );
    const state = link.kind === "restarting" ? "have been restarting" : "haven't been reachable";
    return {
      kind: "last-known",
      line: `Mate's servers ${state} since ${since}. Showing the last read. Reconnecting…`,
      again: true,
    };
  }
  if (navigation.capped)
    return {
      kind: "unavailable",
      line: "Mate's servers aren't reachable. Retrying every minute.",
      again: true,
    };
  if (menu === "unreachable")
    return {
      kind: "unavailable",
      line: "Mate's servers aren't reachable. Reconnecting…",
      again: true,
    };
  if (navigation.retrying) return { kind: "syncing", line: "Reconnecting…", again: false };
  return null;
}

/**
 * {@link hqOutage} on the clock, redrawn the moment HQ's budget passes (`hqAwaySaidAt`), not on the
 * next minute's tick, with where the menu's tree stands (`menuTreeStateAtom`). `active: false`, a
 * reader not waiting on HQ, follows neither the clock nor the tree.
 */
export function useHqOutage(
  navigation: Parameters<typeof hqOutage>[0],
  timestampFormat: TimestampFormat,
  active = true,
): HqOutage | null {
  const minute = useNowMs(active);
  const menu = useAtomValue(menuTreeStateAtom);
  const saidAt = hqAwaySaidAt(navigation.link);
  const woke = useWakeAt(active && saidAt !== null ? [saidAt] : []);
  return hqOutage(navigation, active ? menu : "known", timestampFormat, Math.max(minute, woke));
}

/** Observes the organization in view's HQ for as long as the account shows it. */
export function ZeropsHqNavigation(): null {
  useAccessGivenNotice();
  const { activeOrganization, client, status } = useZeropsSession();
  const showHq = useAccountDataOptional()?.showHq;
  const organizationId = status === "signed-in" ? activeOrganization?.id : undefined;
  const hq = configuredHq();

  // Asked on every render: the account's one API, and a new one once another account opens.
  const api = organizationId === undefined ? null : accountHqApi(client, organizationId, hq);
  const wire = useMemo(
    () => (api === null ? null : makeHqWire(api, browserPlatformSignals.listen)),
    [api],
  );
  // The account's operations write to the HQ it observes, and to none once it observes none.
  const operations = useAccountOperationsOptional();
  useLayoutEffect(() => {
    if (organizationId === undefined || api === null) return;
    const release = holdHqWrites(organizationId, api);
    const stop = operations?.observePresses(organizationId, hq.address);
    return () => {
      stop?.();
      release();
    };
  }, [api, organizationId, operations, hq.address]);
  // The device its person rings on stays theirs at HQ; one HQ did not hear of now is told next load.
  useEffect(() => {
    if (api !== null) void keepRingingHere(api).catch(() => undefined);
  }, [api]);
  // A new wire for the same organization's HQ moves the link to it; the link stops with this mount.
  useEffect(() => {
    showHq?.(
      organizationId === undefined || wire === null
        ? null
        : { orgId: organizationId, wire, ownerId: JSON.stringify([hq.projectId, hq.address]) },
    );
  }, [organizationId, showHq, wire, hq]);
  useEffect(
    () => () => {
      void showHq?.(null);
    },
    [showHq],
  );

  return null;
}
