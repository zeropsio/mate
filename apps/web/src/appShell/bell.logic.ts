/**
 * What HQ's push says and where it leads (mate-hq `spec/bell.md`), pure, for the worker that shows it
 * and the page it opens. HQ words it; where its press leads is this build's, by the ids it carries.
 */

/** The page's message from the worker: a notification was pressed, open `path`. */
const OPEN_MESSAGE = "mate-bell-open";

/** The worker's question to the page: does the person see this conversation; `true` or `false` on its port. */
const SEES_MESSAGE = "mate-bell-sees";

export interface Ring {
  readonly title: string;
  readonly body: string;
  /** One per conversation (the open page's own tag), per application's release, per Mate's computers or per organization's operations. */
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

/** The person's computers in their Mate: `routes/org.$orgId.computers.$projectId.tsx`. */
const computersPath = (orgId: string, projectId: string) =>
  `/org/${encodeURIComponent(orgId)}/computers/${encodeURIComponent(projectId)}`;

const needsYouPath = (orgId: string) => `/org/${encodeURIComponent(orgId)}/needs-you`;

/**
 * The organization an address under the app's root names, `null` for one that names none: the
 * organization's own (`routes/org.$orgId.index.tsx`, with or without its trailing slash), what
 * waits for the person, a conversation, a release request or a change to merge in it.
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

export function ringOf(payload: unknown): Ring {
  if (typeof payload !== "object" || payload === null) return UNREAD;
  const said = payload as Readonly<Record<string, unknown>>;
  const leads = leadsTo(said);
  if (leads === null) return UNREAD;
  const { title, body } = said;
  // Without words the push comes from an HQ older than them.
  if (typeof title !== "string" || title === "") return { ...UNREAD, ...leads };
  return { title, body: typeof body === "string" ? body : "", ...leads };
}

function leadsTo(said: Readonly<Record<string, unknown>>): Pick<Ring, "tag" | "path"> | null {
  const { kind, orgId, appId, number, environmentId, threadId, tag } = said;
  if (typeof orgId !== "string") return null;
  if (kind === "releaseAsk")
    return typeof appId !== "string"
      ? null
      : { tag: `release-ask:${appId}`, path: releaseAskPath(orgId, appId) };
  if (kind === "mergeAsk")
    return typeof appId !== "string" || typeof number !== "number"
      ? null
      : {
          tag: `merge-ask:${appId}:${String(number)}`,
          path: mergeAskPath(orgId, appId, number),
        };
  if (kind === "computerClosed")
    return typeof said.projectId !== "string"
      ? null
      : { tag: `computers:${said.projectId}`, path: computersPath(orgId, said.projectId) };
  if (kind === "continue") return { tag: `continue:${orgId}`, path: needsYouPath(orgId) };
  if (kind === "wait") return typeof tag !== "string" ? null : { tag, path: needsYouPath(orgId) };
  if (typeof environmentId !== "string" || typeof threadId !== "string") return null;
  return {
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

export const seesMessage = (conversation: string) => ({ type: SEES_MESSAGE, conversation });

/**
 * What the page in front is asked before a push of `tag` rings, and what no answer means; `null`
 * where its address already says no. A page older than the question counts as seeing its own chat.
 */
export function seenAsk(
  tag: string,
  pathname: string,
): { readonly conversation: string; readonly unanswered: boolean } | null {
  const conversation = tag.replace(":", "/");
  // A crew's tag names its Mate's project, and only the page knows the chat it asks in.
  if (conversation.startsWith("crew/")) return { conversation, unanswered: false };
  return pathname.endsWith(`/${conversation}`) ? { conversation, unanswered: true } : null;
}

/** The conversation a worker's message asks the page about. */
export function conversationAsked(message: unknown): string | null {
  if (typeof message !== "object" || message === null) return null;
  const { type, conversation } = message as Readonly<Record<string, unknown>>;
  return type === SEES_MESSAGE && typeof conversation === "string" ? conversation : null;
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
