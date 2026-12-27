import { ExternalLinkIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useTheme } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import { ZEROPS_DOCS_URL } from "~/zerops/zeropsDocs";

import { Button } from "../ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "../ui/dialog";
import { Failure } from "../ui/failure";
import { Loading } from "../ui/loading";
import { tourWord } from "./mateTour.logic";

/** How long the docs have to say their player runs. */
const ANSWER_MS = 10_000;

/**
 * The docs' tour of Mate (`/mate/tour`), played in a frame: the film, its sound and the guides it
 * ends with are the docs' own. Under it stands the person's own next step, for one who may take it.
 */
export function MateTourDialog({
  open,
  onOpenChange,
  onStart,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Starts the person's first project; none for one who may not. */
  readonly onStart?: (() => void) | undefined;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        // As wide as leaves the film's whole height, the title and the foot in the window.
        className="sm:max-w-[min(70rem,max(24rem,calc((100dvh-14.5rem)*5/3)))]"
        placement="center"
        size="sm"
      >
        <DialogHeader>
          <DialogTitle>How Mate works</DialogTitle>
        </DialogHeader>
        <TourFrame last={onStart === undefined} onClose={() => onOpenChange(false)} />
        {onStart === undefined ? null : (
          <DialogFooter variant="bare">
            <Button
              onClick={() => {
                onOpenChange(false);
                onStart();
              }}
            >
              Start your first project
            </Button>
          </DialogFooter>
        )}
      </DialogPopup>
    </Dialog>
  );
}

function TourFrame({
  last,
  onClose,
}: {
  /** Nothing stands under it, so it takes the dialog's lower corners. */
  readonly last: boolean;
  readonly onClose: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<"waiting" | "ready" | "failed">("waiting");
  // The theme it opened in: another address would start the film over.
  const { resolvedTheme } = useTheme();
  const [url] = useState(() => `${ZEROPS_DOCS_URL}/mate/tour?docusaurus-theme=${resolvedTheme}`);
  const frame = useRef<HTMLIFrameElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    // A missing docs page answers 200 with another page, so only its own word says it runs.
    const timer = setTimeout(() => setPhase("failed"), ANSWER_MS);
    const onMessage = (message: MessageEvent<unknown>) => {
      const word = tourWord(message, { url, window: frame.current?.contentWindow ?? null });
      if (word === "close") close.current();
      if (word !== "ready") return;
      clearTimeout(timer);
      setPhase("ready");
    };
    window.addEventListener("message", onMessage);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
  }, [attempt, url]);

  useEffect(() => {
    // Space and the arrows are the player's keys. A hidden frame takes no focus.
    if (phase === "ready") frame.current?.focus();
  }, [phase]);

  return (
    <div className={cn("@container min-h-0", last && "overflow-hidden sm:rounded-b-sheet")}>
      {/* The film's own shape, 5:3 or 6:7 where it is narrow, over its 44 px of controls. */}
      <div className="relative h-[calc(100cqw*7/6+2.75rem)] max-h-full @min-[35rem]:h-[calc(100cqw*3/5+2.75rem)]">
        {phase === "failed" ? (
          <div className="grid h-full place-items-center p-6">
            <Failure
              action={
                <>
                  <Button
                    onClick={() => {
                      setPhase("waiting");
                      setAttempt(attempt + 1);
                    }}
                    size="sm"
                    variant="secondary"
                  >
                    Try again
                  </Button>
                  <Button
                    render={
                      <a
                        href={`${ZEROPS_DOCS_URL}/mate/overview`}
                        rel="noreferrer"
                        target="_blank"
                      />
                    }
                    size="sm"
                    variant="ghost-muted"
                  >
                    Open the documentation
                    <ExternalLinkIcon aria-hidden="true" />
                  </Button>
                </>
              }
              cause="The tour didn't load."
            >
              Our documentation, where it plays from, isn't answering.
            </Failure>
          </div>
        ) : (
          <>
            {phase === "ready" ? null : (
              <Loading className="absolute inset-0" label="The tour" shape="area" />
            )}
            <iframe
              // The player starts with its sound and can fill the screen.
              allow="autoplay; fullscreen"
              className={phase === "ready" ? "size-full" : "invisible size-full"}
              key={attempt}
              ref={frame}
              // Its scripts, its own origin (its files, and the one its messages are checked by), and
              // its guides in new tabs, which are ordinary pages. It may not move this page.
              sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
              src={url}
              title="How Mate works"
            />
          </>
        )}
      </div>
    </div>
  );
}
