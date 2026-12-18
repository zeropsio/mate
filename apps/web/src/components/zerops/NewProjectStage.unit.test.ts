import type { ProjectGrant } from "@t3tools/client-runtime/zerops/projectAccess";
import { act, createElement } from "react";
import { create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { NewProjectStage } from "./NewProjectStage";
import type { AccessHeld } from "./projects/ProjectAccessChips";
import type { NewProjectFormInput } from "./ZeropsNewProjectForm";

let view: ReactTestRenderer | undefined;
// A touch screen: the page focuses no field, which the renderer has none of.
beforeEach(() => vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) }));
afterEach(() => {
  act(() => view?.unmount());
  view = undefined;
  vi.unstubAllGlobals();
});

/** What a node says, its own words and its children's. */
function text(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(text).join("");
}

/** The page with Quinn to meet, and what its *Project access* section was last given. */
function stage() {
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
    access: (_onChange, _mate, _onOpen, held) => {
      given.held = held;
      return createElement("output", null, "access");
    },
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
  return { given, press, submit };
}

const developerHidden: ReadonlyArray<ProjectGrant> = [];

// witness: apps/web/src/components/zerops/ZeropsNewProjectForm.tsx | form.accessHeld, → undefined,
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
