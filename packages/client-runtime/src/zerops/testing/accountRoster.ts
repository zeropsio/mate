/**
 * The account's store as a test mounts it: an organization's roster read and live, these projects
 * as their rows read, and members named whose rows are not read yet; and, where a test names them,
 * the organization's services read and live. `into` delivers them to a store a test mounted already,
 * as their baselines landing after whatever it holds.
 */
import type { AtomRegistry } from "effect/reactivity";

import { projectsScope } from "../../data/families/project.ts";
import type { ServiceValue } from "../projectServices.ts";
import type { ScopeKey } from "../../data/model.ts";
import { accountReadsAtom } from "../../data/reads.ts";
import type { Row } from "../../data/reducer.ts";
import { makeAccountStore, type AccountStore } from "../../data/store.ts";
import type { ZeropsProject } from "../api/project.ts";
import { fixtureOrganization, serviceListings } from "../../data/__fixtures__/account.ts";
import { membershipInputs } from "../../data/__fixtures__/membership.ts";

export function mountRoster(
  registry: AtomRegistry.AtomRegistry,
  orgId: string,
  projects: ReadonlyArray<ZeropsProject>,
  options: {
    readonly unreadMembers?: ReadonlyArray<string>;
    readonly services?: ReadonlyArray<ServiceValue>;
    readonly into?: AccountStore;
  } = {},
): AccountStore {
  const store = options.into ?? makeAccountStore(registry);
  const link = `zerops:${orgId}` as const;
  store.dispatch({ kind: "stream", key: link, now: 0, event: { kind: "demand", demanded: true } });
  store.dispatch({ kind: "stream", key: link, now: 0, event: { kind: "handshake" } });
  store.dispatch({ kind: "stream", key: link, now: 0, event: { kind: "baseline-committed" } });
  const live = (scope: ScopeKey, members: ReadonlyArray<string>, rows: ReadonlyArray<Row>) => {
    for (const event of [
      { kind: "demand", demanded: true },
      { kind: "attempt" },
      { kind: "handshake" },
    ] as const)
      store.dispatch({ kind: "stream", key: scope, now: 0, event });
    store.dispatch({ kind: "baseline-begin", scope, generation: 1 });
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "zerops-realtime",
      members,
      rows,
    });
    store.dispatch({ kind: "stream", key: scope, now: 0, event: { kind: "baseline-committed" } });
  };
  live(
    projectsScope(orgId),
    [...projects.map((project) => project.id), ...(options.unreadMembers ?? [])],
    projects.map((project) => ({
      family: "project",
      id: project.id,
      value: { clientId: orgId, ...project },
      revision: { kind: "zerops", version: 1 },
    })),
  );
  if (options.services !== undefined)
    for (const { scope, services } of serviceListings(
      orgId,
      options.services,
      projects.map((project) => project.id),
    ))
      live(
        scope,
        services.map((service) => service.id),
        services.map((service) => ({
          family: "service",
          id: service.id,
          value: service,
          revision: { kind: "zerops", version: 1 },
        })),
      );
  if (options.into === undefined) {
    for (const input of membershipInputs("ADMIN", false, 1, orgId)) store.dispatch(input);
    registry.set(accountReadsAtom, {
      data: store.data,
      organization: fixtureOrganization(orgId),
      demandDetail: () => () => undefined,
      renewHeld: () => undefined,
    });
  }
  return store;
}
