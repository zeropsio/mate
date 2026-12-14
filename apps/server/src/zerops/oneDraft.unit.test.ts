import { expect, it } from "vite-plus/test";
import { continueLine, oneDraftWhere } from "./oneDraft.ts";

// witness: apps/server/src/zerops/oneDraft.ts |   branches.length === 1 →   branches.length >= 1
it("RH-ONEDRAFTLINE: One draft's line continues only the conversation's one open Draft and leaves an ask aimed elsewhere or meant separately its own Draft; with several open it has the agent ask which by title; breaks: the agent mixes a separate ask into the open Draft, or picks the first of several branches unasked", () => {
  expect(continueLine(["feat-x"])).toContain("on branch feat-x");
  expect(continueLine(["feat-x"])).toContain('says "separately"');
  expect(continueLine(["feat-x"])).not.toContain("open no new Draft");
  expect(continueLine(["feat-x", "feat-y"])).toContain("ask the person which");
  expect(continueLine(["feat-x", "feat-y"])).not.toContain("acquire branch=");
});

// witness: apps/server/src/zerops/oneDraft.ts | never say what to try → say what to try
it("RH-ONEDRAFTREPLY: Under One draft every run's where read tells the agent its reply leaves Try to the head, also on a first ask with no Draft to continue; breaks: a One draft reply names what to try or points to a card beside the head's Try", () => {
  expect(oneDraftWhere(null, undefined)).toContain("never say what to try");
  expect(oneDraftWhere("zcp", ["feat-x"]).split("\n")).toHaveLength(3);
});
