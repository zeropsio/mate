import { clockWords, dayWords } from "@t3tools/shared/dateWords";
import type { HqConnection, RepoListEntry } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { agoWords } from "@t3tools/shared/timeWords";

export const FIX_WORDS = {
  connect: "Connect to GitHub…",
  "how-to-fix": "How to fix",
  reconnect: "Reconnect GitHub",
  "replace-token": "Replace token…",
  "setup-github": "Set up GitHub…",
  disconnect: "Disconnect…",
  check: "Check again",
  install: "Install",
  "accept-installation": "Accept installation",
  "resume-installation": "Resume installation",
  unarchive: "Unarchive on GitHub",
  "github-settings": "GitHub settings",
} as const;
export type ConnectionAct = keyof typeof FIX_WORDS;

function sentence(answer: HqConnection, repo: string, app: string, now: number) {
  const { word, since, seen, line } = answer.stands;
  if (answer.turn !== null && !["structure-writers", "mate", "nobody"].includes(answer.turn))
    return line;
  const on = answer.account ? ` on ${answer.account}` : "";
  const day = since && dayWords(since, "day");
  const stopped = day ? `Stopped ${day} · ` : "Stopped · ";
  const paused = day ? `Paused since ${day} · ` : "Paused · ";
  const time = since && clockWords(since, "time", "locale");
  switch (word) {
    case "mate_only":
      return "Mate keeps the code here.";
    case "brought_in":
      return `Mate brought the code in from ${repo} once and keeps it here.`;
    case "connecting":
      return `Mate is connecting to ${repo}…`;
    case "app_forgotten":
      return `${stopped}The organization removed ${app}.`;
    case "not_installed":
      return `${stopped}Mate cannot find ${app}${on}.`;
    case "not_accepted":
      return `${stopped}An Owner or Admin must accept ${app}${on} in Mate.`;
    case "out_of_reach":
      return `${stopped}${app === "the GitHub app" ? "The GitHub app" : app} cannot see ${repo}. It may have moved, lost access or been deleted.`;
    case "archived":
      return `GitHub archived ${repo}. Unarchive it there before Mate can push or merge.`;
    case "suspended":
      return `${paused}GitHub suspended ${app}${on}.`;
    case "unsealed":
      return `${paused}Mate cannot tell who set up ${app}. Remove it and add it again in Settings.`;
    case "replaced":
      return `${paused}GitHub returned a different repository. Restore the original or disconnect it before choosing another.`;
    case "both_moved":
      return `${paused}GitHub and Mate each have commits the other lacks. Ask a Mate to combine them in one change.`;
    case "held_for_release":
      return "Production deploys from this branch. A release updates it.";
    case "main_refused":
      return `${paused}GitHub refused Mate’s push of main. Check the branch rules there.`;
    case "refused":
      return `${paused}GitHub refused ${app}’s request. Check its access to ${repo}.`;
    case "content_refused":
      return `${paused}Mate could not take in the files. Whoever pushed them should check their size and contents.`;
    case "silent":
      return time
        ? `Mate has been unable to reach GitHub since ${time}.`
        : "Mate cannot reach GitHub.";
    case "own_trouble":
      return time ? `Mate has been behind GitHub since ${time}.` : "Mate is behind GitHub.";
    case "copying":
      return `Mate is bringing ${repo} into step for the first time…`;
    case "catching_up":
      return "Mate is catching up with GitHub…";
    case "in_step": {
      const age = seen && agoWords(seen, now, { style: "sentence" });
      return `Mate and GitHub are in sync.${age ? ` Last checked ${age}.` : ""}`;
    }
    case "token_refused":
      return `${stopped}Mate can no longer use the saved token.`;
    case "token_expired":
      return `${stopped}The token for ${repo} expired.`;
    case "token":
      return `Only a release or Git stage pushes to ${repo} with this token.`;
    case "unknown":
      return `Mate cannot tell whether GitHub still allows access to ${repo}.`;
    default:
      return line;
  }
}

/** The words of an app connection HQ still holds and pushes nothing through. */
const APP_STOPS: ReadonlySet<string> = new Set(["suspended", "replaced", "unsealed"]);

/** Why nothing can be pushed to a repository's remote, through whichever access it goes. */
export function remoteStop({
  name,
  remote,
  connection,
}: Pick<RepoListEntry, "name" | "remote" | "connection">):
  | { readonly via: "token" }
  | { readonly via: "app"; readonly line: string | undefined }
  | undefined {
  if (remote == null) return undefined;
  const word = connection?.stands.word ?? "";
  if (remote.via !== "app") return remote.invalidSince === null ? undefined : { via: "token" };
  if (remote.invalidSince === null && !APP_STOPS.has(word)) return undefined;
  return {
    via: "app",
    line: connection == null ? undefined : sentence(connection, name, "the GitHub app", 0),
  };
}

/** What a stopped app connection says where no answer of HQ names why. */
export const CONNECTION_STOPPED = "The GitHub connection has stopped.";

function numericId(id: string | null) {
  const value = Number(id);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

export function connectionOffers(
  repo: Pick<RepoListEntry, "connection"> & { readonly name?: string },
) {
  const answer = repo.connection;
  if (answer === undefined) return undefined;
  const offers = repo.name === RECIPE_REPO ? [] : (answer?.may ?? []);
  const acts: ConnectionAct[] = [];
  const installationId = answer?.installationId ?? undefined;
  const githubAppId = numericId(answer?.githubAppId ?? null);
  let basis: string | undefined;
  let denial: string | undefined;
  for (const offer of offers) {
    if (!Object.hasOwn(FIX_WORDS, offer.act)) continue;
    if (offer.not !== undefined) {
      denial ??= offer.line;
      continue;
    }
    if (offers.some((other) => other !== offer && other.act === offer.act)) continue;
    if (offer.act === "check") {
      if (!offer.basis || !/^\d+$/u.test(offer.basis)) continue;
      basis = offer.basis;
    }
    if (offer.act === "install" && githubAppId === undefined) continue;
    if (
      (offer.act === "accept-installation" || offer.act === "resume-installation") &&
      installationId === undefined
    )
      continue;
    acts.push(offer.act as ConnectionAct);
  }
  // HQ's moves mend a connection. What a person may change on one that stands is theirs also when
  // it needs no mending: HQ admits the press itself.
  const manage =
    answer !== null && repo.name !== RECIPE_REPO && answer.stands.word !== "connecting";
  return {
    acts,
    manage,
    installationId,
    githubAppId,
    basis,
    denial,
    picker:
      manage &&
      !offers.some(
        (offer) => ["connect", "reconnect"].includes(offer.act) && offer.not !== undefined,
      ),
  };
}

export function connectionMirrors(answer: HqConnection | null) {
  return (
    answer !== null &&
    answer.turn !== null &&
    ["copying", "catching_up", "in_step", "both_moved"].includes(answer.stands.word)
  );
}

export function connectionState(
  answer: HqConnection | null,
  repo: string,
  app: string | undefined,
  now: number,
) {
  const { word, tone, moving, label } = answer?.stands ?? {
    word: "unknown",
    tone: "warning",
    moving: false,
    label: "Connection unclear",
  };
  const phase: "complete" | "paused" | "copying" | "stopped" =
    answer?.turn == null
      ? "stopped"
      : word === "in_step" || word === "token"
        ? "complete"
        : word === "both_moved"
          ? "paused"
          : word === "connecting" || word === "copying" || word === "catching_up"
            ? "copying"
            : "stopped";
  return {
    label,
    tone,
    moving,
    phase,
    line:
      answer === null
        ? "Mate could not read the connection."
        : sentence(answer, repo, app || "the GitHub app", now),
  } as const;
}
