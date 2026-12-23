import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { Dialog } from "~/components/ui/dialog";

import { ZeropsEnvironmentCreationForm } from "./ZeropsEnvironmentCreationDialog";
import type { DraftPeople } from "./projects/accessDraft.logic";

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
function form(limited: boolean, people: DraftPeople = { kind: "ready", userRoles: [] }) {
  const sent: Array<{ readonly userRoles?: unknown }> = [];
  const drawn = (now: DraftPeople) =>
    createElement(
      Dialog,
      { open: true, onOpenChange: () => undefined },
      createElement(ZeropsEnvironmentCreationForm, {
        groupName: "Shop",
        defaultName: "Quinn",
        takenBotNames: { names: [], complete: true },
        tier: { kind: "tier", tier: "stage", revision: "r1" } as never,
        recipe: "present",
        defaultTintFor: () => "coral" as const,
        onCancel: () => undefined,
        onCreate: (choice) => sent.push(choice),
        access: { people: now, draw: () => null },
        ...(limited
          ? { forecast: createElement("p", null, "It holds 2, so Zerops will refuse this one.") }
          : {}),
      }),
    );
  act(() => {
    view = create(drawn(people));
  });
  const read = (now: DraftPeople) => act(() => view!.update(drawn(now)));
  const root = view!.root;
  const submit = () =>
    act(() => root.findByType("form").props.onSubmit({ preventDefault: () => undefined }));
  const submitButton = () =>
    root.find((node) => node.type === "button" && node.props.type === "submit");
  return { sent, submit, submitButton, root, read };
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

// witness: apps/web/src/components/zerops/ZeropsNewMateForm.tsx | if (submit.kind === "create" && people.kind === "ready") return create(submit.recipe); → if (submit.kind === "create") return create(submit.recipe);
it("MN-ADDPEOPLE-FORM: Add pressed while the app's people are read waits for them and goes by itself with them, and a read that failed is asked again by the next press; breaks: a new Mate is made without the people who reach the app", () => {
  const people = [{ clientUserId: "colleague", roleCode: "ADMIN" }];
  const mate = form(false, { kind: "reading" });
  mate.submit();
  expect(mate.sent).toHaveLength(0);
  expect(mate.submitButton().props.disabled).toBe(true);
  let asked = 0;
  mate.read({ kind: "failed", again: () => (asked += 1) });
  expect(mate.submitButton().props.disabled).toBe(false);
  mate.submit();
  expect([asked, mate.sent.length]).toEqual([1, 0]);
  mate.read({ kind: "ready", userRoles: people });
  expect(mate.sent.map(({ userRoles }) => userRoles)).toEqual([people]);
});
