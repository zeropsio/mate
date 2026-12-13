import { expect, it } from "vite-plus/test";
import { continueLine } from "./oneDraft.ts";

// witness: apps/server/src/zerops/oneDraft.ts | open no new Draft → open a new Draft
it("ZO-ONEDRAFT-LINE: One draft's line names the branch to go on with and says to open no new Draft; breaks: the agent reads it as leave to open another Draft", () => {
  expect(continueLine(["feat-x"])).toContain("branch feat-x");
  expect(continueLine(["feat-x"])).toContain("open no new Draft");
});
