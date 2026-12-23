/** What a pointer finds by standing on it, and a finger has to see or open with a tap. */
import type { ReactNode } from "react";

import { DiffCommentAnnotation } from "../../diffs/DiffCommentAnnotation";
import { Text } from "../../ui/text";
import { MateLinkMarker } from "../../zerops/MateLinkMarker";
import { SidebarHqStatus } from "../../zerops/SidebarHqStatus";

const ignore = () => {};

function Place({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <Text variant="label">{name}</Text>
      {children}
    </section>
  );
}

export function FingerMarks() {
  return (
    <div className="flex flex-col gap-8">
      <Place name="A comment on a line of code">
        <DiffCommentAnnotation
          kind="comment"
          onCancel={ignore}
          onComment={ignore}
          onDelete={ignore}
          rangeLabel="Line 41"
          text="Round it after tax, not before."
        />
      </Place>
    </div>
  );
}

export function StateSigns() {
  return (
    <div className="flex flex-col gap-24">
      <Place name="HQ is away">
        <div className="flex justify-end">
          <SidebarHqStatus
            compact
            kind="last-known"
            line="Mate's servers haven't been reachable since 10:42. Showing the last read. Reconnecting…"
            onAgain={ignore}
          />
        </div>
      </Place>
      <Place name="The link to the Mate is lost">
        <div className="@container/header-actions flex justify-end">
          <MateLinkMarker
            cause="Its machine is waking."
            onTryNow={ignore}
            words="Reconnecting to Juno…"
          />
        </div>
      </Place>
    </div>
  );
}
