import { expect, it } from "vite-plus/test";

import { ZeropsApiError } from "../../zerops/errors.ts";
import type { HqRevealRecord } from "../../zerops/hq/chief.ts";
import { OperationStopped } from "../operations/runToEnd.ts";
import type { VaultScope, VaultValue, VaultView } from "../projections/vaultModel.ts";
import { makeVaultReveal } from "./vaultReveal.ts";

/** A Zerops door holding one sensitive value per reveal path; a refused path throws its error. */
const door =
  (values: Readonly<Record<string, string>>, refused: Readonly<Record<string, ZeropsApiError>>) =>
  async <T>(path: string): Promise<T> => {
    const refusal = refused[path];
    if (refusal !== undefined) throw refusal;
    const content = values[path];
    if (content === undefined) throw new ZeropsApiError("Not found", "not-found", 404, null);
    return { content } as T;
  };

const secret = (id: string, key: string): VaultValue => ({
  id,
  key,
  sensitive: true,
  value: null,
  createdAt: null,
  changedAt: null,
  madeByZerops: false,
  readers: [],
});

const scope = (
  place: Pick<VaultScope, "ref" | "id" | "hostname" | "kind">,
  values: ReadonlyArray<VaultValue>,
): VaultScope => ({
  ...place,
  serviceType: null,
  editable: true,
  values,
  reads: [],
  startedAt: null,
  running: false,
  deploying: false,
});

const VIEW: VaultView = {
  status: "ready",
  complete: true,
  notLive: [],
  scopes: [
    scope({ ref: { kind: "shared" }, id: "shared", hostname: null, kind: "shared" }, [
      secret("v1", "API_KEY"),
      secret("v4", "REFUSED"),
    ]),
    scope(
      { ref: { kind: "service", serviceId: "s6" }, id: "s6", hostname: "db", kind: "runtime" },
      [secret("v1", "PASSWORD")],
    ),
  ],
};
const SHARED = { projectId: "p1", view: VIEW, scope: { kind: "shared" }, id: "v1" } as const;
const SERVICE = {
  projectId: "p1",
  view: VIEW,
  scope: { kind: "service", serviceId: "s6" },
  id: "v1",
} as const;

const vault = () =>
  makeVaultReveal({
    door: door(
      { "/project-env/v1/reveal": "v2", "/user-data/v1/reveal": "v3" },
      {
        "/project-env/v4/reveal": new ZeropsApiError("Forbidden", "forbidden", 403, "v5"),
      },
    ),
  });

// witness: packages/client-runtime/src/data/adapters/vaultReveal.ts | await revealProjectVariable(client.door, id) → await revealServiceVariable(client.door, id)
it("AD67: Revealing a Shared secret asks through the project's values and a service's through its own, and a refusal keeps the platform's code, never a value", async () => {
  const kept = async () => undefined;
  expect(await vault().reveal(SHARED, kept)).toEqual({ ok: true, value: "v2" });
  expect(await vault().reveal(SERVICE, kept)).toEqual({ ok: true, value: "v3" });
  expect(await vault().reveal({ ...SHARED, id: "v4" }, kept)).toEqual({ ok: false, code: "v5" });
});

// witness: packages/client-runtime/src/data/adapters/vaultReveal.ts | return { ok: false, code: code ?? REVEAL_NOT_RECORDED }; → return answer;
it("AD-RECEIPTFIRST: A hidden value is shown on no surface unless HQ kept its receipt: HQ's refusal and its silence each answer their own code, never the value", async () => {
  const refused = async () => {
    throw new OperationStopped("Refused", "reveal_unrecordable");
  };
  const silent = async () => {
    throw new Error("No answer.");
  };
  expect(await vault().reveal(SHARED, refused)).toEqual({ ok: false, code: "reveal_unrecordable" });
  expect(await vault().reveal(SHARED, silent)).toEqual({ ok: false, code: "reveal_not_recorded" });
});

// witness: packages/client-runtime/src/data/adapters/vaultReveal.ts | ...(place.hostname === null ? {} : { service: place.hostname }), → ...(place.hostname === null ? { service: "" } : {}),
it("AD-RECEIPTNAMES: A receipt names the project, the service and the variable of the value shown, never the value, and a value Zerops refuses leaves none", async () => {
  const receipts: HqRevealRecord[] = [];
  const keep = async (receipt: HqRevealRecord) => receipts.push(receipt);
  await vault().reveal(SHARED, keep);
  await vault().reveal(SERVICE, keep);
  await vault().reveal({ ...SHARED, id: "v4" }, keep);
  expect(receipts).toEqual([
    { projectId: "p1", key: "API_KEY" },
    { projectId: "p1", service: "db", key: "PASSWORD" },
  ]);
});
