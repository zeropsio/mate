import { expect, it } from "vite-plus/test";
import {
  lastPublishedTag,
  manifestOf,
  pushOrWaitForRelease,
  sameManifest,
} from "./release-mate.ts";

// witness: scripts/release-mate.ts | const asset = release.assets?.find((entry) => entry.of === undefined); → const asset = release.assets?.at(-1);
it("GA-RELEASE-JSON: a release is verified by its release.json's version and unpacked asset, never a packed one; breaks: the cutter checks the zstd copy's sha256 against SHA256SUMS and waits 45 minutes for a release that is published", () => {
  const raw = JSON.stringify({
    schema: 1,
    component: "mate",
    version: "0.16.700",
    assets: [
      { name: "mate-0.16.700-linux-amd64.tgz", size: 10, sha256: "a".repeat(64) },
      {
        name: "mate-0.16.700-linux-amd64.tgz.zst",
        size: 8,
        sha256: "b".repeat(64),
        of: "mate-0.16.700-linux-amd64.tgz",
        encoding: "zstd",
      },
    ],
  });
  expect(manifestOf(raw)).toEqual({
    version: "0.16.700",
    asset: "mate-0.16.700-linux-amd64.tgz",
    sha256: "a".repeat(64),
  });
  expect(manifestOf("{}")).toEqual({ version: undefined, asset: undefined, sha256: undefined });
});

// witness: scripts/release-mate.ts | .filter(([name]) => name in (from.exports ?? {})) → .filter(() => true)
it("GA-MANIFEST: a manifest that only gains an export or a version releases no server, a moved export does; breaks: every export the web adds restarts every Mate", () => {
  const manifest = (version: string, exports: Readonly<Record<string, string>>) =>
    JSON.stringify({ name: "shared", version, exports });
  const released = manifest("1.0.0", { "./a": "./src/a.ts" });
  expect(sameManifest(released, manifest("1.0.1", { "./b": "./b.ts", "./a": "./src/a.ts" }))).toBe(
    true,
  );
  expect(sameManifest(released, manifest("1.0.0", { "./a": "./src/c.ts" }))).toBe(false);
});

// witness: scripts/release-mate.ts | .filter((release) => !release.draft && !release.prerelease) → .filter(() => true)
it("GA-ONE-PAGE: the last release is the highest published version of one page, newest first", () => {
  const page = [
    { tag_name: "v0.16.560", draft: true, prerelease: false },
    { tag_name: "v0.17.0-rc.1", draft: false, prerelease: true },
    { tag_name: "web-v0.1.1020", draft: false, prerelease: false },
    { tag_name: "desktop-v1.0.0", draft: false, prerelease: true },
    { tag_name: "v0.16.558", draft: false, prerelease: false },
    { tag_name: "v0.16.559", draft: false, prerelease: false },
    { tag_name: "v0.16.99", draft: false, prerelease: false },
  ];
  expect(lastPublishedTag(page)).toBe("v0.16.559");
  expect(lastPublishedTag([])).toBeUndefined();
});

// witness: scripts/release-mate.ts | await waitForPublication(release); → void waitForPublication(release);
it("GA12: a release that finds another clone's tag waits for that tag's publication", async () => {
  const winner = {
    tag: "v0.16.367",
    commit: "e5bbf1a5e6506867f6573e962f0269c9eafb42e1",
    newest: true,
  };
  // The tag can appear before our push or after origin rejects it.
  for (const reads of [[winner], [undefined, winner]]) {
    const remote = reads.values();
    const published = Promise.withResolvers<void>();
    const release = pushOrWaitForRelease(
      () => remote.next().value,
      () => {
        throw new Error("origin already holds this tag name");
      },
      () => published.promise,
    );
    const beforePublication = await Promise.race([release, Promise.resolve("publishing")]);
    published.resolve();
    expect(beforePublication).toBe("publishing");
    expect(await release).toEqual(winner);
  }
});
