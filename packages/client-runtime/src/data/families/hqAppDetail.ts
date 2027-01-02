/**
 * One application's detail as HQ keeps it (`app-detail` scope): its releases, its repositories with
 * their `main`, each tier of its recipe, and its changes — each an independent record, observed only
 * while a screen demands the application. A record's id is the application's id and its record key,
 * so one application's records stand beside another's.
 *
 * @module data/families/hqAppDetail
 */
import { HqChange } from "@t3tools/shared/hqChanges";
import { HqAppDetailFields } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { keepUnreadParts, readEach } from "./navigationRecord.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

const KEYS: ReadonlySet<string> = new Set(Object.keys(HqAppDetailFields));

/** A record as it reads, told by the key HQ holds it under. */
export type HqAppDetailValue =
  | {
      readonly kind: "releasePrepared";
      readonly value: typeof HqAppDetailFields.releasePrepared.Type;
    }
  | { readonly kind: "problems"; readonly value: typeof HqAppDetailFields.problems.Type }
  | { readonly kind: "releases"; readonly value: typeof HqAppDetailFields.releases.Type }
  | { readonly kind: "repos"; readonly value: typeof HqAppDetailFields.repos.Type }
  | { readonly kind: "follows"; readonly value: typeof HqAppDetailFields.follows.Type }
  | { readonly kind: "connects"; readonly value: typeof HqAppDetailFields.connects.Type }
  | { readonly kind: "githubSends"; readonly value: typeof HqAppDetailFields.githubSends.Type }
  | {
      readonly kind: "changes";
      readonly value: typeof HqAppDetailFields.changes.Type;
      /**
       * The changes HQ sent that this build could not read whole (`readEach`): left out of `value`,
       * or read without a section.
       */
      readonly unread: number;
      /** Those changes' numbers; absent when none. */
      readonly unreadNames?: ReadonlyArray<string>;
      /** Each section left out of a change read without it, as `<number>.<member>`; absent when none. */
      readonly unreadParts?: ReadonlyArray<string>;
    }
  | {
      readonly kind: "releaseChanges";
      readonly value: typeof HqAppDetailFields.releaseChanges.Type;
    }
  | {
      readonly kind: "releaseSummary";
      readonly value: typeof HqAppDetailFields.releaseSummary.Type;
    }
  | {
      readonly kind: "releaseOutside";
      readonly value: typeof HqAppDetailFields.releaseOutside.Type;
    }
  | { readonly kind: "recipe"; readonly value: (typeof HqAppDetailFields)["recipe:stage"]["Type"] };

const readProblems = Schema.decodeUnknownOption(HqAppDetailFields.problems);
const readReleases = Schema.decodeUnknownOption(HqAppDetailFields.releases);
const readRepos = Schema.decodeUnknownOption(HqAppDetailFields.repos);
const readFollows = Schema.decodeUnknownOption(HqAppDetailFields.follows);
const readConnects = Schema.decodeUnknownOption(HqAppDetailFields.connects);
const readGithubSends = Schema.decodeUnknownOption(HqAppDetailFields.githubSends);
const changeName = (change: { readonly number: number }) => String(change.number);
const readChanges = (raw: unknown) =>
  Option.fromUndefinedOr(
    readEach(HqChange.fields, {
      list: "changes",
      nameOf: changeName,
    })(raw),
  );
const readReleaseChanges = Schema.decodeUnknownOption(HqAppDetailFields.releaseChanges);
const readReleaseOutside = Schema.decodeUnknownOption(HqAppDetailFields.releaseOutside);
const readReleasePrepared = Schema.decodeUnknownOption(HqAppDetailFields.releasePrepared);
const readReleaseSummary = Schema.decodeUnknownOption(HqAppDetailFields.releaseSummary);
const readTier = Schema.decodeUnknownOption(HqAppDetailFields["recipe:stage"]);

function decodeDetail(raw: unknown, key: string): HqAppDetailValue | null {
  if (key === "problems")
    return Option.match(readProblems(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "problems", value }),
    });
  if (key === "releases")
    return Option.match(readReleases(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "releases", value }),
    });
  if (key === "repos")
    return Option.match(readRepos(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "repos", value }),
    });
  if (key === "follows")
    return Option.match(readFollows(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "follows", value }),
    });
  if (key === "connects")
    return Option.match(readConnects(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "connects", value }),
    });
  if (key === "githubSends")
    return Option.match(readGithubSends(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "githubSends", value }),
    });
  if (key === "changes")
    return Option.match(readChanges(raw), {
      onNone: () => null,
      onSome: ({ records, unread, unreadNames, unreadParts }) => ({
        kind: "changes",
        value: records,
        unread,
        ...(unreadNames.length === 0 ? {} : { unreadNames }),
        ...(unreadParts.length === 0 ? {} : { unreadParts }),
      }),
    });
  if (key === "releaseChanges")
    return Option.match(readReleaseChanges(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "releaseChanges", value }),
    });
  if (key === "releasePrepared")
    return Option.match(readReleasePrepared(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "releasePrepared", value }),
    });
  if (key === "releaseSummary")
    return Option.match(readReleaseSummary(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "releaseSummary", value }),
    });
  if (key === "releaseOutside")
    return Option.match(readReleaseOutside(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "releaseOutside", value }),
    });
  if (!key.startsWith("recipe:") || !KEYS.has(key)) return null;
  return Option.match(readTier(raw), {
    onNone: () => ({ kind: "recipe", value: { state: "unreadable" } }),
    onSome: (value) => ({ kind: "recipe", value }),
  });
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqAppDetail: HqAppDetailValue;
  }
}

export const hqAppDetailFamily: FamilySpec<"hqAppDetail"> = {
  family: "hqAppDetail",
  authority: "hq",
  // Kept through a release: a card scrolled back reads its last detail, not "none" (small records).
  scope: {
    source: "hq",
    suffix: "hq-app-detail",
    leaving: "removed",
    demand: "detail",
    released: "kept",
  },
  // An older/partial repository record does not prove that a known connection disappeared; a
  // change's section this build could not read keeps the one read before it.
  keepUnsaid: (held, row) => {
    if (held?.kind === "changes" && row.kind === "changes")
      return {
        ...row,
        value: keepUnreadParts(held.value, row.value, row.unreadParts, changeName),
      };
    return held?.kind === "repos" && row.kind === "repos"
      ? {
          kind: "repos",
          value: row.value.map((repo) => {
            const prior = held.value.find((value) => value.name === repo.name);
            return repo.remote === undefined && prior?.remote !== undefined
              ? { ...repo, remote: prior.remote }
              : repo;
          }),
        }
      : row;
  },
  hq: {
    scope: "app-detail",
    idOf: (key, owner) =>
      owner.ownerId === null || !KEYS.has(key) ? null : `${owner.ownerId}/${key}`,
    keyOf: (id, owner) => id.slice((owner.ownerId ?? "").length + 1),
    decode: decodeDetail,
    unread: (value) => (value?.kind === "changes" ? (value.unreadParts ?? []) : []),
    wireScope: (appId) => ({ kind: "app-detail", appId }),
  },
};

/** One application's detail scope under the organization's HQ link. */
export const hqAppDetailScope = (orgId: string, appId: string): ScopeKey =>
  scopeOf(hqAppDetailFamily, orgId, appId);
