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
import {
  decodeHqGitTarget,
  isHqGitTargetKey,
  type HqGitTargetRecord,
} from "../adapters/hqGitTargets.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

const KEYS: ReadonlySet<string> = new Set(Object.keys(HqAppDetailFields));

/** A record as it reads, told by the key HQ holds it under. */
export type HqAppDetailValue =
  | { readonly kind: "problems"; readonly value: typeof HqAppDetailFields.problems.Type }
  | { readonly kind: "releases"; readonly value: typeof HqAppDetailFields.releases.Type }
  | { readonly kind: "repos"; readonly value: typeof HqAppDetailFields.repos.Type }
  | { readonly kind: "changes"; readonly value: typeof HqAppDetailFields.changes.Type }
  | {
      readonly kind: "releaseChanges";
      readonly value: typeof HqAppDetailFields.releaseChanges.Type;
    }
  | {
      readonly kind: "releaseOutside";
      readonly value: typeof HqAppDetailFields.releaseOutside.Type;
    }
  | { readonly kind: "recipe"; readonly value: (typeof HqAppDetailFields)["recipe:stage"]["Type"] }
  | HqGitTargetRecord;

const readProblems = Schema.decodeUnknownOption(HqAppDetailFields.problems);
const readReleases = Schema.decodeUnknownOption(HqAppDetailFields.releases);
const readRepos = Schema.decodeUnknownOption(HqAppDetailFields.repos);
const readChange = Schema.decodeUnknownOption(HqChange);
/**
 * The changes each read on its own: a record this build cannot read (one HQ kept in an older
 * shape) is left out, never taking the application's other changes, and their cards, down with it.
 */
const readChanges = (raw: unknown): Option.Option<typeof HqAppDetailFields.changes.Type> =>
  Array.isArray(raw)
    ? Option.some(raw.flatMap((sent) => Option.toArray(readChange(sent))))
    : Option.none();
const readReleaseChanges = Schema.decodeUnknownOption(HqAppDetailFields.releaseChanges);
const readReleaseOutside = Schema.decodeUnknownOption(HqAppDetailFields.releaseOutside);
const readTier = Schema.decodeUnknownOption(HqAppDetailFields["recipe:stage"]);

function decodeDetail(raw: unknown, key: string): HqAppDetailValue | null {
  if (isHqGitTargetKey(key)) return decodeHqGitTarget(raw, key);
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
  if (key === "changes")
    return Option.match(readChanges(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "changes", value }),
    });
  if (key === "releaseChanges")
    return Option.match(readReleaseChanges(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "releaseChanges", value }),
    });
  if (key === "releaseOutside")
    return Option.match(readReleaseOutside(raw), {
      onNone: () => null,
      onSome: (value) => ({ kind: "releaseOutside", value }),
    });
  if (!key.startsWith("recipe:") || !KEYS.has(key)) return null;
  return Option.match(readTier(raw), {
    onNone: () => null,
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
  // An older/partial repository record does not prove that a known connection disappeared.
  keepUnsaid: (held, row) =>
    held?.kind === "repos" && row.kind === "repos"
      ? {
          kind: "repos",
          value: row.value.map((repo) => {
            const prior = held.value.find((value) => value.name === repo.name);
            return repo.remote === undefined && prior?.remote !== undefined
              ? { ...repo, remote: prior.remote }
              : repo;
          }),
        }
      : row,
  hq: {
    scope: "app-detail",
    idOf: (key, owner) =>
      owner.ownerId === null || (!KEYS.has(key) && !isHqGitTargetKey(key))
        ? null
        : `${owner.ownerId}/${key}`,
    keyOf: (id, owner) => id.slice((owner.ownerId ?? "").length + 1),
    decode: decodeDetail,
    wireScope: (appId) => ({ kind: "app-detail", appId }),
  },
};

/** One application's detail scope under the organization's HQ link. */
export const hqAppDetailScope = (orgId: string, appId: string): ScopeKey =>
  scopeOf(hqAppDetailFamily, orgId, appId);
