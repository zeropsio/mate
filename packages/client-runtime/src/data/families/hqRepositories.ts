/**
 * Every application's repositories in brief as HQ's `repositories` scope says them (mate-hq
 * spec/live.md): one question for a screen that lists them all, read only while it is drawn. One
 * application's own surfaces read its `app-detail`.
 *
 * @module data/families/hqRepositories
 */
import { HqAppRepositories } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqRepositories: HqAppRepositories;
  }
}

const KEY = "repos:";
const decode = Schema.decodeUnknownOption(HqAppRepositories);

export const hqRepositoriesFamily: FamilySpec<"hqRepositories"> = {
  family: "hqRepositories",
  authority: "hq",
  scope: { source: "hq", suffix: "hq-repositories", leaving: "removed", demand: "detail" },
  hq: {
    scope: "repositories",
    wireScope: () => ({ kind: "repositories" }),
    idOf: (key) => (key.startsWith(KEY) ? key.slice(KEY.length) : null),
    keyOf: (id) => `${KEY}${id}`,
    decode: (raw) => Option.getOrNull(decode(raw)),
  },
};

/** The organization is the scope's one owner. */
export const hqRepositoriesScope = (orgId: string): ScopeKey =>
  scopeOf(hqRepositoriesFamily, orgId, orgId);

export const repositoriesDemand = (orgId: string) =>
  ({ family: "hqRepositories", ownerId: orgId }) as const;
