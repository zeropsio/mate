import { activeAccessChangeTargets } from "@t3tools/client-runtime/data";
import {
  harbor,
  waiting,
} from "@t3tools/client-runtime/data/projections/project/__fixtures__/projectAccess";
import { projectPeople } from "@t3tools/client-runtime/zerops/projectPeople";
import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it } from "vite-plus/test";

import { Button } from "../../ui/button";
import { ToggleGroup } from "../../ui/toggle-group";
import { placeAccessChanges } from "./ProjectPeople";
import { AddAccessPicker } from "./ProjectAccessChips";

// witness: apps/web/src/components/zerops/projects/ProjectAccessChips.tsx | picks.some(({ candidate }) => held(candidate)) → false
it("ARR-ACCESS-PICK: If a picked person's change starts elsewhere, Add waits until that change ends.", () => {
  const people = projectPeople({ ...harbor.people, projects: harbor.people.projects.slice(0, 1) });
  if (people.kind !== "people") throw new Error("Missing project members");
  const candidate = people.candidates.find(({ userId }) => userId === waiting.userId);
  if (!candidate) throw new Error("Missing grant recipient");
  const picker = (busy: boolean) =>
    createElement(AddAccessPicker, {
      candidates: people.candidates,
      onAdd: () => {},
      activeChanges: activeAccessChangeTargets(busy ? [waiting] : []),
    });
  let view!: ReactTestRenderer;
  act(() => {
    view = create(picker(false));
  });
  try {
    const choices = () =>
      view.root
        .findAllByType(ToggleGroup)
        .find((node) => node.props["aria-label"].includes(candidate.name));
    const add = () => view.root.findByType(Button).props.disabled;
    act(() => view.update(picker(true)));
    expect(choices()?.props.disabled).toBe(true);
    act(() => view.update(picker(false)));
    act(() => choices()?.props.onValueChange(["read"]));
    expect(add()).toBe(false);
    act(() => view.update(picker(true)));
    expect(add()).toBe(true);
    act(() => view.update(picker(false)));
    expect(add()).toBe(false);
  } finally {
    act(() => view.unmount());
  }
});

// witness: apps/web/src/components/zerops/projects/ProjectPeople.tsx | activeChanges: activeAccessChangeTargets(changes, sending) → activeChanges: activeAccessChangeTargets(here, sending)
it("ARR-ACCESS-OTHER: A waiting change on another project holds the same person's menu here without moving its recovery here.", () => {
  const { here, activeChanges } = placeAccessChanges(
    [{ ...waiting, kind: "projects" }],
    { projectIds: ["stage"] },
    [],
  );
  expect(here).toEqual([]);
  expect(activeChanges.has("quinn")).toBe(true);
  expect(activeChanges.has("rosa")).toBe(false);
});
