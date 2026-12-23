/**
 * A page's public link, beside its Open full size: one press that opens a popover saying whether
 * the page has a link anyone may open without signing in, and offering, to whoever may push to the
 * project's code, to make one, put the page as it is now at it, or turn it off. A reader who only
 * reads the project copies the link where there is one. The page's link is found by what it is of
 * (`pageLinkMade`); its list is read only while the popover is open.
 */
import { Link2Icon, Link2OffIcon, RefreshCwIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { PageLinkPresses, PageLinkView } from "~/zerops/useAppLinks";
import { LINK_MADE_BY_DEVELOPERS, LINK_OPENS_FOR_ANYONE } from "~/zerops/appLinks.logic";

import { Button } from "../ui/button";
import { CopyLine } from "../ui/copy-line";
import { Failure } from "../ui/failure";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";

/** The popover's name, and its press's. */
const PUBLIC_LINK = "Public link";

/** A press's icon, or its spinner while that press is under way. */
function PressIcon({ busy, children }: { readonly busy: boolean; readonly children: ReactNode }) {
  return busy ? <Spinner aria-label="Working" /> : children;
}

/**
 * What the popover holds, by the page's link and the reader: no link (and the press that makes
 * one), the link to copy with until when it opens and Turn off, Update where the page changed
 * since, or why the links could not be read.
 */
export function PageLinkPanel({
  view,
  onMake,
  onUpdate,
  onTurnOff,
  onAgain,
}: {
  readonly view: PageLinkView;
  readonly onMake: () => void;
  readonly onUpdate: () => void;
  readonly onTurnOff: () => void;
  readonly onAgain: () => void;
}) {
  const busy = view.kind === "none" || view.kind === "made" ? view.busy : null;
  // A press waits while another is under way, and while who may press is not read yet.
  const held =
    busy !== null || ((view.kind === "none" || view.kind === "made") && view.may !== true);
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
            {LINK_OPENS_FOR_ANYONE}
          </Text>
          {view.alert === null ? null : <Failure cause={view.alert} role="alert" size="line" />}
          {view.may === false ? (
            <Text render={<p />} variant="note">
              {LINK_MADE_BY_DEVELOPERS}
            </Text>
          ) : (
            <div className="flex justify-end">
              <Button disabled={held} onClick={onMake} size="sm">
                <PressIcon busy={busy === "publish"}>
                  <Link2Icon />
                </PressIcon>
                Make a link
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
              {view.changed ? `${view.until} · The page changed since.` : view.until}
            </Text>
          ) : (
            <Skeleton className="h-4 w-40" />
          )}
          {view.kind === "made" && view.alert !== null ? (
            <Failure cause={view.alert} role="alert" size="line" />
          ) : null}
          {view.kind === "made" && view.may === false ? null : (
            <div className="flex flex-wrap justify-end gap-2">
              {view.kind === "made" && view.changed ? (
                <Button disabled={held} onClick={onUpdate} size="sm" variant="secondary">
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

/**
 * The press beside a page's Open full size, and the popover it opens; the page's link as read while
 * the popover is open (`usePageLink`, which its page holds).
 */
export function PagePublicLink({
  title,
  link,
  open,
  onOpenChange,
  ready,
}: {
  /** The page's title, for the press's name. */
  readonly title: string;
  readonly link: PageLinkPresses;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The page is read: the press opens. */
  readonly ready: boolean;
}) {
  return (
    <Popover onOpenChange={onOpenChange} open={open}>
      <PopoverTrigger
        render={
          <Button
            aria-label={`${PUBLIC_LINK} of ${title}`}
            disabled={!ready}
            size="icon-sm"
            variant="ghost"
          />
        }
      >
        <Link2Icon />
      </PopoverTrigger>
      <PopoverPopup align="end" width="md">
        <div className="grid min-w-0 gap-3">
          <PopoverTitle>{PUBLIC_LINK}</PopoverTitle>
          <PageLinkPanel
            onAgain={link.again}
            onMake={link.make}
            onTurnOff={link.turnOff}
            onUpdate={link.update}
            view={link.view}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}
