/**
 * How many of the person's browsers have Mate open now, at the menu's foot, once there are two or
 * more: the figure in the menu's own ink, and pressed, which they are. It is no warning and asks for
 * nothing, since nearly every one is the person's own; signing one out is in Settings › Browsers.
 */
import { agoWords } from "@t3tools/shared/timeWords";
import { Link } from "@tanstack/react-router";
import { MonitorSmartphoneIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { useSidebar } from "~/components/ui/sidebar";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useOpenBrowsers } from "~/zerops/browsers";
import { useNowMs } from "~/zerops/useNowMs";
import { RailTip } from "../SidebarRailTip";
import { browserTitle, openNews } from "./browserDisplay";

type Open = NonNullable<ReturnType<typeof useOpenBrowsers>["open"]>;

export function OpenBrowsers({ rail = false }: { readonly rail?: boolean }) {
  const { open, here } = useOpenBrowsers();
  const { isMobile, setOpenMobile } = useSidebar();
  const seen = useRef<ReadonlyMap<string, number> | null>(null);
  const [beats, setBeats] = useState(0);
  useEffect(() => {
    if (!open) return;
    const news = openNews(seen.current, open, here?.(), Date.now());
    seen.current = news.seen;
    if (news.another) setBeats((count) => count + 1);
  }, [open, here]);
  if (!open || open.length < 2) return null;
  return (
    <OpenBrowsersPress
      beats={beats}
      onLeave={() => {
        if (isMobile) setOpenMobile(false);
      }}
      open={open}
      own={here?.()}
      rail={rail}
    />
  );
}

export function OpenBrowsersPress({
  open,
  own,
  beats = 0,
  rail = false,
  onLeave,
}: {
  readonly open: Open;
  /** This browser, where its key is proved. */
  readonly own: string | undefined;
  /** How many times another one opened while the page watched: each pulses the icon once. */
  readonly beats?: number;
  /** In the closed menu: the figure on the icon's corner. */
  readonly rail?: boolean;
  readonly onLeave?: () => void;
}) {
  const [shown, setShown] = useState(false);
  const label = `Mate is open in ${String(open.length)} browsers`;
  return (
    <Popover onOpenChange={setShown} open={shown}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  aria-label={label}
                  data-zerops-surface="sidebar-open-browsers"
                  size={rail ? "icon-md" : "icon-md-key"}
                  variant="sidebar"
                />
              }
            />
          }
        >
          <span
            className={beats > 0 ? "flex animate-open-browser motion-reduce:animate-none" : "flex"}
            key={beats}
          >
            <MonitorSmartphoneIcon aria-hidden="true" className="size-5" />
          </span>
          {rail ? (
            <span className="absolute -end-1 -top-1 flex [--mark-ground:var(--menu-ground)]">
              <Badge count>{open.length}</Badge>
            </span>
          ) : (
            <span className="text-body tabular-nums">{open.length}</span>
          )}
        </TooltipTrigger>
        <TooltipPopup side={rail ? "right" : "top"}>
          <RailTip name={label} />
        </TooltipPopup>
      </Tooltip>
      <PopoverPopup align="end" side={rail ? "right" : "top"} width="md">
        <OpenBrowsersList
          label={label}
          onLeave={() => {
            setShown(false);
            onLeave?.();
          }}
          open={open}
          own={own}
        />
      </PopoverPopup>
    </Popover>
  );
}

function OpenBrowsersList({
  label,
  open,
  own,
  onLeave,
}: {
  readonly label: string;
  readonly open: Open;
  readonly own: string | undefined;
  readonly onLeave: () => void;
}) {
  const now = useNowMs();
  return (
    <div className="grid gap-3" data-zerops-surface="open-browsers">
      <PopoverTitle>{label}</PopoverTitle>
      <ul className="grid gap-2.5">
        {open.map((browser) => (
          <li className="grid" key={browser.id}>
            <span className="flex flex-wrap items-center gap-x-2">
              <Text className="min-w-0 wrap-anywhere" variant="heading">
                {browserTitle(browser.name)}
              </Text>
              {browser.id === own ? <Badge>this one</Badge> : null}
            </span>
            <Text variant="note">
              Opened {agoWords(browser.openedAt, now, { style: "sentence" })}
            </Text>
          </li>
        ))}
      </ul>
      <Button
        className="justify-self-start"
        onClick={onLeave}
        render={<Link to="/settings/browsers" />}
        size="sm"
        variant="secondary"
      >
        All your browsers
      </Button>
    </div>
  );
}
