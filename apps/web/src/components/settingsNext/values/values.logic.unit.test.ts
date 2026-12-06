import { NOT_READ_VAULT, type VaultScope } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import type { VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";

import { valuesPanel, valuesPanelKind } from "./values.logic";

const shared: VaultScope = {
  ref: { kind: "shared" },
  id: "shared",
  hostname: null,
  kind: "shared",
  serviceType: null,
  editable: false,
  values: [],
  reads: [],
  startedAt: null,
  running: false,
  deploying: false,
};

const reader: VaultPanelBodyProps = {
  view: { status: "ready", complete: true, scopes: [shared], notLive: [] },
  actor: "environment",
  who: { kind: "environment", name: "Production" },
  pending: new Map(),
  restarting: new Set(),
  impactOf: () => ({ restart: [], unread: false, literal: [] }),
  onWrite: async () => ({ ok: false, code: null, message: null }),
  onRestart: async () => {},
};

const editor: VaultPanelBodyProps = {
  ...reader,
  view: { ...reader.view, scopes: [{ ...shared, editable: true }] },
};

// witness: apps/web/src/components/settingsNext/values/values.logic.ts | some((scope) => scope.editable) → some((scope) => scope.kind === "shared")
it("SNV1: Settings offers vault edits only when the vault projection marks a scope editable.", () => {
  expect(valuesPanel(reader).kind).toBe("read");
  expect(valuesPanel(editor).kind).toBe("edit");
});

// witness: apps/web/src/components/settingsNext/values/values.logic.ts | view.complete || view.status === "failed" → view.complete
it("SNV3: Settings waits for the Vault read to complete or fail before offering View values.", () => {
  expect(valuesPanelKind(NOT_READ_VAULT)).toBe("pending");
  expect(valuesPanelKind({ ...reader.view, complete: false })).toBe("pending");
  expect(valuesPanelKind({ ...NOT_READ_VAULT, status: "failed" })).toBe("read");
  expect(valuesPanelKind(reader.view)).toBe("read");
  expect(valuesPanelKind({ ...editor.view, complete: false })).toBe("edit");
});

// witness: apps/web/src/components/settingsNext/values/values.logic.ts | return { kind: "edit", panel } as const; → return { kind: "edit", panel: input } as const;
it("SNV2: An available reveal transport alone does not offer a hidden value in Settings.", () => {
  const values = valuesPanel({
    ...editor,
    onReveal: async () => ({ ok: false, code: "notInSudoMode" }),
  });
  expect(values.kind).toBe("edit");
  expect(values.kind === "edit" && Object.hasOwn(values.panel, "onReveal")).toBe(false);
});
