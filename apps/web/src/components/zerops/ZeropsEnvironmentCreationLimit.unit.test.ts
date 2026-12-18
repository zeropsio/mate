import { act, createElement } from "react";
import { create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { Dialog } from "~/components/ui/dialog";

import { ZeropsEnvironmentCreationForm } from "./ZeropsEnvironmentCreationDialog";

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

function text(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(text).join("");
}

/** A create form of the project Shop, at Zerops' limit where `limited`; what it sent. */
function form(role: "dev" | "stage", limited: boolean) {
  const sent: unknown[] = [];
  act(() => {
    view = create(
      createElement(
        Dialog,
        { open: true, onOpenChange: () => undefined },
        createElement(ZeropsEnvironmentCreationForm, {
          groupName: "Shop",
          role,
          defaultName: role === "dev" ? "Quinn" : "Shop stage",
          defaultWithAgent: false,
          takenBotNames: { names: [], complete: true },
          tier: { kind: "tier", tier: "stage", revision: "r1" } as never,
          tierServices: ["app"],
          recipe: "present",
          defaultTintFor: () => "coral" as const,
          onCancel: () => undefined,
          onCreate: (choice) => sent.push(choice),
          ...(limited
            ? { forecast: createElement("p", null, "It holds 2, so Zerops will refuse this one.") }
            : {}),
        }),
      ),
    );
  });
  const root = view!.root;
  const submit = () =>
    act(() => root.findByType("form").props.onSubmit({ preventDefault: () => undefined }));
  const submitButton = () =>
    root.find((node) => node.type === "button" && node.props.type === "submit");
  return { sent, submit, submitButton, root };
}

// witness: apps/web/src/components/zerops/ZeropsEnvironmentCreationDialog.tsx | if (submit.kind === "create" && !limited) props.onCreate → if (submit.kind === "create") props.onCreate
it("MN-LIMIT-STAGE: A Stage's one sheet at Zerops' project limit says the limit and holds Add stage, and Enter sends nothing; below it, it sends; breaks: a Stage Zerops is certain to refuse is asked for", () => {
  const full = form("stage", true);
  full.submit();
  expect(full.sent).toHaveLength(0);
  expect(full.submitButton().props.disabled).toBe(true);
  expect(text(full.root)).toContain("Zerops will refuse this one");
  act(() => view?.unmount());
  view = undefined;
  const room = form("stage", false);
  room.submit();
  expect(room.sent).toHaveLength(1);
});

// witness: apps/web/src/components/zerops/ZeropsNewMateForm.tsx | if (closed !== undefined || limited) return; → if (closed !== undefined) return;
it("MN-LIMIT-MATE: New Mate at Zerops' project limit holds Add and Enter sends nothing; below it, it sends; breaks: a Mate whose project Zerops is certain to refuse is asked for", () => {
  const full = form("dev", true);
  full.submit();
  expect(full.sent).toHaveLength(0);
  expect(full.submitButton().props.disabled).toBe(true);
  act(() => view?.unmount());
  view = undefined;
  const room = form("dev", false);
  room.submit();
  expect(room.sent).toHaveLength(1);
});
