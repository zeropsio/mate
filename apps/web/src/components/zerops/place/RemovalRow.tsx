/**
 * A place's Remove on its own settings page, a Stage's and Production's alike: one row that says
 * what goes, its red press at the end. It draws the one answer about that press (`ProjectPress`):
 * offered; grey in its place, its reason as the row's line; or no row where it is never the
 * reader's. Once a removal runs, the row says so in the press's place. What went wrong stands
 * under it.
 */
import type { ProjectPress } from "@t3tools/client-runtime/data";
import type { ReactNode } from "react";

import { PageRow } from "~/components/settingsNext/pageRows";
import { Button } from "~/components/ui/button";

export function RemovalRow({
  title,
  line,
  press,
  onAsk,
  busy = false,
  stands,
  below,
}: {
  readonly title: string;
  /** What goes with it, while it may be pressed. */
  readonly line: ReactNode;
  readonly press: ProjectPress;
  readonly onAsk: () => void;
  readonly busy?: boolean | undefined;
  /** A removal under way, or waiting for its maker: what the row says in the press's place. */
  readonly stands?: ReactNode;
  /** What a removal that ended left to say or do: it keeps the row where the press is gone. */
  readonly below?: ReactNode;
}) {
  if (press.kind === "absent" && stands === undefined && below === undefined) return null;
  return (
    <PageRow
      below={below}
      end={
        stands !== undefined || press.kind === "absent" ? undefined : (
          <span className="-me-2.5 flex">
            <Button
              disabled={busy || press.kind === "held"}
              onClick={onAsk}
              size="sm"
              variant="destructive-ghost"
            >
              Remove…
            </Button>
          </span>
        )
      }
      line={stands ?? (press.kind === "held" ? press.why : line)}
      title={title}
    />
  );
}
