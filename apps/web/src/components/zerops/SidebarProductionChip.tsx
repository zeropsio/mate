/**
 * A stop's dot as a project row's places tag (`SidebarProjectSites.tsx`) and the jump box draw it.
 *
 * What a place says is `SidebarProductionChip.logic.ts`'s; this draws its dot.
 */
import { Badge, type BadgeTone } from "../ui/badge";
import type { ChipDot } from "./SidebarProductionChip.logic";

const ENV_DOT_TONE = {
  ok: "success",
  attention: "warning",
  failed: "danger",
  off: "neutral",
  spinner: "info",
} as const satisfies Partial<Record<ChipDot, BadgeTone>>;

/**
 * A stop's dot in its place's head, and the same mark wherever a stop is listed (the jump box),
 * named by the stop's word. A stop at rest on purpose is hollow, one on its way the busy tone.
 */
export function EnvDot({ dot, label }: { readonly dot: ChipDot; readonly label: string }) {
  return dot === "hollow" ? (
    <Badge aria-label={label} dot hollow />
  ) : (
    <Badge aria-label={label} dot tone={ENV_DOT_TONE[dot]} />
  );
}
