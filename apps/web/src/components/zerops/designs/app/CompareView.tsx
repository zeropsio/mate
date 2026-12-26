/**
 * A screen and the page built from it, compared at the same width and scale on the canvas's own
 * ground: side by side, laid over each other with a slider between them, or as their difference,
 * where what matches goes black and what differs shows. Its press asks the Mate to fix the differences, pointing at the screen.
 */
import { composeScreen } from "@t3tools/shared/design/compose";
import type { DesignText, LiveScreen } from "@t3tools/shared/design/model";
import { ChevronLeftIcon } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Separator } from "~/components/ui/separator";
import { Slider } from "~/components/ui/slider";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { Toolbar } from "~/components/ui/toolbar";

import { Tip } from "../canvas/Tip";

import { FramedPage } from "../../mateBrowser/FramedPage";
import { assetUrlOf, composeLibraryOf, designScreens } from "../panel/designFiles";
import type { DesignLibrary } from "../source";
import { useDesignTailwind } from "../panel/designTailwind";
import { useDesignApp } from "./DesignApp";
import { liveAt } from "./livePage.logic";
import { screenNameIn } from "../screenName";

export type CompareMode = "side" | "slider" | "difference";

const MODE_WORDS: Readonly<Record<CompareMode, string>> = {
  side: "Side by side",
  slider: "Slider",
  difference: "Difference",
};

/** The room between the view's edge and the two pictures. */
const EDGE = 24;
/** The room over them: the corner's bar and its air. */
const HEAD = 64;

export function CompareView(props: {
  readonly page: LiveScreen;
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, { readonly url: string }>;
  /** Its design's library, whose components its screen may use. */
  readonly library?: DesignLibrary | null | undefined;
  readonly mode?: CompareMode;
  readonly onClose: () => void;
  /** Asks the Mate to change the page until it matches its screen. */
  readonly onFix: (page: LiveScreen) => void;
}) {
  const app = useDesignApp();
  const [mode, setMode] = useState<CompareMode>(props.mode ?? "side");
  const [split, setSplit] = useState(50);
  const [room, setRoom] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const { page, onClose } = props;
  useEffect(() => {
    if (room === null) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(room);
    return () => observer.disconnect();
  }, [room]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const screenText = page.screen === null ? undefined : props.files.get(page.screen)?.text;
  const tailwind = useDesignTailwind();
  const screen = useMemo(() => {
    if (screenText === undefined || tailwind === null) return null;
    const design = designScreens(props.files);
    return {
      title: page.screen === null ? "" : screenNameIn(props.files, page.screen),
      document: composeScreen({
        text: screenText,
        design: design.page,
        library: composeLibraryOf(props.library),
        assetUrl: assetUrlOf(props.assets),
        tailwind,
        marked: false,
      }).document,
    };
  }, [props.assets, props.files, props.library, screenText, tailwind]);
  const at = app === null ? null : liveAt(app.addresses, app.from, page.service, page.path);

  // Both stand at the page's width, scaled alike to the room: halves of it side by side.
  const columns = mode === "side" ? 2 : 1;
  const scale =
    width === 0 ? 0 : Math.min(1, (width - EDGE * 2 - (columns - 1) * EDGE) / columns / page.width);
  const box = { width: page.width * scale, height: page.height * scale };
  const frame = (child: ReactNode, style?: React.CSSProperties) => (
    <div className="absolute inset-0 overflow-hidden" style={style}>
      <div
        className="flex origin-top-left flex-col"
        style={{ width: page.width, height: page.height, transform: `scale(${String(scale)})` }}
      >
        {child}
      </div>
    </div>
  );
  const screenFrame =
    screen === null ? (
      // Tailwind's script still coming: the room stands empty a moment, as a frame loading does.
      tailwind === null ? null : (
        <EmptyState size="page">The page it was built from is gone.</EmptyState>
      )
    ) : (
      <iframe
        className="flex-1 border-0 bg-background"
        sandbox="allow-scripts"
        srcDoc={screen.document}
        tabIndex={-1}
        title={screen.title}
      />
    );
  const pageFrame =
    at?.kind === "open" ? (
      <FramedPage address={at.address} revision={0} title={page.service} url={at.url} />
    ) : (
      <EmptyState size="page">The page is not running for this conversation now.</EmptyState>
    );
  const name = `${page.service}${page.path === "/" ? "" : page.path}`;

  return (
    <section
      aria-label="Compare"
      className="@container absolute inset-0 z-10 flex flex-col bg-muted [&_svg.lucide]:[stroke-width:1.5]"
      data-canvas-chrome="cover"
    >
      {/* The mode's own bar, in the canvas's corner as every mode's is: the way back first, what
          is compared, how, and its one act. */}
      <div className="absolute top-3 left-3 z-10 max-w-[calc(100%-1.5rem)]">
        <Toolbar aria-label="Compare" className="min-h-9" size="stage">
          <Tip keys="Esc" label="Leave the comparison" side="bottom">
            <Button aria-label="Back to the design" onClick={onClose} size="xs" variant="ghost">
              <ChevronLeftIcon aria-hidden />
              <span className="@max-2xl:hidden">Back to the design</span>
            </Button>
          </Tip>
          <Separator className="mx-1 h-4" orientation="vertical" />
          <span className="min-w-0 px-2 @max-lg:hidden">
            <Text truncate variant="remark">
              {`${screen?.title ?? "Page"} and ${name}`}
            </Text>
          </span>
          <ToggleGroup
            aria-label="How they are compared"
            onValueChange={([value]) => {
              if (value === "side" || value === "slider" || value === "difference") setMode(value);
            }}
            value={[mode]}
          >
            {(Object.keys(MODE_WORDS) as CompareMode[]).map((each) => (
              <Toggle key={each} value={each}>
                {MODE_WORDS[each]}
              </Toggle>
            ))}
          </ToggleGroup>
          <Separator className="mx-1 h-4" orientation="vertical" />
          <Button onClick={() => props.onFix(page)} size="xs" variant="ghost">
            Fix the differences
          </Button>
        </Toolbar>
      </div>
      <div
        className="min-h-0 flex-1 overflow-auto"
        ref={setRoom}
        style={{ padding: EDGE, paddingTop: HEAD }}
      >
        {scale === 0 ? null : mode === "side" ? (
          <div className="mx-auto flex w-fit items-start" style={{ gap: EDGE }}>
            {[
              { label: "Design", child: screenFrame },
              { label: "App", child: pageFrame },
            ].map(({ label, child }) => (
              <div className="flex flex-col gap-2" key={label}>
                <span className="flex h-7 items-center">
                  <Text variant="label">{label}</Text>
                </span>
                <div className="relative ring-1 ring-foreground/10" style={box}>
                  {frame(child)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mx-auto flex w-fit flex-col gap-2">
            {/* The line over the picture keeps its height in every mode: switching moves nothing. */}
            {mode === "slider" ? (
              <div className="flex h-7 items-center gap-3" style={{ width: box.width }}>
                <Text variant="label">Design</Text>
                <Slider
                  aria-label="Where the design gives way to the app"
                  className="flex-1"
                  max={100}
                  min={0}
                  onValueChange={(value) => setSplit(Array.isArray(value) ? value[0]! : value)}
                  value={split}
                />
                <Text variant="label">App</Text>
              </div>
            ) : (
              <span className="flex h-7 items-center">
                <Text variant="label">What differs</Text>
              </span>
            )}
            <div className="relative isolate ring-1 ring-foreground/10" style={box}>
              {frame(pageFrame)}
              {frame(
                screenFrame,
                mode === "slider"
                  ? { clipPath: `inset(0 ${String(100 - split)}% 0 0)` }
                  : { mixBlendMode: "difference" },
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
