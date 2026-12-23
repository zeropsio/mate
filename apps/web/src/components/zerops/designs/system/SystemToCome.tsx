/**
 * What the app's design system still lacks, asked for on its own pages: before any stylesheet
 * gave it the app's look, one press over its Colours page asks the Mate to read that look (and the
 * components with it); once the look stands but no component, one press over its Components page
 * asks for the components. While the Mate writes in the design the same press turns and says so.
 * Inside its page at every zoom it is seen at: its words where the page has room for them, its
 * sign alone (its words a tip) where it does not. Never for one who may only look.
 */
import { designFileKind, THEME_FILE } from "@t3tools/shared/design/format";
import { drawnFrom, systemPageFile } from "@t3tools/shared/design/system";
import { readTokens } from "@t3tools/shared/design/tokens";
import { SparklesIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "~/components/ui/button";
import { Spinner } from "~/components/ui/spinner";

import { useDesignApp } from "../app/DesignApp";
import { soleAppService } from "../app/livePage.logic";
import { useCanvasAsk, useCanvasMate } from "../canvas/canvasAsk";
import { worldBox } from "../canvas/geometry";
import { OnCanvas } from "../canvas/OnCanvas";
import { Tip } from "../canvas/Tip";
import { systemComponentsAsk } from "../code/StartFromApp";
import { useDesignSession, useDesignSessionStore, useScreenBox } from "../designSession";

/** What the system lacks first: its look (asked over Colours), else its components. */
type Lacks = "look" | "components" | null;

const PAGE_OF = { look: systemPageFile("colours"), components: systemPageFile("components") };

export function SystemToCome() {
  const store = useDesignSessionStore();
  const ask = useCanvasAsk();
  const mate = useCanvasMate();
  const app = useDesignApp();
  const service = app === null ? null : soleAppService(app.addresses, app.from);
  const lacks = useDesignSession((s): Lacks => {
    if (!s.mayEdit) return null;
    const components = s.files.get(PAGE_OF.components)?.text;
    if (components === undefined || drawnFrom(components)?.kind !== "components") return null;
    const theme = s.files.get(THEME_FILE)?.text ?? "";
    if (s.manifest.appTheme === null && readTokens(theme).tokens.length === 0) return "look";
    for (const file of s.files.keys()) if (designFileKind(file) === "part") return null;
    return "components";
  });
  const writing = useDesignSession((s) => s.hands.length > 0);
  const box = useScreenBox(lacks === null ? null : PAGE_OF[lacks]);
  // Asked here: busy from the press until the Mate's hands have been in the design and left it.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return;
    let seen = store.getState().hands.length > 0;
    return store.subscribe((state) => {
      if (state.hands.length > 0) seen = true;
      else if (seen) setAsked(false);
    });
  }, [asked, store]);
  if (lacks === null || box === null || ask === undefined) return null;
  const busy = asked || writing;
  const words =
    lacks === "look"
      ? `Ask ${mate} to read the app's look`
      : `Ask ${mate} for the app's components`;
  const doing = lacks === "look" ? `${mate} reads the app's look` : `${mate} brings them in`;
  const press = async () => {
    setAsked(true);
    ask(await systemComponentsAsk(store, service), { send: true });
  };
  return (
    <OnCanvas>
      {/* The page's own width decides: a container as wide as the page is drawn. */}
      <div
        className="@container absolute top-0 left-0 grid place-items-center *:pointer-events-auto"
        style={worldBox(box)}
      >
        <span className="hidden @min-[22rem]:contents">
          <Button data-canvas-chrome disabled={busy} onClick={() => void press()} variant="primary">
            {/* Both words hold one place, the wider sets it: the press never changes its size. */}
            <span className="grid">
              <span className={`[grid-area:1/1] ${busy ? "invisible" : ""}`}>{words}</span>
              <span
                className={`flex items-center justify-center gap-2 [grid-area:1/1] ${busy ? "" : "invisible"}`}
              >
                <Spinner size="md" />
                {doing}
              </span>
            </span>
          </Button>
        </span>
        <span className="contents @min-[22rem]:hidden">
          <Tip label={busy ? doing : words}>
            <Button
              aria-label={busy ? doing : words}
              data-canvas-chrome
              disabled={busy}
              onClick={() => void press()}
              size="icon-md"
              variant="primary"
            >
              {busy ? <Spinner size="md" /> : <SparklesIcon aria-hidden />}
            </Button>
          </Tip>
        </span>
      </div>
    </OnCanvas>
  );
}
