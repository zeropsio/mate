import { HqEnvironmentId } from "@t3tools/contracts";
import { makeAccountStore } from "@t3tools/client-runtime/data";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { putLiveProgress } from "~/zerops/putLive.logic";
import { mateSettingsActions, projectSettingsSections } from "./project/projectSettings.logic";
import { projectSettingsReads } from "./project/projectSettingsReads";

// witness: apps/web/src/components/zerops/project/projectSettings.logic.ts | return { lifecycle, rows, check, deletion, version, notifications }; → return { lifecycle: actions?.stop === undefined ? lifecycle : [...lifecycle, { id: "stop-run", label: "Stop the run", onSelect: actions.stop }], rows, check, deletion, version, notifications };
it("MN397: Mate Settings offers configuration for a running Mate with an active run and unread messages", () => {
  const press = () => {};
  const reason = "Finish the current operation first.";
  const { lifecycle, rows, check, deletion, notifications } = mateSettingsActions({
    entries: [
      { id: "restart", label: "Restart", onSelect: press },
      { id: "stop", label: "Stop", onSelect: press },
      { id: "update", label: "Update", onSelect: press },
      { id: "quick", separator: true },
      { id: "rename-agent", label: "Rename Mate", onSelect: press },
      { id: "assign", label: "Hand over", onSelect: press },
      { id: "continue-move", label: "Continue", onSelect: press },
      { id: "end-move", label: "End", onSelect: press, variant: "destructive" },
      { id: "move", label: "Move", onSelect: press, disabled: true, why: reason },
      { id: "check-for-updates", label: "Check for updates", onSelect: press },
      { id: "delete", label: "Delete", onSelect: press, variant: "destructive" },
    ],
    muted: false,
    toggleMute: press,
    stop: press,
    toggleUnread: press,
  });
  expect(lifecycle.map(({ id }) => id)).toEqual([
    "restart",
    "stop",
    "update",
    "continue-move",
    "end-move",
  ]);
  expect(rows.map(({ id }) => id)).toEqual(["rename-agent", "assign", "move"]);
  expect(rows.at(-1)).toMatchObject({ disabled: true, why: reason });
  expect(check?.id).toBe("check-for-updates");
  expect(deletion?.id).toBe("delete");
  expect(notifications).toEqual({ enabled: true, toggle: press });
});

// witness: apps/web/src/components/zerops/project/projectSettings.logic.ts | attention.hiddenPlaces === true → attention.hiddenPlaces === false
it("MN396: Project Settings puts Vault first and marks Places for a reader who needs access to a place", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const projects = [
    {
      id: "external",
      environments: [
        {
          id: HqEnvironmentId.make("outside-production"),
          tier: "production",
          name: "Production",
          target: {
            kind: "outside",
            address: "https://shop.example.test/",
            setBy: "owner",
            setAt: "2026-12-03T12:00:00Z",
          },
        },
      ],
    },
    { id: "empty", environments: [] },
    {
      id: "reader",
      environments: [],
      hiddenEnvironments: [{ id: "private-stage", tier: "stage" }],
    },
  ] as const;
  store.dispatch({
    kind: "baseline-commit",
    scope: "hq:studio:hq-apps",
    generation: 0,
    via: "hq-stream",
    members: projects.map(({ id }) => id),
    rows: projects.map((value) => ({
      family: "hqApp",
      id: value.id,
      revision: { kind: "hq", incarnation: "test", revision: 1 },
      value,
    })),
  });
  try {
    for (const { id } of projects) {
      const read = registry.get(
        store.data.project(projectSettingsReads, { orgId: "studio", appId: id }),
      );
      const sections = projectSettingsSections(read);
      expect(
        sections.map((section) => section.id),
        id,
      ).toEqual(["vault", "places", "mates", "automation", "people", "merging", "code", "project"]);
      expect(
        sections.filter(({ attention }) => attention).map((section) => section.id),
        id,
      ).toEqual(id === "reader" ? ["places"] : []);
    }
  } finally {
    registry.dispose();
  }
});

// witness: apps/web/src/zerops/putLive.logic.ts | title: `Review ${project}'s first release`, → title: `${project} isn't live yet`,
it("MN223: A project page says not live yet once", () => {
  const titleCases = [
    { standing: { kind: "going", releasing: false, since: undefined }, title: "Putting p1 live" },
    { standing: { kind: "going", releasing: true, since: undefined }, title: "Putting p1 live" },
    { standing: { kind: "review" }, title: "Review p1's first release" },
    {
      standing: {
        kind: "waiting",
        id: "op-1",
        yours: true,
        press: "Continue",
        line: "Your Zerops sign-in ran out before it finished.",
      },
      title: "Putting p1 live is on hold",
    },
    {
      standing: {
        kind: "failed",
        failure: {
          step: "create",
          code: "projectLimitReached",
          at: "2026-11-29T10:05:00Z",
          origin: "zerops",
        },
      },
      title: "Couldn't put p1 live",
    },
  ] as const;
  for (const { standing, title } of titleCases) {
    expect(putLiveProgress("p1", standing).title, standing.kind).toBe(title);
  }
  expect(putLiveProgress("p1", { kind: "review" }).step).toBe(
    "Production is made. Its release waits for your review.",
  );
});
