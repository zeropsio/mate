/**
 * What an address of the app names, for HQ to say which of the person's organizations holds it
 * (mate-hq `spec/sign-in.md` "Sign-in", `names`): an application by its page, its Board or a change
 * of it, a Mate or a place by its Zerops project, a conversation by its environment.
 *
 * Imports nothing: the page's boot entry asks with it ahead of the app's code.
 */
export type AddressNames =
  | { readonly appId: string }
  | { readonly projectId: string }
  | { readonly environmentId: string };

const UUID = "[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
const APPLICATION = new RegExp(`^/(?:group|change)/(${UUID})(?:/|$)`, "u");
const MATE = /^\/mate\/([A-Za-z0-9_-]+)\/?$/u;
const CONVERSATION = new RegExp(`^/(${UUID})/[^/]+/?$`, "u");

/** What the address at `pathname` under the app's root names; `null` for one that names nothing HQ holds. */
export function addressNames(pathname: string): AddressNames | null {
  const appId = APPLICATION.exec(pathname)?.[1];
  if (appId !== undefined) return { appId };
  const projectId = MATE.exec(pathname)?.[1];
  if (projectId !== undefined) return projectId === "new" ? null : { projectId };
  const environmentId = CONVERSATION.exec(pathname)?.[1];
  return environmentId === undefined ? null : { environmentId };
}
