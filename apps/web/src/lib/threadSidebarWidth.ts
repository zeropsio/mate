import * as Schema from "effect/Schema";

import { storedValue } from "./storedState";

export const THREAD_SIDEBAR_WIDTH_STORAGE_KEY = "chat_thread_sidebar_width";
export const threadSidebarWidthPreference = storedValue(
  THREAD_SIDEBAR_WIDTH_STORAGE_KEY,
  Schema.NullOr(Schema.Finite),
  null,
);
/** 435 px until the person drags it: the reference width the menu is designed and checked at. */
const THREAD_SIDEBAR_DEFAULT_WIDTH = 435;
/** Its head still holds the capsule, Search and whose Mates it lists. */
export const THREAD_SIDEBAR_MIN_WIDTH = 20.25 * 16;
export const THREAD_MAIN_CONTENT_MIN_WIDTH = 40 * 16;

export function resolveThreadSidebarMaximumWidth(viewportWidth: number): number {
  return Math.max(
    THREAD_SIDEBAR_MIN_WIDTH,
    Math.floor(viewportWidth) - THREAD_MAIN_CONTENT_MIN_WIDTH,
  );
}

export function resolveInitialThreadSidebarWidth(
  storedWidth: number | null,
  viewportWidth: number,
): number {
  const preferredWidth =
    storedWidth === null
      ? THREAD_SIDEBAR_DEFAULT_WIDTH
      : Math.max(THREAD_SIDEBAR_MIN_WIDTH, storedWidth);
  return Math.min(preferredWidth, resolveThreadSidebarMaximumWidth(viewportWidth));
}
