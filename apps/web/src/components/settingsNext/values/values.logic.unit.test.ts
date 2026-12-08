import { NOT_READ_VAULT, type VaultScope, type VaultValue } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import type { VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";

import {
  recordedReveal,
  valuesOfferOf,
  valuesPanel,
  valuesPanelKind,
  valuesPresses,
  type ValuesOffers,
} from "./values.logic";

const secret: VaultValue = {
  id: "var-db-password",
  key: "DB_PASSWORD",
  sensitive: true,
  value: null,
  createdAt: null,
  changedAt: null,
  madeByZerops: false,
  readers: [],
};

const shared: VaultScope = {
  ref: { kind: "shared" },
  id: "shared",
  hostname: null,
  kind: "shared",
  serviceType: null,
  editable: true,
  values: [secret],
  reads: [],
  startedAt: null,
  running: false,
  deploying: false,
};

const offered: ValuesOffers = {
  status: "ready",
  byId: new Map([
    ["shared", { edit: true, reveal: true }],
    ["var-db-password", { edit: true, reveal: true }],
  ]),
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

// witness: apps/web/src/components/settingsNext/values/values.logic.ts | editable: scope.editable && (offerOf?.(scope.id) ?? NO_OFFER).edit, → editable: scope.editable,
it("SNV1: Settings offers vault edits only where the vault projection marks a scope editable and HQ offers editing it.", () => {
  expect(valuesPanel(reader).kind).toBe("read");
  expect(valuesPanel({ ...reader, offerOf: (id) => valuesOfferOf(offered, id) }).kind).toBe("edit");
  const managed = { ...reader.view, scopes: [{ ...shared, editable: false }] };
  expect(
    valuesPanel({ ...reader, view: managed, offerOf: () => ({ edit: true, reveal: true }) }).kind,
  ).toBe("read");
});

// witness: apps/web/src/components/settingsNext/values/values.logic.ts | return { edit: offer.edit, reveal: offer.reveal && value.sensitive }; → return { edit: offer.edit, reveal: value.sensitive };
it("SNV2: An available reveal transport alone does not offer a hidden value in Settings.", () => {
  const none: ValuesOffers = { status: "ready", byId: new Map() };
  expect(valuesPresses((id) => valuesOfferOf(none, id), secret)).toEqual({
    edit: false,
    reveal: false,
  });
  expect(valuesPresses(undefined, secret)).toEqual({ edit: false, reveal: false });
});

// witness: apps/web/src/components/settingsNext/values/values.logic.ts | if (offers.status === "reading") return "pending"; → if (offers.status === "failed") return "pending";
it("SNV3: Settings waits for the Vault read and HQ's offers to answer or fail before offering View values.", () => {
  const reading: ValuesOffers = { status: "reading" };
  const failed: ValuesOffers = { status: "failed" };
  expect(valuesPanelKind(NOT_READ_VAULT, failed)).toBe("pending");
  expect(valuesPanelKind({ ...reader.view, complete: false }, failed)).toBe("pending");
  expect(valuesPanelKind({ ...NOT_READ_VAULT, status: "failed" }, failed)).toBe("read");
  expect(valuesPanelKind(reader.view, reading)).toBe("pending");
  expect(valuesPanelKind(reader.view, failed)).toBe("read");
  expect(valuesPanelKind(reader.view, offered)).toBe("edit");
});

// witness: apps/web/src/components/settingsNext/values/values.logic.ts | const offer = offerOf?.(value.id) ?? NO_OFFER; → const offer = offerOf?.(value.key) ?? NO_OFFER;
it("SNV4: Settings shows a Vault row's Edit and Reveal where HQ offers them for that row's id.", () => {
  expect(valuesPresses((id) => valuesOfferOf(offered, id), secret)).toEqual({
    edit: true,
    reveal: true,
  });
});

// witness: apps/web/src/components/settingsNext/values/values.logic.ts | return recorded.ok ? answer : { ok: false, code: recorded.code }; → return answer;
it("SNV5: Settings shows a revealed value only after HQ recorded the reveal.", async () => {
  const reveal = (refused: string | null) =>
    recordedReveal({
      projectId: "project-1",
      view: reader.view,
      reveal: async () => ({ ok: true, value: "hunter2" }),
      record: async () => (refused === null ? { ok: true } : { ok: false, code: refused }),
    });
  expect(await reveal("reveal_unrecordable")(shared.ref, secret.id)).toEqual({
    ok: false,
    code: "reveal_unrecordable",
  });
  expect(await reveal(null)(shared.ref, secret.id)).toEqual({ ok: true, value: "hunter2" });
});
