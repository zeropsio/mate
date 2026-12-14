import { expect, it } from "vite-plus/test";
import { continueLine, oneDraftWhere } from "./oneDraft.ts";

// witness: apps/server/src/zerops/oneDraft.ts | open no new Draft → open a new Draft
it("RH-ONEDRAFTLINE: One draft's line names the branch to go on with and says to open no new Draft; breaks: the agent reads it as leave to open another Draft", () => {
  expect(continueLine(["feat-x"])).toContain("branch feat-x");
  expect(continueLine(["feat-x"])).toContain("open no new Draft");
});

// witness: apps/server/src/zerops/oneDraft.ts | never say what to try → say what to try
it("RH-ONEDRAFTREPLY: Under One draft every run's where read tells the agent its reply leaves Try to the head, also on a first ask with no Draft to continue; breaks: a One draft reply names what to try or points to a card beside the head's Try", () => {
  expect(oneDraftWhere(null, undefined)).toContain("never say what to try");
  expect(oneDraftWhere("zcp", ["feat-x"]).split("\n")).toHaveLength(3);
});
