import { vaultRestarts, type VaultView, type VaultWrite } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { VAULT_FIXTURE } from "./vault/vaultFixture";
import { reviewAfter, VAULT_MASK, writeVaultBatch } from "./vault/vaultReview.logic";

const add = (key: string, sensitive = false): VaultWrite => ({
  kind: "add",
  key,
  value: `typed-${key}`,
  sensitive,
});

// witness: apps/web/src/components/zerops/vault/vaultReview.logic.ts | : restartsOf(written); → : restartsOf(writes);
it("MN-VAULTBATCH: Removing a value restarts its reader only if the replacement for its alias was saved", async () => {
  const app = VAULT_FIXTURE.scopes.find((scope) => scope.kind === "runtime")!;
  const reader = {
    serviceId: app.id,
    hostname: app.hostname!,
    via: ["RUN"],
    state: "live",
  } as const;
  const scope = app.ref;
  const values = [
    { ...app.values[0]!, id: "old", key: "OLD", value: "x", readers: [reader] },
    { ...app.values[0]!, id: "alias", key: "ALIAS", value: "${OLD}", readers: [reader] },
  ];
  const view: VaultView = {
    ...VAULT_FIXTURE,
    scopes: [{ ...app, values, reads: [{ key: "RUN", template: "${ALIAS}", refs: [] }] }],
    world: {
      shared: new Map(),
      sharedSystem: new Set(),
      services: [
        {
          serviceId: app.id,
          hostname: reader.hostname,
          kind: "runtime",
          system: new Set(),
          entries: new Map([["RUN", "${ALIAS}"]]),
          own: new Map(values.map(({ key, value }) => [key, value])),
        },
      ],
    },
  };
  const writes: VaultWrite[] = [
    { kind: "remove", key: "OLD", id: "old", from: null },
    { kind: "update", key: "ALIAS", id: "alias", from: null, value: "plain", sensitive: false },
  ];
  for (const outcome of ["refused", "unsure", "written"] as const) {
    const { written, plan } = await writeVaultBatch(
      writes,
      async (write) => (write.kind === "remove" ? "written" : outcome),
      (saved) =>
        vaultRestarts(
          view,
          saved.map((write) => ({ scope, write })),
        ),
    );
    expect(written.map((write) => write.key)).toEqual(
      outcome === "written" ? ["OLD", "ALIAS"] : ["OLD"],
    );
    expect(plan?.restart.map((service) => service.serviceId)).toEqual(
      outcome === "written" ? [app.id] : [],
    );
  }
});

// witness: apps/web/src/components/zerops/vault/vaultReview.logic.ts | key !== undefined && hidden.has(key) → false
it("MN-VAULTREVIEWLEFT: A review Zerops took in part keeps the changes it did not take with their typed values, and its text offers no saved one again; breaks: a refused value is gone with the review, or going back to the text saves the others twice", () => {
  const review = {
    scopeId: "shared",
    opened: [],
    text: { plain: "A=typed-A\nB=typed-B", sensitive: "S=typed-S\nT=typed-T" },
    writes: [add("A"), add("B"), add("S", true), add("T", true)],
    unsaved: new Set<string>(),
  };
  const tried = ["A", "B", "S", "T"];
  expect(reviewAfter(review, tried, new Set(["A", "S"]))).toEqual({
    scopeId: "shared",
    opened: [
      { key: "A", sensitive: false, value: "typed-A" },
      { key: "S", sensitive: true, value: null },
    ],
    text: { plain: review.text.plain, sensitive: `S=${VAULT_MASK}\nT=typed-T` },
    writes: [add("B"), add("T", true)],
    unsaved: new Set(["B", "T"]),
  });
  expect(reviewAfter(review, tried, new Set(tried))).toBeNull();
});
