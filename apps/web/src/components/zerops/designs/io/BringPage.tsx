/**
 * Bring in a page: a page of the web, at an address the person gives (or pasted), read by the
 * Mate's own browser at a screen's width and written as a new screen in the design's words; the
 * whole page or only the element a selector names. The press waits with its spinner and ends
 * honestly: the new screen shown, or why not, and the dialog stays to try again.
 */
import { useState, useSyncExternalStore } from "react";

import { MANIFEST_FILE, readManifest, SCREEN_GAP } from "@t3tools/shared/design/format";
import type { Box } from "@t3tools/shared/design/model";
import { failureWords } from "@t3tools/shared/failureWords";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Text } from "~/components/ui/text";

import { addLivePage } from "../app/AddLivePage";
import { useDesignApp } from "../app/DesignApp";
import { liveSizeOf, typedPlace } from "../app/livePage.logic";
import type { CanvasAct } from "../canvas/canvasActs";
import {
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  type DesignSession,
  type DesignSessionStore,
} from "../designSession";
import { ChoiceSelect } from "../inspector/InspectorParts";

/** What the dialog opens with (an address, and after a refusal what was asked and why); null while closed. */
type Opened = {
  readonly url: string;
  readonly width?: (typeof WIDTHS)[number]["value"];
  readonly selector?: string;
  readonly refusal?: string;
};
let opened: Opened | null = null;
const listeners = new Set<() => void>();
const watch = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const openBringPage = (url = "") => reopenBringPage({ url });
const reopenBringPage = (state: Opened) => {
  opened = state;
  for (const listener of listeners) listener();
};

/** An address as typed (`news.ycombinator.com`) made whole: https unless it says its own scheme. */
const wholeAddress = (typed: string) => {
  const trimmed = typed.trim();
  return /^[a-z][a-z\d+.-]*:\/\//iu.test(trimmed)
    ? trimmed
    : `https://${trimmed.replace(/^\/+/u, "")}`;
};
const hostOf = (address: string) => {
  try {
    return new URL(address).hostname.replace(/^www\./u, "");
  } catch {
    return address;
  }
};
const closeBringPage = () => {
  opened = null;
  for (const listener of listeners) listener();
};

const WIDTHS = [
  { value: "1440", label: "Desktop, 1440" },
  { value: "1280", label: "Laptop, 1280" },
  { value: "768", label: "Tablet, 768" },
  { value: "390", label: "Phone, 390" },
] as const;

/** How long the new screen is waited for in the design's own stream before it is selected anyway. */
const ARRIVAL_MS = 10_000;

/**
 * A page brought in, once the design's stream brings its file: beside the page of the app it came
 * from (`beside`, where that room is free), and, if the person has not gone on since `asked` (the
 * view and the selection as they stood at the press), chosen and brought into sight, never flown
 * to. Gone on, nothing moves: it stands there, said by the notice.
 */
export function showWhenArrived(
  store: DesignSessionStore,
  file: string,
  asked: Pick<DesignSession, "view" | "selection">,
  beside?: Box,
) {
  const show = () => {
    const state = store.getState();
    if (
      beside !== undefined &&
      readManifest(state.files.get(MANIFEST_FILE)?.text ?? null).places[file] === undefined
    ) {
      const own = screenBox(state, file);
      const at = { x: beside.x + beside.width + SCREEN_GAP, y: beside.y };
      const room = own === null ? null : { ...at, width: own.width, height: own.height };
      const overlaps = (box: Box) =>
        room !== null &&
        box.x < room.x + room.width &&
        room.x < box.x + box.width &&
        box.y < room.y + room.height &&
        room.y < box.y + box.height;
      const taken = [
        ...state.screens
          .filter((each) => each !== file)
          .flatMap((each) => screenBox(state, each) ?? []),
        ...state.livePlaces.values(),
      ];
      if (room !== null && !taken.some(overlaps)) state.placeScreens(new Map([[file, at]]));
    }
    const now = store.getState();
    if (now.view !== asked.view || now.selection !== asked.selection) return;
    now.select({ kind: "screens", screens: [file] });
    const box = screenBox(store.getState(), file);
    if (box) store.getState().see([box]);
  };
  if (store.getState().files.has(file)) {
    show();
    return;
  }
  const stop = store.subscribe((session) => {
    if (!session.files.has(file)) return;
    stop();
    clearTimeout(timer);
    show();
  });
  const timer = setTimeout(stop, ARRIVAL_MS);
}

export const BRING_PAGE_ACT: CanvasAct = {
  id: "bring-page",
  name: "Bring in a page",
  group: "Edit",
  keys: null,
  can: (session) => session.mayEdit && session.pagesOffered,
  run: () => openBringPage(),
};

export function BringPage() {
  const state = useSyncExternalStore(watch, () => opened);
  const offered = useDesignSession((s) => s.pagesOffered);
  if (state === null || !offered) return null;
  return <BringPageDialog initial={state} key={`${state.url}|${state.refusal ?? ""}`} />;
}

function BringPageDialog({ initial }: { readonly initial: Opened }) {
  const store = useDesignSessionStore();
  const app = useDesignApp();
  const [url, setUrl] = useState(initial.url);
  const [width, setWidth] = useState<(typeof WIDTHS)[number]["value"]>(initial.width ?? "1440");
  const [selector, setSelector] = useState(initial.selector ?? "");
  const refusal = initial.refusal ?? null;

  // The dialog closes at once and the canvas stays the person's: the page arrives as a new
  // screen, said while it is read; a refusal opens the dialog again with what was asked.
  const bring = () => {
    const address = wholeAddress(url);
    const asked = { url, width, selector };
    const pressed = store.getState();
    closeBringPage();
    const work = store.getState().bringPage({
      url: address,
      width: Number(width),
      ...(selector.trim() === "" ? {} : { selector: selector.trim() }),
    });
    store.getState().sayWhile(`Reading ${hostOf(address)} in the Mate's browser`, work);
    work.then(
      (answer) => {
        if (answer._tag === "refused") {
          reopenBringPage({ ...asked, refusal: answer.message });
          return;
        }
        showWhenArrived(store, answer.file, pressed);
        const notes = [
          ...(answer.picturesLeft > 0
            ? [
                `${countWords(answer.picturesLeft, "picture")} ${oneOrMany(answer.picturesLeft, "shows", "show")} from the page's site`,
              ]
            : []),
          ...(answer.cut
            ? ["the page was longer than a screen takes, so its end was left out"]
            : []),
        ];
        // A face that could not come is said on a line of its own: the words look different.
        const faces =
          answer.facesLeft.length > 0
            ? `\n${listWords(answer.facesLeft)} could not come along: ${oneOrMany(answer.facesLeft.length, "its", "their")} words show in the page's next font.`
            : "";
        store
          .getState()
          .say(
            `${notes.length > 0 ? `The page came in; ${listWords(notes)}.` : "The page came in."}${faces}`,
          );
      },
      (error: unknown) =>
        reopenBringPage({
          ...asked,
          refusal: failureWords(error, "The page could not be brought in."),
        }),
    );
  };

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) closeBringPage();
      }}
      open
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Bring in a page</DialogTitle>
          <DialogDescription>
            The Mate opens it in its own browser and draws it as a new screen, words and layout as
            they are.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <form
            className="flex flex-col gap-4"
            id="bring-page"
            onSubmit={(event) => {
              event.preventDefault();
              if (url.trim() !== "") bring();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bring-page-address">Address</Label>
              <Input
                autoFocus
                id="bring-page-address"
                onChange={(event) => setUrl(event.target.value)}
                inputMode="url"
                placeholder="news.ycombinator.com"
                spellCheck={false}
                type="text"
                value={url}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Width</Label>
              <ChoiceSelect choices={WIDTHS} name="Width" onChoose={setWidth} value={width} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bring-page-only">Only one element (optional)</Label>
              <Input
                id="bring-page-only"
                onChange={(event) => setSelector(event.target.value)}
                placeholder="#pricing, .hero, header"
                value={selector}
              />
            </div>
            {refusal !== null ? (
              <Text render={<p />} role="alert" variant="error">
                {refusal}
              </Text>
            ) : null}
          </form>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button onClick={closeBringPage} type="button" variant="secondary">
            Cancel
          </Button>
          {/* The page itself on the canvas, live, beside the screens: where the canvas has an app. */}
          {app === null ? null : (
            <Button
              disabled={typedPlace(wholeAddress(url), null, null)?.kind !== "web"}
              onClick={() => {
                const place = typedPlace(wholeAddress(url), null, null);
                if (place?.kind !== "web") return;
                addLivePage(store, { url: place.url, size: liveSizeOf({ width: Number(width) }) });
                closeBringPage();
              }}
              type="button"
              variant="secondary"
            >
              Show it
            </Button>
          )}
          <Button disabled={url.trim() === ""} form="bring-page" type="submit">
            Bring in
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
