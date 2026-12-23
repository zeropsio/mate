/**
 * A page's public link, beside its Open full size: one press that opens a popover saying whether
 * the page has a link anyone may open without signing in, and offering, to whoever may push to the
 * project's code, to make one, put the page as it is now at it, or turn it off. A reader who only
 * reads the project copies the link where there is one. The page's link is found by what it is of
 * (`pageLinkMade`); its list is read only while the popover is open.
 */
import { Link2Icon } from "lucide-react";

import type { PageLinkPresses } from "~/zerops/useAppLinks";
import { LINK_OPENS_FOR_ANYONE } from "~/zerops/appLinks.logic";

import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { PublicLinkPanel } from "../zerops/PublicLinkPanel";

/** The popover's name, and its press's. */
const PUBLIC_LINK = "Public link";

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
          <PublicLinkPanel
            onAgain={link.again}
            onMake={link.make}
            onTurnOff={link.turnOff}
            onUpdate={link.update}
            opens={LINK_OPENS_FOR_ANYONE}
            view={link.view}
          />
        </div>
      </PopoverPopup>
    </Popover>
  );
}
