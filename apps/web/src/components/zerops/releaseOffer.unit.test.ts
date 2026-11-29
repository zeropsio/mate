import { expect, it } from "vite-plus/test";
import { releaseOffered } from "~/zerops/waiting.logic";

// witness: apps/web/src/zerops/waiting.logic.ts | input.mayRelease === true && → input.mayRelease !== undefined &&
it("MN245: A Git branch recheck offers Review release only to a reader HQ allows to release", () => {
  for (const allowed of [true, false]) {
    const branch = { allowed, recheck: true, putLive: undefined };
    expect(releaseOffered({ ...branch, mayRelease: false })).toBe(false);
    expect(releaseOffered({ ...branch, mayRelease: undefined })).toBe(false);
    expect(releaseOffered({ ...branch, mayRelease: true })).toBe(true);
  }
});
