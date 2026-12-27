/**
 * What HQ's push says and where it leads (mate-hq `spec/bell.md`), pure, for the worker that shows it
 * and the page it opens. The push names a conversation and why it waits, who asks for a release
 * of which application, or which kind of operation waits for its person, never their words: those stand behind the person's sign-in.
 */
import { countWords } from "@t3tools/shared/listWords";

/** The page's message from the worker: a notification was pressed, open `path`. */
const OPEN_MESSAGE = "mate-bell-open";

const WAITS: Readonly<Record<string, string>> = {
  approval: "Needs your approval",
  input: "Has a question for you",
  planReady: "Has a plan ready for you",
  failed: "Stopped on an error",
};

/** An operation HQ began for its person and cannot end without them, by HQ's operation kind. */
const CONTINUES: Readonly<Record<string, string>> = {
  birth: "Setting up a Mate",
  birth_deletion: "Deleting a Mate's setup",
  mate_deletion: "Deleting a Mate",
  mate_handover: "Handing over a Mate",
  mate_key_deletion: "Deleting a Mate's old key",
  mate_rename: "Renaming a Mate",
  mate_restart: "Restarting a Mate",
  mate_stop: "Stopping a Mate",
  mate_start: "Starting a Mate",
  project_move: "Moving a project",
  app_rename: "Renaming a project",
  app_deletion: "Deleting a project",
  production_removal: "Removing Production",
  stage_removal: "Removing a Stage",
  environment: "Setting up an environment",
  put_live: "Putting a project live",
  deploy_key: "Setting up a deploy key",
  service_restarts: "Restarting services",
  repo_connect: "Connecting a repository to GitHub",
  repo_follow: "Bringing in a repository",
  mate_services: "Setting up a Mate's services",
  access: "Changing access",
  proposal_effect: "What you approved",
};

export interface Ring {
  readonly title: string;
  readonly body: string;
  /** One per conversation (the open page's own tag), per application's release, or per organization's operations. */
  readonly tag: string;
  /** Where the press leads, under the app's root. */
  readonly path: string;
}

/** A push this worker cannot read still shows (a push shown to nobody costs the permission). */
const UNREAD: Ring = {
  title: "Zerops Mate",
  body: "A Mate is waiting for you",
  tag: "mate-bell",
  path: "/",
};

/** The conversation in its organization: `routes/org.$orgId.$environmentId.$threadId.tsx`. */
const conversationPath = (orgId: string, environmentId: string, threadId: string) =>
  `/org/${[orgId, environmentId, threadId].map(encodeURIComponent).join("/")}`;

/** An application's release request in its organization: `routes/org.$orgId.release-ask.$appId.tsx`. */
const releaseAskPath = (orgId: string, appId: string) =>
  `/org/${encodeURIComponent(orgId)}/release-ask/${encodeURIComponent(appId)}`;

/** A change somebody asks to be merged, in its organization: `routes/org.$orgId.merge-ask.$appId.$number.tsx`. */
const mergeAskPath = (orgId: string, appId: string, number: number) =>
  `/org/${encodeURIComponent(orgId)}/merge-ask/${encodeURIComponent(appId)}/${String(number)}`;

/**
 * The organization an address under the app's root names, `null` for one that names none: the
 * organization's own (`routes/org.$orgId.index.tsx`, with or without its trailing slash), a
 * conversation, a release request or a change to merge in it.
 */
export function organizationInPath(pathname: string): string | null {
  const named = /^\/org\/([^/]+)(?:\/|$)/u.exec(pathname)?.[1];
  if (named === undefined) return null;
  try {
    return decodeURIComponent(named);
  } catch {
    return null;
  }
}

const askerName = (asker: unknown): string =>
  (typeof asker === "string" && asker.trim().split(/\s+/u)[0]) || "Somebody";

/** Starts with the asker's first name and the count, because a locked phone cuts the end of a title. */
function releaseAskRing(said: Readonly<Record<string, unknown>>): Ring {
  const { orgId, appId, asker, app, count } = said;
  if (typeof orgId !== "string" || typeof appId !== "string") return UNREAD;
  const what = typeof count === "number" && count > 0 ? ` ${countWords(count, "change")}` : "";
  return {
    title: `${askerName(asker)} asks you to release${what}`,
    body: typeof app === "string" ? app : "",
    tag: `release-ask:${appId}`,
    path: releaseAskPath(orgId, appId),
  };
}

/** As a release's: the asker first; the change by its number, never what it changes. */
function mergeAskRing(said: Readonly<Record<string, unknown>>): Ring {
  const { orgId, appId, asker, app, number } = said;
  if (typeof orgId !== "string" || typeof appId !== "string" || typeof number !== "number")
    return UNREAD;
  return {
    title: `${askerName(asker)} asks you to merge #${String(number)}`,
    body: typeof app === "string" ? app : "",
    tag: `merge-ask:${appId}:${String(number)}`,
    path: mergeAskPath(orgId, appId, number),
  };
}

/** An operation that waits for its person's Continue: which kind it is, and the organization it is in. */
function continueRing({ orgId, operation }: Readonly<Record<string, unknown>>): Ring {
  if (typeof orgId !== "string") return UNREAD;
  const what = typeof operation === "string" ? CONTINUES[operation] : undefined;
  return {
    title: `${what ?? "Something you started"} waits for you`,
    body: "Open Mate to continue it",
    tag: `continue:${orgId}`,
    path: `/org/${encodeURIComponent(orgId)}`,
  };
}

export function ringOf(payload: unknown): Ring {
  if (typeof payload !== "object" || payload === null) return UNREAD;
  const said = payload as Readonly<Record<string, unknown>>;
  const { mate, kind, orgId, environmentId, threadId } = said;
  if (kind === "releaseAsk") return releaseAskRing(said);
  if (kind === "mergeAsk") return mergeAskRing(said);
  if (kind === "continue") return continueRing(said);
  if (typeof orgId !== "string" || typeof environmentId !== "string") return UNREAD;
  if (typeof threadId !== "string") return UNREAD;
  return {
    title: typeof mate === "string" && mate !== "" ? mate : UNREAD.title,
    body: (typeof kind === "string" ? WAITS[kind] : undefined) ?? "Is waiting for you",
    tag: `${environmentId}:${threadId}`,
    path: conversationPath(orgId, environmentId, threadId),
  };
}

export const openMessage = (path: string) => ({ type: OPEN_MESSAGE, path });

/** The path a worker's message asks the page to open; only one under the app's own root. */
export function pathToOpen(message: unknown): string | null {
  if (typeof message !== "object" || message === null) return null;
  const { type, path } = message as Readonly<Record<string, unknown>>;
  if (type !== OPEN_MESSAGE || typeof path !== "string") return null;
  return /^\/(?!\/)/u.test(path) ? path : null;
}

/** HQ's key as `pushManager.subscribe` takes it. */
export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

/** Whether a browser's subscription was made for HQ's key as it is now. */
export function madeForKey(subscribed: ArrayBuffer | null | undefined, key: string): boolean {
  if (subscribed == null) return false;
  const held = new Uint8Array(subscribed);
  const wanted = keyBytes(key);
  return held.length === wanted.length && held.every((byte, at) => byte === wanted[at]);
}
