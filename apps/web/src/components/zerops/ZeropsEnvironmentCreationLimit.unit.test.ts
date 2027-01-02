import type { TakenBotNames } from "@t3tools/client-runtime/zerops/projections";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";
import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { Dialog } from "~/components/ui/dialog";
import type { CreationReadsTrouble } from "~/zerops/creationReads";

import { AddAutomatedMatesForm } from "./AddAutomatedMatesForm";
import { ZeropsEnvironmentCreationForm } from "./ZeropsEnvironmentCreationDialog";
import type { AccessHeld } from "./projects/ProjectAccessChips";

let view: ReactTestRenderer | undefined;
const globals = globalThis as Record<string, unknown>;
beforeEach(() => {
  globals.Element = class {};
  const heard = () => undefined;
  globals.window = {
    matchMedia: () => ({ matches: false }),
    Element: globals.Element,
    addEventListener: heard,
    removeEventListener: heard,
  };
});
afterEach(() => {
  act(() => view?.unmount());
  view = undefined;
  delete globals.window;
  delete globals.Element;
});

/** A create form of the project Shop, at Zerops' limit where `limited`; what it sent. */
function form(limited: boolean, names: TakenBotNames = { names: [], complete: true }) {
  const sent: Array<{ readonly accessChanges?: unknown }> = [];
  const given: { held: AccessHeld | undefined } = { held: undefined };
  const drawn = (takenBotNames: TakenBotNames, unanswered?: CreationReadsTrouble) =>
    createElement(
      Dialog,
      { open: true, onOpenChange: () => undefined },
      createElement(ZeropsEnvironmentCreationForm, {
        groupName: "Shop",
        defaultName: "Quinn",
        takenBotNames,
        unanswered,
        proposeAnotherName: () => "Rhea",
        tier: { kind: "tier", tier: "stage", revision: "r1" } as never,
        recipe: "present",
        defaultTintFor: () => "coral" as const,
        onAutomated: () => undefined,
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
  const read = (now: TakenBotNames, unanswered?: CreationReadsTrouble) =>
    act(() => view!.update(drawn(now, unanswered)));
  return { sent, submit, submitButton, given, read };
}

// witness: apps/web/src/components/zerops/ZeropsNewMateForm.tsx | if (closed !== undefined || limited || ended) return; → if (closed !== undefined || ended) return;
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

// witness: apps/web/src/components/zerops/ZeropsNewMateForm.tsx | if (ended && pressedFor !== null) setPressedFor(null); → ;
it("MN-ADD-ENDS: Add pressed on names that are not coming is let go, and once they are read it waits for another press; breaks: Add spins for ever, or adds a Mate long after its person gave up", () => {
  const mate = form(false, { names: [], complete: false });
  mate.submit();
  expect(mate.submitButton().props["aria-busy"]).toBe(true);
  mate.read(
    { names: [], complete: false },
    { line: "Mate's servers aren't reachable. Reconnecting…", ends: true },
  );
  expect(mate.submitButton().props["aria-busy"]).toBeUndefined();
  expect(mate.submitButton().props.disabled).toBe(true);
  mate.read({ names: [], complete: true });
  expect(mate.sent).toHaveLength(0);
  mate.submit();
  expect(mate.sent).toHaveLength(1);
});

// witness: apps/web/src/components/zerops/AddAutomatedMatesForm.tsx | if (ended && waitingPress) setWaitingPress(false); → ;
it("MN-ADD-ENDS-AUTOMATED: Automated Mates' Add on names that are not coming is let go with the reason, and adds none by itself once they are read; breaks: automated Mates start long after their person gave up", () => {
  let sent = 0;
  const why = "Mate's servers aren't reachable. Reconnecting…";
  const drawn = (complete: boolean, unanswered?: CreationReadsTrouble) =>
    createElement(
      Dialog,
      { open: true, onOpenChange: () => undefined },
      createElement(AddAutomatedMatesForm, {
        groupName: "Shop",
        propose: () => "Rhea",
        takenBotNames: { names: [], complete },
        unanswered,
        tintFor: () => "coral" as const,
        tier: { kind: "tier", tier: "stage", revision: "r1" } as never,
        tierLoading: false,
        sources: { kind: "reading" },
        limits: undefined,
        onCreate: () => (sent += 1),
      }),
    );
  act(() => {
    view = create(drawn(false));
  });
  const { root } = view!;
  act(() => root.findByType("form").props.onSubmit({ preventDefault: () => undefined }));
  act(() => view!.update(drawn(false, { line: why, ends: true })));
  const add = root.find((node) => node.type === "button" && node.props.type === "submit");
  expect(add.props["aria-busy"]).toBeUndefined();
  expect(add.props.disabled).toBe(true);
  expect(root.findAll((node) => node.type === "p" && node.props.children === why)).toHaveLength(1);
  act(() => view!.update(drawn(true)));
  expect(sent).toBe(0);
});

// witness: apps/web/src/components/zerops/AddAutomatedMatesForm.tsx | if (!names.includes(free)) → if (names.includes(free))
it("MN-AUTOMATED-FREE-NAME: An automated Mate whose proposed name turns out taken is added under a free one; breaks: Add refuses a name its dialog gives nobody a way to change", () => {
  const sent: Array<ReadonlyArray<string>> = [];
  const free = ["Rhea", "Milo", "Wren", "Iris"];
  const drawn = (names: ReadonlyArray<string>) =>
    createElement(
      Dialog,
      { open: true, onOpenChange: () => undefined },
      createElement(AddAutomatedMatesForm, {
        groupName: "Shop",
        first: { name: "Quinn", face: { tint: "coral", shape: MATE_SHAPE_OF_TINT.coral } },
        propose: (taken) => free.find((name) => !taken.includes(name)) ?? "Juno",
        takenBotNames: { names, complete: names.length > 0 },
        tintFor: () => "coral" as const,
        tier: { kind: "tier", tier: "stage", revision: "r1" } as never,
        tierLoading: false,
        sources: { kind: "reading" },
        limits: undefined,
        onCreate: ({ mates }) => sent.push(mates.map(({ name }) => name)),
      }),
    );
  act(() => {
    view = create(drawn([]));
  });
  act(() => view!.update(drawn(["Quinn"])));
  act(() => view!.root.findByType("form").props.onSubmit({ preventDefault: () => undefined }));
  expect(sent).toHaveLength(1);
  expect(sent[0]).toHaveLength(1);
  expect(sent[0]).not.toContain("Quinn");
});
