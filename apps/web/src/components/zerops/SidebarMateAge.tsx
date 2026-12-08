import { compactSidebarTimeLabel } from "../Sidebar.logic";
import { agoWords } from "@t3tools/shared/timeWords";
import { cn } from "~/lib/utils";
import { useNowMs } from "~/zerops/useNowMs";
import { MateDot } from "./MateDot";

/**
 * The idle row's age; its presentation clock belongs to this label alone. A result not seen stands
 * the unread dot before it, inside its box, so the room measured for the time holds the dot.
 */
export function SidebarMateAge({
  at,
  className,
  unseen = false,
}: {
  readonly at: string | undefined;
  readonly className?: string | undefined;
  readonly unseen?: boolean;
}) {
  const nowMs = useNowMs();
  const when =
    at === undefined
      ? ""
      : compactSidebarTimeLabel(agoWords(at, nowMs, { style: "compact" }) ?? "");
  return when.length === 0 ? null : (
    <span
      className={cn(unseen && "inline-flex items-center", className)}
      data-zerops-surface="sidebar-mate-time"
    >
      {unseen ? <MateDot place="before" surface="sidebar-mate-unread" tone="unread" /> : null}
      {when}
    </span>
  );
}
