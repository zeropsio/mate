import type { HqUnbuildable } from "@t3tools/shared/hqProblems";
import { expect, it } from "vite-plus/test";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  HqGitProbeRefusalReason,
  HqRemoteRefusal,
  REMOTE_REFUSED_UNWORDED,
  remoteRefusalWords,
} from "@t3tools/shared/hqGitTargets";
import { hqRefusalWords } from "./hq/refusals.ts";

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | client_outdated: "This page → client_old: "This page
it("ZV372: A write HQ refuses as a page's of an older version (client_outdated) says to reload the page, and an invalid write HQ gives no reason for says HQ could not read it; breaks: a person on an old page presses Try again forever, or any invalid write is told to reload", () => {
  expect(hqRefusalWords({ code: "invalid", reason: "client_outdated" })).toBe(
    "This page is from an older version of Mate. Reload it, then try again.",
  );
  expect(hqRefusalWords({ code: "invalid", reason: undefined })).toBe(
    "This request couldn't be read, so nothing was done.",
  );
});

// witness: packages/shared/src/hqGitTargets.ts | export const HqRemoteRefusalReason = openLiterals([ → export const HqRemoteRefusalReason = Schema.Literals([
it("ZV-OPENREMOTEREASON: A remote or probe refusal whose reason HQ added after this build decodes with the reason kept as unknown and the rest of the refusal intact, and is said in the general refusal words, as a known reason keeps its own; breaks: a new HQ refusal reason drops the refusal's repository and environments, or reads as a bare code", () => {
  const decoded = Schema.decodeUnknownOption(HqRemoteRefusal)({
    code: "remote_refused",
    reason: "invented_reason",
    repository: "api",
    environments: ["stage"],
  });
  expect(decoded).toEqual(
    Option.some({
      code: "remote_refused",
      reason: { unknown: "invented_reason" },
      repository: "api",
      environments: ["stage"],
    }),
  );
  const remote = Option.getOrThrow(decoded);
  expect(remoteRefusalWords(remote)).toBe(REMOTE_REFUSED_UNWORDED);
  expect(hqRefusalWords({ code: "remote_refused", reason: "invented_reason", remote })).toBe(
    REMOTE_REFUSED_UNWORDED,
  );
  expect(hqRefusalWords({ code: "remote_refused", reason: "invented_reason" })).toBe(
    REMOTE_REFUSED_UNWORDED,
  );
  expect(hqRefusalWords({ code: "remote_refused", reason: "bad_branch" })).toBe(
    "This branch name is not valid. Enter a valid Git branch name.",
  );
  expect(Schema.decodeUnknownSync(HqGitProbeRefusalReason)("invented_reason")).toEqual({
    unknown: "invented_reason",
  });
  expect(Schema.decodeUnknownSync(HqGitProbeRefusalReason)("sso")).toBe("sso");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts |   not_behind: "This Stage → not_behind_unsaid: "This Stage
it("ZV-STAGEREFUSALS: A Stage's Update, source or rule HQ refuses is said in words, an Update with nothing new as already up to date; breaks: Update Demo answers a bare not_behind", () => {
  expect(
    ["not_behind", "change_half_merged", "after_merge", "not_stage"].map((reason) =>
      hqRefusalWords({
        code: reason === "not_behind" || reason === "change_half_merged" ? "conflict" : "invalid",
        reason,
      }),
    ),
  ).toEqual([
    "This Stage already runs its source's newest commit. There is nothing to update.",
    "A change is merged in only some of its repositories. Update this Stage once it is merged in all of them.",
    "This rule can't be used for a Stage. Reload the page and pick again.",
    "Only a Stage builds from a source by its own rule. Reload the page.",
  ]);
  expect(hqRefusalWords({ code: "invalid", reason: "bad_branch" })).toBe(
    "Git does not accept this branch name. Enter another one.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts |   if (reason === "change_half_merged" && refusal.change !== undefined) →   if (reason === "change_half_merged_unsaid" && refusal.change !== undefined)
it("ZV-HALFMERGEDNAMED: An Update a half merged change holds names the change, what its open part adds and the step that lets it go; breaks: the person reads that some change waits and has to look for it", () => {
  const held = { code: "conflict", reason: "change_half_merged", change: 41 };
  expect(hqRefusalWords({ ...held, needs: ["MAIL_FROM", "MAIL_KEY"] })).toBe(
    "Change #41 is merged in its code, its setup part isn't: it adds MAIL_FROM and MAIL_KEY. Merge it, then update.",
  );
  for (const needs of [undefined, []])
    expect(hqRefusalWords({ ...held, needs })).toBe(
      "Change #41 is only partly merged. Merge the rest, then update.",
    );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | reason === "in_use:open_change" && → reason === "in_use:open_change_unsaid" &&
it("ZV-JOINEDNAMED: A repository HQ keeps because a change is open in it and in another names the change and the repository that stays; breaks: the person reads that a change joins it with some other repository and has to look for both", () => {
  const kept = { code: "conflict", reason: "in_use:open_change", change: 41 };
  expect(hqRefusalWords({ ...kept, repo: "mailer", stays: "storefront" })).toBe(
    "mailer can't be deleted yet: change #41 is open in it and in storefront, which stays. Merge or close the change first.",
  );
  // An HQ that names neither.
  expect(hqRefusalWords(kept)).not.toContain("undefined");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | .replace(/^.*@/u, "") → .trim()
it("ZV-NOTBUILDABLENAMED: A service nobody can build is refused by its name and what the setup files say wrong, never with the sign-in its address carries; breaks: the person reads that some service is wrong, or a token", () => {
  const refused = (...services: ReadonlyArray<HqUnbuildable>) =>
    hqRefusalWords({ code: "conflict", reason: "service_not_buildable", services });
  expect(
    refused({ hostname: "mailer", why: "foreign_build", address: "https://u:t@git.test/mailer" }),
  ).toBe(
    "Mate can't build mailer from git.test/mailer. The setup files need one of this project's repositories there.",
  );
  expect(
    refused(
      { hostname: "mailer", why: "no_setup" },
      { hostname: "cron", why: "no_code" },
      { hostname: "feed", why: "a_later_reason" },
    ),
  ).toBe(
    "The setup files don't say which build setup mailer uses. The setup files don't say where the code of cron is. Mate can't build feed from what the setup files say.",
  );
});

// witness: packages/shared/src/hqGitTargets.ts |   ref_missing: → ref_missing_unsaid:
it("ZV-FOLLOWREFUSALS: A follow HQ refuses because the repository in Mate holds unrelated code, the asked branch is missing or the address cannot be read is said in words naming what to do next; breaks: Keep the code in Mate answers a bare reason or the general refusal and the person cannot tell the Mate to ask again", () => {
  expect(
    ["unrelated_history", "ref_missing", "origin_unreadable", "superseded"].map((reason) =>
      hqRefusalWords({ code: "remote_refused", reason }),
    ),
  ).toEqual([
    "This repository in Mate already holds code that shares no history with the one asked for, so Mate left it as it is. Ask your Mate to bring the asked code in as a Draft.",
    "The repository has no branch or tag by the name asked for. Ask your Mate to ask again with the right name.",
    "Mate couldn't read this repository. If it is private, your organization's GitHub app can't reach it yet: choose Keep the code on GitHub to give it access. Otherwise try again in a moment.",
    "Someone changed where this repository comes from since, so Mate kept their change.",
  ]);
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | "Mate no longer uses this token." → "This token is already gone or was replaced."
it("ZV-TOKENUNLISTED: A token HQ finds in no place of Mate's is said to be out of Mate's use, never deleted or replaced; breaks: the token of a Production detached from Mate still deploys while its person reads that it is gone", () => {
  expect(hqRefusalWords({ code: "token_not_found", reason: undefined })).toBe(
    "Mate no longer uses this token.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | only in a text or announcement channel → only in a text or forum channel
it("ZV-CHANNELKIND: A refused Discord channel names the kinds HQ opens threads in, text and announcement; breaks: a person picks a forum channel as told and is refused again", () => {
  expect(hqRefusalWords({ code: "invalid", reason: "channel_kind" })).toBe(
    "Mate opens threads only in a text or announcement channel. Choose one of those.",
  );
});
