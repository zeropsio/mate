import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { Dialog } from "~/components/ui/dialog";

import { ZeropsEnvironmentCreationForm } from "./ZeropsEnvironmentCreationDialog";
import type { AccessHeld } from "./projects/ProjectAccessChips";

let view: ReactTestRenderer | undefined;
const globals = globalThis as Record<string, unknown>;
beforeEach(() => {
  globals.window = { matchMedia: () => ({ matches: false }) };
});
afterEach(() => {
  act(() => view?.unmount());
  view = undefined;
  delete globals.window;
});

/** A create form of the project Shop, at Zerops' limit where `limited`; what it sent. */
function form(limited: boolean, names: TakenBotNames = { names: [], complete: true }) {
  const sent: Array<{ readonly accessChanges?: unknown }> = [];
  const given: { held: AccessHeld | undefined } = { held: undefined };
  const drawn = (takenBotNames: TakenBotNames) =>
    createElement(
      Dialog,
      { open: true, onOpenChange: () => undefined },
      createElement(ZeropsEnvironmentCreationForm, {
        groupName: "Shop",
        defaultName: "Quinn",
        takenBotNames,
        proposeAnotherName: () => "Rhea",
        tier: { kind: "tier", tier: "stage", revision: "r1" } as never,
        recipe: "present",
        defaultTintFor: () => "coral" as const,
        onCancel: () => undefined,
        onCreate: (choice) => sent.push(choice),
        access: (held) => {
          given.held = held;
          return null;
        },
        ...(limited
          ? { forecast: createElement("p", null, "It holds 2, so Zerops will refuse this one.") }
          : {}),
      }),
    );
  act(() => {
    view = create(drawn(names));
  });
  const root = view!.root;
  const submit = () =>
    act(() => root.findByType("form").props.onSubmit({ preventDefault: () => undefined }));
  const submitButton = () =>
    root.find((node) => node.type === "button" && node.props.type === "submit");
  const read = (now: TakenBotNames) => act(() => view!.update(drawn(now)));
  return { sent, submit, submitButton, given, read };
}

// witness: apps/web/src/components/zerops/ZeropsNewMateForm.tsx | if (closed !== undefined || limited) return; → if (closed !== undefined) return;
it("MN-LIMIT-MATE: New Mate at Zerops' project limit holds Add and Enter sends nothing; below it, it sends; breaks: a Mate whose project Zerops is certain to refuse is asked for", () => {
  const full = form(true);
  full.submit();
  expect(full.sent).toHaveLength(0);
  expect(full.submitButton().props.disabled).toBe(true);
  act(() => view?.unmount());
  view = undefined;
  const room = form(false);
  room.submit();
  expect(room.sent).toHaveLength(1);
});

// witness: apps/web/src/components/zerops/ZeropsNewMateForm.tsx | ...(chosen.length === 0 ? {} : { accessChanges: chosen }), → ...{},
it("MN-ADDPEOPLE-FORM: Add goes at once, whatever is read of the app's people, and hands over only whose access was changed by hand; breaks: a slow list of people holds a new Mate back, or a person taken off in the dialog reaches it", () => {
  const untouched = form(false);
  untouched.submit();
  expect(untouched.sent.map(({ accessChanges }) => accessChanges)).toEqual([undefined]);
  act(() => view?.unmount());
  const changes = [{ clientUserId: "colleague", roleCode: "NO_ACCESS" as const }];
  const mate = form(false);
  act(() => mate.given.held?.choose(changes));
  mate.submit();
  expect(mate.sent.map(({ accessChanges }) => accessChanges)).toEqual([changes]);
});

// witness: apps/web/src/components/zerops/ZeropsNewMateForm.tsx | if (pressedFor?.bot !== "") setPressedFor(null); → setPressedFor(null);
it("MN-ADD-KEPT: Add pressed before the Mates' names are read goes once when they are, with the name then offered; breaks: Add pressed as its dialog opens says it checks the names and then adds nobody", () => {
  const mate = form(false, { names: [], complete: false });
  mate.submit();
  mate.submit();
  expect(mate.sent).toHaveLength(0);
  mate.read({ names: ["Quinn"], complete: true });
  mate.read({ names: ["Quinn"], complete: true });
  expect(mate.sent).toMatchObject([{ name: "Rhea" }]);
});
