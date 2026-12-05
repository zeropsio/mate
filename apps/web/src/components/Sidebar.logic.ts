import type { ThreadStatusToneId } from "@t3tools/shared/threadStatus";
import type { DotTone } from "./ui/dot";

interface ThreadStatusToneClasses {
  readonly textClass: string;
  readonly dot: DotTone;
}

/**
 * The hue each status tone wears, a pill's text and `Dot` and a row's text, in the status grammar's
 * five tones: what needs the person (an approval, a question, a plan to read) is attention, work
 * under way is busy, what broke is failed, what is done is ok.
 */
export const THREAD_STATUS_TONE_CLASSES: Record<ThreadStatusToneId, ThreadStatusToneClasses> = {
  attention: { textClass: "text-status-attention-text", dot: "warning" },
  input: { textClass: "text-status-attention-text", dot: "warning" },
  active: { textClass: "text-status-busy-text", dot: "info" },
  danger: { textClass: "text-status-failed-text", dot: "danger" },
  plan: { textClass: "text-status-attention-text", dot: "warning" },
  success: { textClass: "text-status-ok-text", dot: "success" },
  neutral: { textClass: "text-muted-foreground", dot: "neutral" },
};

/** The text colour for a conversation status. */
export function threadStatusToneTextClass(toneId: ThreadStatusToneId): string {
  return THREAD_STATUS_TONE_CLASSES[toneId].textClass;
}

export function isTrailingDoubleClick(detail: number): boolean {
  return detail > 1;
}

/**
 * A relative time as the sidebar's rows write it at their right edge: "2h",
 * "3d", "now" — the "ago" is what a column of them all say, so none says it.
 */
export function compactSidebarTimeLabel(label: string): string {
  if (label === "just now") return "now";
  return label.endsWith(" ago") ? label.slice(0, -4) : label;
}
