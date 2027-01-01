/**
 * How a place's chip is drawn: its dot and its state word. What a place's chip says is its line's
 * (`placeLine`), in words `chipWords`; this only draws it — the menu's chips and jump box, the
 * project's Overview and its Places, and the place page.
 *
 * Pure: no React, no clock, no store.
 */
import { placeStands } from "@t3tools/client-runtime/data";
import type { ProductionChip } from "@t3tools/client-runtime/data/projections/place";
import type { GroupFlowStop } from "@t3tools/client-runtime/zerops";

/** A stop's dot on its tag and in the jump box: a colour for a state, hollow for a stop on purpose, a spinner while moving. */
export type ChipDot = "ok" | "attention" | "failed" | "off" | "hollow" | "spinner";

/** A stop's dot, by the state its chip says: on its tag and in the jump box. */
export function chipDot(chip: ProductionChip): ChipDot {
  const { state } = placeStands(chip);
  if (chip.state === "stopped") return "hollow";
  if (chip.state === "down") return "failed";
  if (state.moving) return "spinner";
  if (state.tone === "success") return "ok";
  if (state.tone === "warning" || state.tone === "danger") return "attention";
  return "off";
}

/** A listed stop's dot, by where its last deploy stands. */
export const STOP_DOT: Record<GroupFlowStop["state"], ChipDot> = {
  deployed: "ok",
  deploying: "spinner",
  // oxlint-disable-next-line t3code/tone-meaning -- a deploy that failed left the last one running: it needs you, it is not down
  failed: "attention",
  empty: "off",
  checking: "off",
};
