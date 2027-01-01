/**
 * The tier a new environment or a new Mate starts from, as the application's detail on HQ's stream
 * last said it (`useHqAppDetail`, held while the creation asks), **as the person** (guide 4.3,
 * SPEC §3.2c).
 *
 * The recipe is not a Zerops object and never was: it is `import.yaml` in the application's recipe
 * repository, proposed by a Mate and landed on its `main` — by Core where it only adds files, by a
 * developer of the application where it edits one. HQ reads every tier off that `main` as the
 * person, for whoever may read the application's changes, and carries them on its stream beside
 * the application's releases; a recipe landing moves the application's revision, and its fresh
 * tiers come down the same stream. Nothing here reads HQ on its own (owner, 2026-10-01: no fetch
 * in a hook). While the stream is down, what it said last is said and never handed over (0.13.2's
 * rule: a remembered answer is not acted on); it reconnects by itself, and its fresh snapshot
 * hands the tier over again.
 *
 * What comes back is the tier as `main` holds it, and the names of its services: the creation's
 * form previews those services and sends HQ the chosen tier and recipe revision. HQ decides what
 * to create in Zerops.
 *
 * Five honest answers, and the New Mate dialog says a different thing for each (`newMateDoor`):
 * `loading` while HQ's stream has not said the application's tiers yet or HQ is still reading a
 * `main` that just moved, `present`, `absent` where HQ says `main` has no such tier (no file, or
 * one declaring no service), `too_large` where its file is past what HQ reads, and `unreadable`
 * where HQ's read failed, HQ holds a tier this build finds no service in, or its snapshot says
 * nothing of the tier. The last two are not "no recipe": a Mate is never made empty for them.
 */

import type { HqAppDetailRead } from "@t3tools/client-runtime/data";
import { readTierFacts } from "@t3tools/shared/hqRecipe";
import type { EnvironmentRecipeChoice, RecipeTier } from "@t3tools/client-runtime/zerops";
import type { NewMateRecipeRead } from "@t3tools/client-runtime/zerops/newMateDoor";
import { useCallback, useState } from "react";

import { useHqAppDetail } from "./useHqAppDetail";
import { useAccountDataOptional } from "./ZeropsAccountData";

type GroupRecipeTier = Extract<EnvironmentRecipeChoice, { kind: "tier" }>;

export interface GroupRecipe {
  readonly state: NewMateRecipeRead;
  /** The tier, while the recipe is `present`. */
  readonly tier: GroupRecipeTier | undefined;
  readonly services: ReadonlyArray<string>;
  /** No answer from HQ's stream yet, or its stream is down — what the creation's form waits on. */
  readonly loading: boolean;
  /** The answer held is being read again — *Try again* — and stands meanwhile. */
  readonly rereading: boolean;
  /** Asks HQ's stream for a fresh snapshot, keeping the answer held until it lands: *Try again*. */
  readonly reread: () => void;
}

type Answer = Pick<GroupRecipe, "state" | "tier" | "services">;

const LOADING: Answer = { state: "loading", tier: undefined, services: [] };
const ABSENT: Answer = { state: "absent", tier: undefined, services: [] };
const UNREADABLE: Answer = { state: "unreadable", tier: undefined, services: [] };
const TOO_LARGE: Answer = { state: "too_large", tier: undefined, services: [] };

/** Where an application's detail leaves the recipe's `tier`, without a second copy of HQ's fact. */
export function groupRecipeAnswer(
  read: Pick<
    HqAppDetailRead,
    "failure" | "read" | "recipes" | "recipesLive" | "recipesUnread" | "live" | "reconnecting"
  >,
  tier: RecipeTier,
): Answer {
  if (read.failure !== null) return UNREADABLE;
  if (!read.live || read.reconnecting || !read.recipesLive) return LOADING;
  const said = read.recipes[tier];
  if (said === undefined) {
    const unread = read.recipesUnread?.[tier];
    if (unread === "too_large") return TOO_LARGE;
    if (unread === "unreadable") return UNREADABLE;
    // A tier HQ has not said is loading while its read is under way, and unreadable once read.
    return unread === "pending" || read.read !== "read" ? LOADING : UNREADABLE;
  }
  if (said.state === "absent") return ABSENT;
  if (said.tierFacts === undefined) return LOADING;
  const tierFacts = readTierFacts(said.tierFacts);
  return tierFacts === undefined || tierFacts.services.length === 0
    ? UNREADABLE
    : {
        state: "present",
        tier: { kind: "tier", tier, revision: said.mainHead, yaml: said.importYaml, tierFacts },
        services: tierFacts.services.map((service) => service.hostname),
      };
}

/**
 * Where a held application detail leaves the recipe's `tier`: the same answers the hook gives,
 * for a surface that reads the details others hold and holds none (`useNewMateGates`). Only a live
 * read answers: one paused or catching up may predate a merge elsewhere, so it is `loading` — a
 * gate built on it stands aside, and the dialog reads fresh.
 */
export function heldRecipeState(read: HqAppDetailRead, tier: RecipeTier): GroupRecipe["state"] {
  return groupRecipeAnswer(read, tier).state;
}

export function useZeropsGroupRecipe(input: {
  /** The application whose recipe it is — its group. */
  readonly appId: string | undefined;
  readonly tier: RecipeTier;
  readonly enabled: boolean;
}): GroupRecipe {
  const { appId, enabled, tier } = input;
  const appRead = useHqAppDetail(enabled ? (appId ?? null) : null);
  const [retrying, setRetrying] = useState<HqAppDetailRead | undefined>(undefined);
  const retry = useAccountDataOptional()?.retry;

  const reread = useCallback(() => {
    if (retry === undefined) return;
    setRetrying(appRead);
    retry();
  }, [appRead, retry]);

  const answer = !enabled || appId === undefined ? LOADING : groupRecipeAnswer(appRead, tier);
  return {
    ...answer,
    loading: answer.state === "loading",
    rereading: retrying !== undefined && retrying === appRead,
    reread,
  };
}
