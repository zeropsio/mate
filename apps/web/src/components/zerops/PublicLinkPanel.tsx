/**
 * What a public link's popover holds, for whatever the link is of (a page of a conversation, a
 * design): with no link, what anyone holding one may do and how long it lives, what will not come
 * along, and the press that creates one; with a link, the address to copy, until when it opens,
 * Update where what it shows changed since, and Turn off; why the links could not be read. Who
 * only reads the project copies the link and is offered no press.
 */
import { Link2Icon, Link2OffIcon, RefreshCwIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { PageLinkView } from "~/zerops/useAppLinks";
import { LINK_LIVES, LINK_MADE_BY_DEVELOPERS } from "~/zerops/appLinks.logic";

import { Button } from "../ui/button";
import { CopyLine } from "../ui/copy-line";
import { Failure } from "../ui/failure";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";

/** A press's icon, or its spinner while that press is under way. */
function PressIcon({ busy, children }: { readonly busy: boolean; readonly children: ReactNode }) {
  return busy ? <Spinner aria-label="Working" /> : children;
}

export function PublicLinkPanel({
  view,
  opens,
  leaves = null,
  onMake,
  onUpdate,
  onTurnOff,
  onAgain,
  whyNot = LINK_MADE_BY_DEVELOPERS,
  aside = null,
}: {
  readonly view: PageLinkView;
  /** Why no link is offered to make, where the person may not: the true reason, in their words. */
  readonly whyNot?: string;
  /** What anyone who holds the link may do with it, said before one is made. */
  readonly opens: string;
  /**
   * What the link does not carry, said before a press puts it there and beside its address after;
   * null for nothing. With `blocks`, it cannot be put there at all and no press is offered.
   */
  readonly leaves?: { readonly words: string; readonly blocks: boolean } | null;
  readonly onMake: () => void;
  readonly onUpdate: () => void;
  readonly onTurnOff: () => void;
  readonly onAgain: () => void;
  /** Another way out of the same thing (a design's folder), at the start of the press row. */
  readonly aside?: ReactNode;
}) {
  const busy = view.kind === "none" || view.kind === "made" ? view.busy : null;
  // A press waits while another is under way, and while who may press is not read yet.
  const held =
    busy !== null || ((view.kind === "none" || view.kind === "made") && view.may !== true);
  const blocked = leaves?.blocks === true;
  const leavesLine =
    leaves === null ? null : (
      <Text render={<p />} variant={blocked ? "error" : "note"}>
        {leaves.words}
      </Text>
    );
  return (
    <div className="grid min-w-0 gap-3" data-zerops-surface="page-link">
      {view.kind === "failed" ? (
        <Failure
          action={
            <Button onClick={onAgain} size="sm" variant="secondary">
              Try again
            </Button>
          }
          cause={view.words}
          size="line"
        />
      ) : view.kind === "none" ? (
        <>
          <Text render={<p />} variant="description">
            {`${opens} ${LINK_LIVES}`}
          </Text>
          {view.may === false ? null : leavesLine}
          {view.alert === null ? null : <Failure cause={view.alert} role="alert" size="line" />}
          {view.may === false ? (
            <>
              <Text render={<p />} variant="note">
                {whyNot}
              </Text>
              {aside === null ? null : <div className="flex">{aside}</div>}
            </>
          ) : (
            <div className="flex justify-end gap-2">
              {aside === null ? null : <div className="me-auto flex">{aside}</div>}
              <Button disabled={held || blocked} onClick={onMake} size="sm">
                <PressIcon busy={busy === "publish"}>
                  <Link2Icon />
                </PressIcon>
                Create a public link
              </Button>
            </div>
          )}
        </>
      ) : (
        // Read still, the link's room with its Copy waiting: the most opened state, drawn at once.
        <>
          <CopyLine label="the link" value={view.kind === "made" ? view.url : null} />
          {view.kind === "made" ? (
            <Text render={<p />} variant="note">
              {view.changed ? `${view.until} · It changed since.` : view.until}
            </Text>
          ) : (
            <Skeleton className="h-4 w-40" />
          )}
          {/* Beside the address: what stays behind, the export's own word once the files were made. */}
          {view.kind === "made" ? leavesLine : null}
          {view.kind === "made" && view.alert !== null ? (
            <Failure cause={view.alert} role="alert" size="line" />
          ) : null}
          {view.kind === "made" && view.may === false ? (
            aside === null ? null : (
              <div className="flex">{aside}</div>
            )
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              {aside === null ? null : <div className="me-auto flex">{aside}</div>}
              {view.kind === "made" && view.changed ? (
                <Button disabled={held || blocked} onClick={onUpdate} size="sm" variant="secondary">
                  <PressIcon busy={busy === "update"}>
                    <RefreshCwIcon />
                  </PressIcon>
                  Update
                </Button>
              ) : null}
              <Button
                disabled={held || view.kind !== "made"}
                onClick={onTurnOff}
                size="sm"
                variant="destructive-ghost"
              >
                <PressIcon busy={busy === "withdraw"}>
                  <Link2OffIcon />
                </PressIcon>
                Turn off
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
