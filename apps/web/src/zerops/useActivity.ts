/**
 * Settings reads the organization's activity through the account, one page at a time.
 * Each page stays demanded while the screen shows it.
 */
import {
  activityPage,
  initialStream,
  organizationMembers,
  peopleOfMembers,
  shownProjectsAtom,
  type ActivityPageRead,
  type MembersRead,
} from "@t3tools/client-runtime/data";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useRef } from "react";

import { hqNavigationAtom, hqPlacementsAtom, hqPlacementStatusAtom } from "~/state/zerops";
import { useDetailDemand, useProjection } from "./accountData";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useRecordedMateFaces } from "./mateFaces";
import { useZeropsSessionOptional } from "./sessionContext";
import { useAccountOrgId, useAccountStoreForAdapters } from "./ZeropsAccountData";

const UNREAD: ActivityPageRead = { state: "unread" };

const UNREAD_MEMBERS = Atom.make<MembersRead>({
  fact: { kind: "unknown" },
  coverage: "unknown",
  stream: initialStream({ parent: null, mode: "sampled" }),
  link: null,
  members: [],
  status: "loading",
  settled: false,
  refused: false,
});

/**
 * Whether the person's role reads no activity: an owner and an admin alone do. The role is the one
 * Zerops last said, so it turns while the page is open; one not said yet withholds nothing.
 */
export function useActivityWithheld(): boolean {
  const role = useZeropsSessionOptional()?.activeOrganization?.roleCode;
  return role !== undefined && !mayReadBilling(role);
}

/** The name of a project of the organization by its id, as its navigation says it. */
export function useApplicationName(): (id: string) => string | undefined {
  const apps = useAtomValue(hqNavigationAtom, ({ structure }) => structure?.apps);
  return useCallback((id) => apps?.find((app) => app.id === id)?.name, [apps]);
}

/** How a line of the organization's activity names people, Mates, projects and applications. */
export function useActivityNames() {
  const orgId = useAccountOrgId();
  const clientId = useZeropsSessionOptional()?.activeOrganization?.id ?? null;
  useDetailDemand("organizationMembers", undefined, clientId);
  const { members, status } = useProjection(
    organizationMembers,
    orgId === null || clientId === null ? null : { orgId, clientId },
    UNREAD_MEMBERS,
  );
  const projects = useAtomValue(shownProjectsAtom, (roster) => roster.projects);
  const mates = useRecordedMateFaces();
  const application = useApplicationName();
  const placements = useAtomValue(hqPlacementsAtom);
  const placementsCurrent = useAtomValue(
    hqPlacementStatusAtom,
    ({ complete, live }) => complete && live,
  );
  return useMemo(() => {
    const people = peopleOfMembers(members);
    const named = new Map(projects.map((project) => [project.id, project.name]));
    return {
      peopleStatus: status,
      person: (id: string) => people.get(id)?.called,
      picture: (id: string) => people.get(id)?.avatarUrl,
      mate: (id: string) => mates[id]?.name,
      mateLook: (id: string) => {
        const mate = mates[id];
        return mate === undefined ? undefined : { tint: mate.tint, shape: mate.shape };
      },
      project: (id: string) => named.get(id),
      application,
      listedByHq:
        placementsCurrent && placements !== null ? (id: string) => placements.has(id) : null,
    };
  }, [members, status, projects, mates, application, placements, placementsCurrent]);
}

/** Whose activity a screen shows: what people did, or everything. */
export type ActivityShow = "people" | "everything";

/**
 * Reads the newest page again as Activity opens or turns to the other view: settings hold it read
 * ahead, or from its last showing, before what was done since. Called after `useActivityPages`, whose demand it asks again.
 */
export function useActivityOpened(show: ActivityShow): void {
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("activity");
  useEffect(() => {
    if (host !== null && orgId !== null) host.opened({ orgId, show, before: null });
  }, [host, orgId, show]);
}

/** The pages requested by this view, newest first, read while it draws them. */
export function useActivityPages(show: ActivityShow, cursors: ReadonlyArray<string | null>) {
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const host = useSettingsReadHost("activity");
  const keys = useMemo(
    () => (orgId === null ? [] : cursors.map((before) => ({ orgId, show, before }))),
    [orgId, show, cursors],
  );
  const pages = useAtomValue(
    useMemo(
      () =>
        Atom.make((get) =>
          store === null || keys.length === 0
            ? [{ before: null, read: UNREAD }]
            : keys.map((key) => ({
                before: key.before,
                read: get(store.data.project(activityPage, key)),
              })),
        ),
      [store, keys],
    ),
  );

  const held = useRef<Array<() => void>>([]);
  useEffect(() => {
    // Keep already drawn pages held when an older page is added.
    const releases = host === null ? [] : keys.map(host.demand);
    held.current.forEach((release) => release());
    held.current = releases;
  }, [host, keys]);
  useEffect(
    () => () => {
      held.current.forEach((release) => release());
      held.current = [];
    },
    [],
  );

  return {
    pages,
    again: (before: string | null) => {
      if (host !== null && orgId !== null) host.again({ orgId, show, before });
    },
  };
}
