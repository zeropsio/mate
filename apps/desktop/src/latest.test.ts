// @effect-diagnostics nodeBuiltinImport:off -- reads the install script as it is served.
import * as NodeFS from "node:fs";

import { DESKTOP_RELEASES } from "@t3tools/shared/desktopReleases";
import { describe, expect, it } from "vite-plus/test";

import { fileFor, isNewer, readLatest } from "./latest.ts";

const file = { name: "Zerops-Mate-mac-arm64.zip", sha256: "a".repeat(64) };
const latest = { version: "1.2.0", files: { "mac-arm64": file } };

describe("what the source says is out", () => {
  it("names this Mac's file", () => {
    const read = readLatest(latest);
    expect(read && fileFor(read, "mac-arm64")).toEqual(file);
    expect(read && fileFor(read, "mac-x64")).toBeNull();
  });

  it.each([null, "1.2.0", { files: {} }, { version: "../1", files: {} }, { version: "1.2.0" }])(
    "is nothing for %j",
    (answer) => {
      expect(readLatest(answer)).toBeNull();
    },
  );

  it.each([
    { ...file, name: "../app.zip" },
    { ...file, sha256: "short" },
  ])("refuses the file %j", (bad) => {
    expect(fileFor({ version: "1.2.0", files: { "mac-arm64": bad } }, "mac-arm64")).toBeNull();
  });

  it("is an update only when its version is higher", () => {
    expect(isNewer("1.10.0", "1.9.3")).toBe(true);
    expect(isNewer("1.9.3", "1.9.3")).toBe(false);
    expect(isNewer("1.9.3", "2.0.0")).toBe(false);
  });
});

it("the one-line install asks the source the app asks", () => {
  const script = NodeFS.readFileSync(
    new URL("../../web/public/install-mac.sh", import.meta.url),
    "utf8",
  );
  expect(script).toContain(`:-${DESKTOP_RELEASES}}`);
});
