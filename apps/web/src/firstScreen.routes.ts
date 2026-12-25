/**
 * What a route opens with beyond its own code, for the page (`firstScreenCode.ts`) and for the build's list
 * of each address's files (`lib/pageFilesBuild.logic.ts`).
 */
import type { AppRouter } from "./router";

export type RouteId = keyof AppRouter["routesById"];

/** Routes that draw a conversation, or lead straight to one. */
export const DRAWS_CONVERSATION: ReadonlySet<string> = new Set<RouteId>([
  "/_chat/$environmentId/$threadId",
  "/_chat/draft/$draftId",
  "/_chat/mate/$projectId",
  "/org/$orgId/$environmentId/$threadId",
]);

/** The conversation's lazy code: what `preloadChatView` and `preloadMateStage` load. */
export const CONVERSATION_MODULES: ReadonlyArray<string> = [
  "src/components/ChatView.tsx",
  "src/components/zerops/MateLinkStage.tsx",
];

/** Routes that only lead to another. */
export const LEADS_TO: Readonly<Record<string, RouteId>> = {
  "/_chat/group/$groupId/": "/_chat/group/$groupId/settings",
  "/_chat/group/$groupId/$projectId": "/_chat/group/$groupId/settings",
  "/_chat/group/$groupId/flow": "/_chat/group/$groupId/settings",
  "/settings": "/settings/general",
} satisfies Partial<Record<RouteId, RouteId>>;
