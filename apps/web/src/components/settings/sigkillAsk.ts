import type { ConfirmAsk } from "~/confirmDialog";

/** What both process lists ask before a SIGKILL, which the process cannot handle. */
export function sigkillAsk(pid: number | string): ConfirmAsk {
  return {
    title: `Send SIGKILL to process ${pid}?`,
    description: "The process cannot handle it: it stops at once.",
    confirm: "Send SIGKILL",
    tone: "destructive",
  };
}
