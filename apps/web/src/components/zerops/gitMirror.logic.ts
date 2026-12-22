/**
 * What Git's surfaces say around connecting a code repository to GitHub: who may connect it, how
 * its main is protected, and the words of the connect dialog and the ask card. Where a repository's
 * code goes and whether it moves is `repoState`'s.
 */
import { hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";
import type { HqRepoGovernance, RepoListEntry } from "@t3tools/shared/hqChanges";
import type { HqOfferState } from "@t3tools/shared/hqOffers";

/** What the person is told of an account installed but waiting. */
export const waitingWords = (account: string) =>
  `${account} waits for an Owner or Admin's OK in Settings › Automation.`;

/**
 * Whether GitHub lets only what was approved in Mate reach the repository's main, through an app
 * only: governed, or advisory with the step that makes it governed — each naming the app's id a
 * ruleset requires `mate/gate` from. Nothing once the app is gone.
 * `rules`: HQ's read of the repository's rules. Nothing while it is on its way; a read that failed, or
 * one GitHub did not answer, says main's protection is not known now.
 * `app`: the app the remote goes through; `null` where it is not known.
 * The branch is GitHub's default one, whatever its name there: HQ's remote does not carry the name.
 */
export function mirrorGateLine(
  remote: RepoListEntry["remote"],
  rules:
    | { readonly kind: "reading" | "unavailable" }
    | { readonly kind: "read"; readonly governance: HqRepoGovernance | null }
    | undefined,
  app: { readonly name: string; readonly appId: number } | null,
): string | undefined {
  if (remote?.via !== "app" || remote.invalidSince !== null) return;
  const name = app?.name ?? "the organization's GitHub app";
  const id = app === null ? undefined : `app ID ${String(app.appId)}`;
  const source = id ?? name;
  if (rules === undefined || rules.kind === "reading") return undefined;
  const governance = rules.kind === "read" ? rules.governance : null;
  if (governance === null)
    return "Mate can't tell now whether the default branch on GitHub is protected: GitHub's rules for it didn't answer. Open the repository's rules on GitHub to see them.";
  switch (governance) {
    case "governed":
      return "The default branch on GitHub is protected: nothing reaches it without Mate's approval.";
    // An app made before it asked for statuses has none to approve until its owner adds them.
    case "permission_not_approved":
      return `The default branch on GitHub is not protected. ${id === undefined ? name : `${name} (${id})`} can't set mate/gate yet. On GitHub, its owner adds Commit statuses: write and Workflows: write to its permissions where they're missing, then an organization owner approves them.`;
    // Also a ruleset that requires mate/gate but lets anyone push to main.
    case "no_ruleset":
      return `The default branch on GitHub is not protected. Nothing on GitHub stops a push or merge into it without Mate's approval. Add a ruleset on it that turns on "Require a pull request before merging" with 0 approvals and requires the check mate/gate from ${source}.`;
    case "gate_not_required":
      return `The default branch on GitHub is not protected. Its ruleset doesn't require Mate's approval. Require the check mate/gate from ${source}.`;
    case "gate_not_pinned":
      return `The default branch on GitHub is not protected. The mate/gate check its ruleset requires isn't tied to Mate's app, so anyone can set it. Require it from ${source} so only Mate can.`;
  }
}

/** What connecting does, under the dialog's title. */
export const connectLeadLine = (repo: string) =>
  `Mate pushes ${repo}'s main to the repository you pick, and its changes open there for review.`;

/**
 * What stands where the way to connect would, for a person HQ does not let change remotes
 * (`HQ_REMOTE_WRITE_VERB`): who can, HQ's refusal, or that HQ has not said; null for one it does.
 */
export function mirrorAuthorityLine(offer: HqOfferState): string | null {
  switch (offer.kind) {
    case "allowed":
      return null;
    case "refused":
      return offer.reason === "not_structure_writer"
        ? "Only an Owner or Admin of the organization can connect this project's code to GitHub."
        : hqRefusalWords({ code: "forbidden", reason: offer.reason });
    case "unknown":
      return "HQ hasn't said yet whether you can connect this project's code to GitHub.";
    case "unreadable":
      return `Couldn't read ${offer.source}.`;
  }
}

/** The repository's page in Mate, its Disconnect open where a GitHub hold asks for it. */
export function repoPageLocation(appId: string, repo: string, upkeep?: "disconnect") {
  return {
    to: "/git",
    search: { appId, repo, ...(upkeep === undefined ? {} : { upkeep }) },
  } as const;
}

/**
 * Where a change GitHub holds is freed, by HQ's ask: a gone repository's page with Disconnect
 * open, an archived one's page (its line says how), else the reconnect picker.
 */
export function githubHoldLocation(
  appId: string,
  hold: { readonly need: string; readonly repo: string },
) {
  if (hold.need === "disconnect") return repoPageLocation(appId, hold.repo, "disconnect");
  if (hold.need === "unarchive") return repoPageLocation(appId, hold.repo);
  return githubConnectLocation(appId, hold.repo);
}

/** A repository's GitHub settings page, where it is unarchived; none for one not on GitHub. */
export function githubSettingsOf(
  repos: ReadonlyArray<{ readonly name: string; readonly github: string | null }> | undefined,
  repo: string,
): string | null {
  const github = repos?.find((entry) => entry.name === repo)?.github ?? null;
  return github === null ? null : `https://github.com/${github}/settings`;
}

/** The project's Code settings with the named repository's GitHub picker open. */
export function githubConnectLocation(appId: string, repo: string) {
  return {
    to: "/group/$groupId/settings",
    params: { groupId: appId },
    search: { tab: "code", mirror: appId, repo },
  } as const;
}
