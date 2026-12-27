// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { TUNNEL_DIGESTS, tunnelSource } from "./computer-tunnel.ts";

const repository = NodePath.resolve(import.meta.dirname, "../..");

describe("the connector's tunnel", () => {
  /** Without this a changed tunnel is found only by the web's deploy, which then fails. */
  it("is the one its program names: after a change run node scripts/computer-tunnels.ts", () => {
    const named = JSON.parse(
      NodeFS.readFileSync(NodePath.join(repository, TUNNEL_DIGESTS), "utf8"),
    ) as { readonly source: string };
    expect(named.source).toBe(tunnelSource(repository));
  });
});
