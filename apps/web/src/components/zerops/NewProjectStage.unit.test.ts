import type { AccessChange } from "@t3tools/client-runtime/zerops/projectAccess";
import { act, createElement } from "react";
import { create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { NewProjectStage } from "./NewProjectStage";
import type { AccessHeld } from "./projects/ProjectAccessChips";
import type { NewProjectFormInput } from "./ZeropsNewProjectForm";

let view: ReactTestRenderer | undefined;
// A touch screen: the page focuses no field, which the renderer has none of.
const globals = globalThis as Record<string, unknown>;
beforeEach(() => {
  globals.window = { matchMedia: () => ({ matches: false }) };
});
afterEach(() => {
  act(() => view?.unmount());
  view = undefined;
  delete globals.window;
});

/** What a node says, its own words and its children's. */
function text(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(text).join("");
}

/** The page with Quinn to meet, and what its *Project access* section was last given. */
function stage(more: Partial<NewProjectFormInput> = {}) {
  const given: { held: AccessHeld | undefined } = { held: undefined };
  const input: NewProjectFormInput = {
    locations: [],
    locationId: "prg1",
    onLocation: () => undefined,
    loading: false,
    locationError: null,
    defaultBotName: "Quinn",
    proposeAnotherName: () => "Rhea",
    takenBotNames: { names: [], complete: true },
    defaultTintFor: () => "coral",
    creating: false,
    names: { check: () => ({ kind: "ok" }), opensKeptCode: () => false },
    onCreate: () => undefined,
    access: (held) => {
      given.held = held;
      return createElement("output", null, "access");
    },
    ...more,
  };
  act(() => {
    view = create(createElement(NewProjectStage, { input, opensAt: "project" }));
  });
  const root = view!.root;
  const press = (label: string) => {
    const button = root.find(
      (node) =>
        node.type === "button" && (node.props["aria-label"] === label || text(node) === label),
    );
    act(() => button.props.onClick?.({ preventDefault: () => undefined }));
  };
  const submit = () =>
    act(() => root.findByType("form").props.onSubmit({ preventDefault: () => undefined }));
  const startDisabled = () =>
    root.find((node) => node.type === "button" && text(node) === "Start a project").props.disabled;
  return { given, press, submit, startDisabled, root };
}

const developerHidden: ReadonlyArray<AccessChange> = [];

// witness: apps/web/src/components/zerops/ZeropsNewProjectForm.tsx | form.accessHeld, undefined, → { chosen: [], choose: () => undefined }, undefined,
it("MN-ACCESS-KEPT: Who a person chose in New project's access stays chosen through the Mate's edit, whether it is cancelled or saved; breaks: a Developer hidden before editing the Mate is given access again", () => {
  const page = stage();
  act(() => page.given.held?.choose(developerHidden));

  page.press("Edit Quinn");
  page.press("Cancel");
  expect(page.given.held?.chosen).toBe(developerHidden);

  page.press("Edit Quinn");
  page.submit();
  expect(page.given.held?.chosen).toBe(developerHidden);
});

// witness: apps/web/src/components/zerops/ZeropsNewProjectForm.tsx | (limited && ended?.startAgain === undefined) || → false ||
it("MN-LIMIT-HOLDS: New project holds Start while the organization holds as many projects as Zerops lets an unverified one, and Enter makes nothing then; below the limit Start is offered; breaks: a Create Zerops is certain to refuse is sent", () => {
  let created = 0;
  const full = stage({
    forecast: "It holds 2, so Zerops will refuse this one.",
    onCreate: () => (created += 1),
  });
  act(() =>
    full.root
      .find((node) => node.type === "input" && node.props.id !== undefined && node.props.onChange)
      .props.onChange({ currentTarget: { value: "Shop" }, target: { value: "Shop" } }),
  );
  full.submit();
  expect(full.startDisabled()).toBe(true);
  expect(created).toBe(0);
  act(() => view?.unmount());

  view = undefined;
  expect(stage({ forecast: null }).startDisabled()).toBe(false);
});

// witness: apps/web/src/components/zerops/ZeropsNewProjectForm.tsx | if (limited) return; → ;
it("MN-LIMIT-RETRY: A Create Zerops refused for credit offers no Try again while the organization is still at its limit, and Enter sends nothing again; breaks: a refusal certain to repeat is sent again", () => {
  let sent = 0;
  const page = stage({
    forecast: "It holds 2, so Zerops will refuse this one.",
    retry: { reason: "This organization needs credit.", send: () => (sent += 1) },
  });
  page.submit();
  expect(sent).toBe(0);
  const again = page.root.find((node) => node.type === "button" && text(node) === "Try again");
  expect(again.props.disabled).toBe(true);
});
