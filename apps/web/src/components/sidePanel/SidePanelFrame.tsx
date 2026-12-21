/**
 * The side panel's frame: one head over one page. The head names what the panel is about — the
 * version heading it (`SubjectMenu`) over the strip of its fixed places, or, on a visit, the way
 * back over the visit's title and its one action — with Maximise and Close at its end. The places
 * are words that are never closed, added or folded; the arrows move between them. A page draws no
 * head of its own.
 */
import { MOTION } from "@t3tools/shared/brand";
import { ChevronLeftIcon, Maximize2Icon, Minimize2Icon, XIcon } from "lucide-react";
import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";

import { isElectron } from "~/env";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cn } from "~/lib/utils";
import { COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS } from "~/workspaceTitlebar";

import { PreviewPanelShell, type PreviewPanelMode } from "../RightPanelShell";
import { PageEdgeHost } from "../RightPanelPage";
import { Button } from "../ui/button";
import { Tab, TabPress, TabRow } from "../ui/tab-strip";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  PANEL_PLACE_WORDS,
  placeBeside,
  sidePanelPlaces,
  VISIT_WORDS,
  type PanelPlace,
  type PanelVisit,
} from "./sidePanel.logic";

const FRAME_WORDS = {
  close: "Close the panel",
  maximize: "Make it bigger",
  restore: "Make it smaller",
  places: (mate: string | undefined) => (mate === undefined ? "Panel" : `${mate}'s panel`),
} as const;

/** What the head shows: the places under the subject, or a visit's way back and title. */
export type FrameHead =
  | {
      readonly kind: "places";
      /**
       * The version heading it (`SubjectMenu`); none for a panel with no app, a Chief's, whose
       * places are its own (`sidePanelPlaces`).
       */
      readonly subject: ReactNode | null;
      readonly place: PanelPlace;
      /** A count after a place's word (Changes', a `TabCount`), where its owner holds one. */
      readonly counts?: Partial<Record<PanelPlace, ReactNode>>;
      /**
       * Whose the shown place is, at the strip's end, where it is not the version's: the Mate's
       * database and its computer serve every one of its versions.
       */
      readonly whose?: string | undefined;
      readonly onPlace: (place: PanelPlace) => void;
    }
  | {
      readonly kind: "visit";
      readonly visit: PanelVisit;
      /** Where its way back goes, in words: the place's version, the visit before it, the chat. */
      readonly backTo: string;
      readonly onBack: () => void;
    };

/** The head's end: Maximise where the panel stands beside the chat, then Close. */
export interface FrameControls {
  readonly maximized: boolean;
  /** None where the panel cannot be made bigger (a sheet over the page). */
  readonly onToggleMaximized?: (() => void) | undefined;
  readonly onClose: () => void;
}

function HeadControls({ controls }: { readonly controls: FrameControls }) {
  const maximize = controls.maximized ? FRAME_WORDS.restore : FRAME_WORDS.maximize;
  return (
    <div className="flex shrink-0 items-center gap-0.5 [-webkit-app-region:no-drag]">
      {controls.onToggleMaximized === undefined ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={maximize}
                aria-pressed={controls.maximized}
                className="max-sm:hidden"
                onClick={controls.onToggleMaximized}
                size="icon-sm"
                variant="ghost"
              />
            }
          >
            {controls.maximized ? <Minimize2Icon /> : <Maximize2Icon />}
          </TooltipTrigger>
          <TooltipPopup side="bottom">{maximize}</TooltipPopup>
        </Tooltip>
      )}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={FRAME_WORDS.close}
              data-panel-close=""
              onClick={controls.onClose}
              size="icon-sm"
              variant="ghost"
            />
          }
        >
          <XIcon />
        </TooltipTrigger>
        <TooltipPopup side="bottom">{FRAME_WORDS.close}</TooltipPopup>
      </Tooltip>
    </div>
  );
}

/** The fixed places, one tab each; ← and → move between them and show the one they reach. */
function PlacesRow({
  head,
  label,
}: {
  readonly head: Extract<FrameHead, { kind: "places" }>;
  readonly label: string;
}) {
  const row = useRef<HTMLDivElement | null>(null);
  const places = sidePanelPlaces(head.subject === null);
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const next = placeBeside(places, head.place, event.key === "ArrowRight" ? 1 : -1);
    head.onPlace(next);
    row.current?.querySelector<HTMLElement>(`[data-panel-place="${next}"]`)?.focus();
  };
  return (
    <TabRow
      aria-label={label}
      className="min-w-0 max-sm:flex-1 max-sm:justify-between"
      onKeyDown={onKeyDown}
      ref={row}
      role="tablist"
    >
      {places.map((place) => {
        const active = place === head.place;
        const count = head.counts?.[place];
        return (
          <Tab active={active} key={place} size="md" tabId={place}>
            <TabPress
              aria-controls="side-panel-page"
              aria-pressed={undefined}
              aria-selected={active}
              data-panel-place={place}
              id={`side-panel-place-${place}`}
              onClick={() => head.onPlace(place)}
              role="tab"
              tabIndex={active ? 0 : -1}
            >
              {PANEL_PLACE_WORDS[place]}
              {count}
            </TabPress>
          </Tab>
        );
      })}
    </TabRow>
  );
}

/**
 * A page that changes slides in a few pixels from the side it comes from and fades, as the strip's
 * line moves; transforms and opacity only, none under reduced motion.
 */
function usePageArrival(key: string, direction: 1 | -1) {
  const page = useRef<HTMLDivElement | null>(null);
  const last = useRef(key);
  useLayoutEffect(() => {
    if (last.current === key) return;
    last.current = key;
    const element = page.current;
    if (element === null || prefersReducedMotion()) return;
    const arrival = element.animate(
      [
        { opacity: 0, transform: `translateX(${String(direction * 12)}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: MOTION.duration.base, easing: MOTION.easing.out },
    );
    return () => arrival.cancel();
  }, [direction, key]);
  return page;
}

export function SidePanelFrame({
  mode,
  maximized = false,
  widthStorageKey,
  defaultWidth,
  inert = false,
  head,
  controls,
  edgeControls,
  mate,
  pageKey,
  pageDirection = 1,
  children,
}: {
  readonly mode: PreviewPanelMode;
  readonly maximized?: boolean;
  /** Where this conversation keeps the panel's width, once the person drags it. */
  readonly widthStorageKey?: string | undefined;
  readonly defaultWidth?: number | undefined;
  /** A panel standing in for one on its way: seen in its place, never reached. */
  readonly inert?: boolean;
  readonly head: FrameHead;
  /** Maximise and Close; none where the page's own title bar draws them over the head's end. */
  readonly controls?: FrameControls | undefined;
  /** What stands at the head's end in place of its own controls (a sheet's toggles). */
  readonly edgeControls?: ReactNode;
  /** The Mate's name, for the strip's name to a screen reader. */
  readonly mate?: string | undefined;
  /** Which page shows: a new key slides the page in. */
  readonly pageKey: string;
  /** The side it comes from: forward along the strip or into a visit, or back. */
  readonly pageDirection?: 1 | -1;
  readonly children: ReactNode;
}) {
  const ownsDesktopTitleBar = isElectron && mode === "inline";
  const [edge, setEdge] = useState<HTMLElement | null>(null);
  const page = usePageArrival(pageKey, pageDirection);
  const end =
    controls === undefined ? (
      // The conversation's own title bar controls stand over this end: the head keeps clear of them.
      <div className={cn("shrink-0", edgeControls === undefined && mode === "inline" && "w-24")}>
        {edgeControls}
      </div>
    ) : (
      <HeadControls controls={controls} />
    );
  const top = cn(
    "flex h-[var(--workspace-topbar-height)] min-h-[var(--workspace-topbar-height)] shrink-0 items-center gap-2 ps-3 pe-3",
    // Where Windows draws its own controls over the bar, the bar stops short of them.
    ownsDesktopTitleBar && "wco:me-[calc(var(--workspace-native-controls-inset)+6rem)] wco:pe-0",
    mode === "inline" && maximized && COLLAPSED_SIDEBAR_TITLEBAR_INSET_CLASS,
  );
  const placesLabel = FRAME_WORDS.places(mate);
  return (
    <PreviewPanelShell
      {...(defaultWidth === undefined ? {} : { defaultWidth })}
      {...(widthStorageKey === undefined ? {} : { widthStorageKey })}
      inert={inert}
      maximized={maximized}
      mode={mode}
    >
      <div className="flex shrink-0 flex-col border-b border-rule" data-side-panel-head={head.kind}>
        {head.kind === "visit" ? (
          <>
            <div className={top}>
              <Button
                aria-label={`Back to ${head.backTo}`}
                className="-ms-1.5 min-w-0"
                data-panel-back=""
                onClick={head.onBack}
                size="sm"
                variant="ghost-muted"
              >
                <ChevronLeftIcon />
                <span className="truncate">{head.backTo}</span>
              </Button>
              <span className="flex-1" />
              {end}
            </div>
            <div className="flex h-11 items-start gap-3 px-5">
              <Text
                className="min-w-0 flex-1 truncate"
                id="side-panel-visit-title"
                render={<h2 />}
                variant="title"
              >
                {VISIT_WORDS[head.visit]}
              </Text>
              {/* The visit's one action (`RightPanelPageEdge`). */}
              <span className="flex shrink-0 items-center" ref={setEdge} />
            </div>
          </>
        ) : head.subject === null ? (
          <div className={top}>
            <PlacesRow head={head} label={placesLabel} />
            <span className="flex-1" />
            <span className="flex shrink-0 items-center" ref={setEdge} />
            {end}
          </div>
        ) : (
          <>
            <div className={top}>
              <div className="flex min-w-0 flex-1 items-center">{head.subject}</div>
              {end}
            </div>
            <div className="flex h-11 items-start gap-3 ps-3 pe-3">
              <PlacesRow head={head} label={placesLabel} />
              <span className="flex-1 max-sm:hidden" />
              {head.whose === undefined ? null : (
                <Text
                  className="mt-1.5 shrink-0 max-sm:hidden"
                  data-panel-whose=""
                  render={<span />}
                  variant="meta"
                >
                  {head.whose}
                </Text>
              )}
              {/* A place's own action, until its page's bar holds it (`RightPanelPageEdge`). */}
              <span className="-mt-0.5 flex shrink-0 items-center" ref={setEdge} />
            </div>
          </>
        )}
      </div>
      <PageEdgeHost edge={edge}>
        <div
          aria-labelledby={
            head.kind === "places" ? `side-panel-place-${head.place}` : "side-panel-visit-title"
          }
          className="relative flex min-h-0 min-w-0 flex-1 flex-col"
          data-side-panel-page={pageKey}
          id="side-panel-page"
          ref={page}
          role={head.kind === "places" ? "tabpanel" : "region"}
        >
          {children}
        </div>
      </PageEdgeHost>
    </PreviewPanelShell>
  );
}
