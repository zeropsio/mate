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
  const drawn = (next: NewProjectFormInput) =>
    createElement(NewProjectStage, { input: next, opensAt: "project" });
  act(() => {
    view = create(drawn(input));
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
  /** The page once its host has read more. */
  const read = (now: Partial<NewProjectFormInput>) =>
    act(() => view!.update(drawn({ ...input, ...now })));
  const name = (value: string) =>
    act(() =>
      root
        .find((node) => node.type === "input" && node.props["aria-label"] === "Project name")
        .props.onChange({ currentTarget: { value }, target: { value } }),
    );
  return { given, press, submit, startDisabled, read, name, root };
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

// witness: apps/web/src/components/zerops/ZeropsNewProjectForm.tsx | if (reading || submit.kind === "wait") setWaiting(true); → if (submit.kind === "wait") setWaiting(true);
it("MN-PRESS-KEPT: Start pressed while the organization is still read is kept and goes once when it is, pressed twice or not; one whose name is changed meanwhile, or that the reading refuses, does not go; breaks: a press right after the page opens makes nothing, or two projects", () => {
  const made: Array<string> = [];
  const onCreate: NewProjectFormInput["onCreate"] = ({ name }) => made.push(name);
  const opened = () => {
    act(() => view?.unmount());
    const page = stage({ loading: true, onCreate });
    page.name("Shop");
    expect(page.startDisabled()).toBe(false);
    page.submit();
    page.submit();
    expect(page.startDisabled()).toBe(true);
    expect(made).toEqual([]);
    return page;
  };

  const kept = opened();
  kept.read({ loading: false, onCreate });
  kept.read({ loading: false, onCreate });
  expect(made).toEqual(["Shop"]);
  made.length = 0;

  const renamed = opened();
  renamed.name("Shop two");
  renamed.read({ loading: false, onCreate });
  expect(made).toEqual([]);

  const refused = opened();
  refused.read({
    loading: false,
    onCreate,
    forecast: "It holds 2, so Zerops will refuse this one.",
  });
  refused.read({ loading: false, onCreate });
  expect(made).toEqual([]);
});

// witness: apps/web/src/components/zerops/ZeropsNewProjectForm.tsx | (input.locationError !== null || stalled?.ends === true) → input.locationError !== null
it("MN-PRESS-ENDS: Start pressed on a read that is not coming says why and is let go, and is offered again once it is read, making nothing by itself; before a press nothing is said; breaks: a press spins for ever, or makes a project long after its person gave up", () => {
  const made: Array<string> = [];
  const why = "Mate's servers aren't reachable. Reconnecting…";
  const input: Partial<NewProjectFormInput> = {
    takenBotNames: { names: [], complete: false },
    onCreate: ({ name }) => made.push(name),
  };
  const page = stage(input);
  page.name("Shop");
  page.read({ ...input, unanswered: { line: why, ends: true } });
  expect(text(page.root)).not.toContain(why);
  page.submit();
  expect(text(page.root)).toContain(why);
  expect(text(page.root)).not.toContain("Checking names…");
  expect(page.startDisabled()).toBe(true);

  page.read({ onCreate: input.onCreate!, takenBotNames: { names: [], complete: true } });
  expect(text(page.root)).not.toContain(why);
  expect(made).toEqual([]);
  expect(page.startDisabled()).toBe(false);
  page.submit();
  expect(made).toEqual(["Shop"]);
});

// witness: apps/web/src/components/zerops/ZeropsNewProjectForm.tsx | const slow = stalled?.ends === false ? stalled.line : undefined; → const slow = undefined;
it("MN-PRESS-SLOW: Start pressed on names that are slow to come says so, not as a refusal, and goes by itself once they are read; breaks: a slow answer looks like a refused project, or loses the press", () => {
  const made: Array<string> = [];
  const why = "Answers are slow right now. Still waiting…";
  const input: Partial<NewProjectFormInput> = {
    takenBotNames: { names: [], complete: false },
    onCreate: ({ name }) => made.push(name),
    unanswered: { line: why, ends: false },
  };
  const page = stage(input);
  page.name("Shop");
  page.submit();
  const said = page.root.findAll((node) => node.type === "p" && text(node) === why);
  expect(said.map((node) => node.props["data-variant"])).toEqual(["remark"]);
  expect(text(page.root)).toContain("Checking names…");
  page.read({ onCreate: input.onCreate!, takenBotNames: { names: [], complete: true } });
  expect(made).toEqual(["Shop"]);
});
