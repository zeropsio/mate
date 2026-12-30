import { applicationOffers } from "@t3tools/shared/zeropsOffers";
import type { PermissionFacts } from "@t3tools/shared/zeropsPermissions";
import { expect, it } from "vite-plus/test";

import { addStagePress, projectAccess } from "./project/projectOffers.ts";
import { UNREAD_PRESS } from "../../zerops/hq/projectPress.ts";

// witness: packages/client-runtime/src/data/projections/project/projectOffers.ts | rename.kind === "absent" → rename.kind !== "absent"
it("PJ315: A project page offers the organization's rename and delete to whom it allows them, and reads as read-only only where both are never the reader's, every verb on the application is refused and no release is offered; breaks: a Basic user is offered Delete, or a reader who may release reads as read-only", () => {
  const who = "Only an Owner or Admin can.";
  const roles = [
    ["OWNER", false, true],
    ["ADMIN", false, true],
    ["BASIC_USER", false, false],
    ["READ_ONLY", true, false],
  ] as const;
  for (const [roleCode, readOnly, mine] of roles) {
    const permissions: PermissionFacts = {
      member: { roleCode, status: "ACTIVE", canCreateProjects: false },
      project: (id) => (id === "stage" ? {} : undefined),
    };
    const app = applicationOffers(permissions, {
      projectIds: ["stage"],
      placements: [],
      production: null,
    });
    const subject = {
      may: ["app_rename", "app_deletion"].map((act) =>
        mine ? { act } : { act, not: "not_project_admin", line: who },
      ),
    };
    const answer = mine ? { kind: "offered" } : { kind: "absent", why: who };
    expect(projectAccess(app, subject, false)).toEqual({
      rename: answer,
      remove: answer,
      readOnly,
    });
    expect(projectAccess(app, subject, true).readOnly).toBe(false);
  }
});

// witness: packages/client-runtime/src/data/projections/project/projectOffers.ts | const remove = projectPress(subject, "app_deletion"); → const remove = projectPress(undefined, "app_deletion");
it("PJ-WEB-HELD-ACTIONS: Rename and Delete stay in their places with the reason while another change holds the project or nobody has answered yet; breaks: an Owner sees both vanish and is told only an Owner may use them", () => {
  const why = "The project is being renamed.";
  const may = ["app_rename", "app_deletion"].map((act) => ({
    act,
    not: "operation_in_flight",
    line: why,
  }));
  const held = { kind: "held", why };
  expect(projectAccess(undefined, { may }, false)).toEqual({
    rename: held,
    remove: held,
    readOnly: false,
  });
  expect(projectAccess(undefined, undefined, false)).toEqual({
    rename: UNREAD_PRESS,
    remove: UNREAD_PRESS,
    readOnly: false,
  });
});

// witness: packages/client-runtime/src/data/projections/project/projectOffers.ts | zerops.kind === "absent" && git → git
it("PJ-WEB-ADD-STAGE: Add a Stage is gone where it is never the reader's, stays held while a change runs or nobody answered, and is offered where a Stage may be delivered to Git; breaks: Add a Stage vanishes while the project is renamed, or a reader without the right is given it", () => {
  const stage = (not?: string) => ({
    may: [{ act: "add_stage", ...(not === undefined ? {} : { not, line: "Why." }) }],
  });
  const git = { add_git_environment: { allow: true as const } };
  expect(addStagePress(stage(), undefined)).toEqual({ kind: "offered" });
  expect(addStagePress(stage("operation_running"), git)).toEqual({ kind: "held", why: "Why." });
  expect(addStagePress(stage("not_project_admin"), undefined)).toEqual({
    kind: "absent",
    why: "Why.",
  });
  expect(addStagePress(stage("not_project_admin"), git)).toEqual({ kind: "offered" });
  expect(addStagePress(undefined, undefined)).toEqual(UNREAD_PRESS);
});

import { AtomRegistry } from "effect/reactivity";
import { failedNext, openOffer } from "../../zerops/__fixtures__/nextRelease.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { hqAppReleasesScope, hqAppsScope } from "../families/hqNavigation.ts";
import { releaseOfProject } from "./project/projectRelease.ts";

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts | failed: failed ? (next.tag ?? null) : null, → failed: null,
it("PJ-NEXTREVIEW: A failed headline keeps the next permitted review", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const key = { orgId: "org", appId: "app" };
  const revision = { kind: "hq", incarnation: "test", revision: 1 } as const;
  for (const [scope, row] of [
    [
      hqAppsScope(key.orgId),
      { family: "hqApp", id: key.appId, revision, value: { id: key.appId, name: "App" } },
    ],
    [
      hqAppReleasesScope(key.orgId),
      {
        family: "hqAppReleases",
        id: key.appId,
        revision,
        value: { id: key.appId, releaseOffer: openOffer, next: failedNext, problems: [] },
      },
    ],
  ] as const) {
    store.dispatch({ kind: "baseline-begin", scope, generation: 0 });
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 0,
      via: "hq-stream",
      members: [key.appId],
      rows: [row],
    });
  }
  expect(releaseOfProject.derive(readsOfState(store.state()), key)).toMatchObject({
    failed: "v0.9.0",
    offered: true,
    suggestion: "v1.0.0",
  });
});
