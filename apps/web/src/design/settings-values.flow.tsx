import type { VaultScope, VaultView } from "@t3tools/client-runtime/data";
import type { ComponentProps } from "react";

import { ValuesDoor, ValuesVault } from "~/components/settingsNext/values/ValuesVault";
import type { ValuesPanel } from "~/components/settingsNext/values/values.logic";
import type { VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";

import { defineFlow } from "./mount";
import states from "./settings-values.states";

const shared = {
  ref: { kind: "shared" },
  id: "shared",
  hostname: null,
  kind: "shared",
  serviceType: null,
  editable: true,
  values: [
    {
      id: "billing",
      key: "BILLING_TOKEN",
      sensitive: true,
      value: null,
      createdAt: null,
      changedAt: null,
      madeByZerops: false,
      readers: [{ serviceId: "web", hostname: "web", via: [], state: "live" }],
    },
    {
      id: "region",
      key: "APP_REGION",
      sensitive: false,
      value: "",
      createdAt: null,
      changedAt: null,
      madeByZerops: false,
      readers: [],
    },
  ],
  reads: [],
  startedAt: null,
  running: false,
  deploying: false,
} satisfies VaultScope;

const editor: VaultView = { status: "ready", complete: true, scopes: [shared], notLive: [] };
const reader: VaultView = { ...editor, scopes: [{ ...shared, editable: false }] };
const reading: VaultView = { status: "unread", complete: false, scopes: [], notLive: [] };
const partial: VaultView = { ...reader, complete: false };
const refused: VaultView = { ...reading, status: "failed" };
const empty: VaultView = { ...editor, scopes: [{ ...shared, values: [] }] };

const actions = {
  actor: "environment",
  who: { kind: "environment", name: "Production" },
  pending: new Map(),
  restarting: new Set(),
  impactOf: () => ({ restart: [], unread: false, literal: [] }),
  onWrite: async () => ({ ok: false, code: null, message: null }),
  onRestart: async () => {},
} satisfies Omit<VaultPanelBodyProps, "view">;

export default defineFlow<
  (typeof states.states)[number],
  ComponentProps<typeof ValuesDoor>,
  ValuesPanel["kind"]
>(states, {
  view: ValuesDoor,
  frame: "page",
  states: {
    editor: { name: "Production", children: <ValuesVault {...actions} view={editor} /> },
    reader: { name: "Production", children: <ValuesVault {...actions} view={reader} /> },
    reading: { name: "Production", children: <ValuesVault {...actions} view={reading} /> },
    partial: { name: "Production", children: <ValuesVault {...actions} view={partial} /> },
    refused: { name: "Production", children: <ValuesVault {...actions} view={refused} /> },
    empty: { name: "Production", children: <ValuesVault {...actions} view={empty} /> },
  },
});
