/**
 * A press on a code repository's remote — a connect from the picker, a disconnect from the row —
 * followed through its operation's own record until HQ's repository record shows the outcome.
 * Only the request id is kept here, per account, so the picker and the project page's row read the
 * same press: closing the dialog mid-connect leaves the row on the same step, and a refusal
 * (`remote_taken`) stays on the row in HQ's words until dismissed or pressed again.
 *
 * Every wait ends on an event, never a clock: the account says when an answer was lost or an
 * accepted press went out of sight (`repositoryPress`), and the press then reads as unconfirmed,
 * with what to check.
 */
import { repositoryPress, type RepositoryPressRead } from "@t3tools/client-runtime/data";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { Atom } from "effect/reactivity";
import { useEffect, useSyncExternalStore } from "react";

import { useProjection } from "~/zerops/accountData";

import { githubName } from "@t3tools/client-runtime/zerops/repoState";

/** One press held for a repository. */
export interface HeldPress {
  readonly kind: "connect" | "disconnect";
  /** The operation's request id; `null` for a token connect, held only while its call runs. */
  readonly requestId: string | null;
  /** Where a connect goes: `owner/name` through an app, the address with a token. */
  readonly target: string | null;
  readonly via: "app" | "token" | null;
  /** The app a connect goes through, as its steps name it. */
  readonly appName: string | null;
  /** The connection the record showed when it was pressed (the remote's `keptAt`); `null`: none. */
  readonly keptAt: string | null;
}

const presses = new Map<string, HeldPress>();
const listeners = new Set<() => void>();
const keyOf = (orgId: string | null, project: string, repo: string) =>
  JSON.stringify([orgId, project, repo]);

function tell() {
  for (const listener of listeners) listener();
}

export function holdPress(
  orgId: string | null,
  project: string,
  repo: string,
  press: HeldPress,
): void {
  presses.set(keyOf(orgId, project, repo), press);
  tell();
}

/** Lets the press go — only the one named, where another has replaced it since. */
export function dropPress(
  orgId: string | null,
  project: string,
  repo: string,
  press: HeldPress,
): void {
  const key = keyOf(orgId, project, repo);
  if (presses.get(key) !== press) return;
  presses.delete(key);
  tell();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Where a press stands, as the row and the picker say it. */
export type PressState =
  | { readonly kind: "none" }
  /** Sent, and HQ's record does not show its outcome yet. */
  | { readonly kind: "working"; readonly press: HeldPress }
  /** HQ refused it, in its words. */
  | { readonly kind: "refused"; readonly press: HeldPress; readonly words: string }
  /** Its outcome could not be told: what to check. */
  | { readonly kind: "unconfirmed"; readonly press: HeldPress; readonly words: string };

const SENDING = Atom.make<RepositoryPressRead>({ stage: "sending" });

/**
 * Whether the repository's record shows the press's outcome. The address alone is no outcome where
 * the record already showed it at the press: a connection made since is, or the press's own end.
 */
export function pressShown(
  press: HeldPress,
  entry: RepoListEntry | undefined,
  done = false,
): boolean {
  if (entry === undefined) return false;
  const remote = entry.remote;
  if (press.kind === "disconnect") return remote == null;
  if (remote == null || press.target === null) return false;
  if (!done && Date.parse(remote.keptAt ?? "") === Date.parse(press.keptAt ?? "")) return false;
  // An app's connect is shown by an app remote to that repository, never a token's to the same one.
  return press.via === "app"
    ? remote.via === "app" && githubName(remote.url)?.toLowerCase() === press.target.toLowerCase()
    : remote.via !== "app" && sameAddress(remote.url, press.target);
}

/** Two remote addresses name one repository: case, `.git` and a trailing slash aside. */
const sameAddress = (a: string, b: string) => {
  const plain = (url: string) =>
    url
      .trim()
      .replace(/\/+$/u, "")
      .replace(/\.git$/u, "")
      .toLowerCase();
  return plain(a) === plain(b);
};

/** The press held for one repository, followed through its operation and the record. */
export function useRepoPress(
  orgId: string | null,
  project: string,
  repo: string,
  entry: RepoListEntry | undefined,
): PressState {
  const press = useSyncExternalStore(
    subscribe,
    () => presses.get(keyOf(orgId, project, repo)) ?? null,
  );
  const requestId = press?.requestId ?? null;
  const progress = useProjection(
    repositoryPress,
    orgId !== null && requestId !== null ? { requestId, orgId } : null,
    SENDING,
  );
  const done = progress.stage === "applied" || (progress.stage === "unconfirmed" && progress.taken);
  const shown = press !== null && pressShown(press, entry, done);
  // Shown in the record, the press is done: the record says the rest.
  useEffect(() => {
    if (press !== null && shown) dropPress(orgId, project, repo, press);
  }, [orgId, press, project, repo, shown]);
  if (press === null || shown) return { kind: "none" };
  const verb = press.kind === "connect" ? "connection" : "disconnect";
  switch (progress.stage) {
    case "refused":
      return {
        kind: "refused",
        press,
        words:
          progress.reason ??
          (progress.taken
            ? `The ${verb} didn't finish. Check the row before trying again.`
            : `The ${verb} didn't go through. Try again.`),
      };
    case "unconfirmed":
      return {
        kind: "unconfirmed",
        press,
        words: progress.taken
          ? `The ${verb} went through, but the repository's row doesn't show it yet. Check again in a moment.`
          : `The ${verb} wasn't confirmed. Check the row before trying again.`,
      };
    default:
      // On its way, or applied while the record catches up: shown, it is dropped above.
      return { kind: "working", press };
  }
}
