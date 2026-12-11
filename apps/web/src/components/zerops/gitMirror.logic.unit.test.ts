import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";
import { mirrorGateLine } from "./gitMirror.logic.ts";

// Only the members mirrorGateLine reads: a live remote through the organization's app.
const remote = { via: "app", invalidSince: null } as unknown as RepoListEntry["remote"];
const app = { name: "Mate", appId: 7 };

// witness: apps/web/src/components/zerops/gitMirror.logic.ts | if (governance === null) → if (false)
it("MN-GATEUNREAD: A main whose GitHub rules did not answer says its protection is not known now; breaks: the dialog says nothing, as if main's protection were settled", () => {
  for (const rules of [{ kind: "unavailable" }, { kind: "read", governance: null }] as const) {
    expect(mirrorGateLine(remote, rules, app)).toEqual(
      expect.stringMatching(/can't tell now whether main is protected/),
    );
  }
  expect(mirrorGateLine(remote, { kind: "reading" }, app)).toBeUndefined();
  expect(mirrorGateLine(remote, { kind: "read", governance: "governed" }, app)).toMatch(
    /^Main is protected by Mate/,
  );
});
