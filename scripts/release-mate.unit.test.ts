import { expect, it } from "vite-plus/test";
import { pushOrWaitForRelease } from "./release-mate.ts";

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
