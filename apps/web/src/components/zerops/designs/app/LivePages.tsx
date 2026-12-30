/**
 * The pages on the canvas, as `design.json`'s `live` names them: a page of the running app, a frame
 * of the copy this conversation works in under the screen it was built from, or a page of any other
 * site by its address; each at the width it is tried at. A page is a look until it is used: a
 * double press (or Use the page) lets presses and scrolling into it, and Done or a press elsewhere
 * gives them back to the canvas (Escape too while the keys are not in the page itself). Its head
 * holds its address line (any address, typed again at any time), back and forward through the
 * addresses typed there, reload, widths, the browser tab, and Compare or Draw as screen. Those tools
 * show only while the pointer is over the page or after a press on it; otherwise the page wears its
 * name alone, as a screen does. It is pulled by its head, its address too.
 */
import type { LiveScreen } from "@t3tools/shared/design/model";
import { agoWords } from "@t3tools/shared/timeWords";
import { boxAt, type ElementBox } from "@t3tools/shared/design/io/elementBoxes";
import { failureWords } from "@t3tools/shared/failureWords";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CameraIcon,
  DownloadIcon,
  EllipsisIcon,
  GlobeIcon,
  MonitorIcon,
  MessageSquareIcon,
  MousePointerClickIcon,
  SquareDashedMousePointerIcon,
  RotateCwIcon,
  SmartphoneIcon,
  TabletIcon,
  XIcon,
} from "lucide-react";
import { memo, useEffect, useId, useRef, useState, type PointerEvent } from "react";

import { useNowMs } from "~/zerops/useNowMs";
import { useFrameRefusal } from "~/zerops/useFrameRefusal";

import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { Input } from "~/components/ui/input";
import { Menu, MenuItem, MenuItemText, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";

import { FramedPage } from "../../mateBrowser/FramedPage";
import { AppClosedView, PreviewWake } from "../../mateBrowser/PreviewWake";
import { pageAboutAsk } from "../asks";
import { worldPoint } from "../canvas/geometry";
import { OnCanvas } from "../canvas/OnCanvas";
import { newScreenAt } from "../canvas/screenCopies";
import { NOTHING_SELECTED, useDesignSession, useDesignSessionStore } from "../designSession";
import { showWhenArrived } from "../io/BringPage";
import { usePictureBoxes } from "./pictureBoxes";
import { useDesignApp, type DesignApp } from "./DesignApp";
import {
  LIVE_SIZES,
  liveAt,
  liveCopyWords,
  liveSizeOf,
  serviceOf,
  typedPlace,
  webPageWords,
  type LiveSize,
} from "./livePage.logic";

const SIZE_ICONS = { desktop: MonitorIcon, tablet: TabletIcon, phone: SmartphoneIcon } as const;
const SIZE_WORDS = { desktop: "Desktop", tablet: "Tablet", phone: "Phone" } as const;
/** How far a press on the address goes before it pulls the page instead of typing in it. */
const ADDRESS_SLOP = 4;

export const LivePages = memo(function LivePages() {
  const app = useDesignApp();
  const pages = useDesignSession((s) => s.manifest.live);
  if (app === null) return null;
  return (
    <>
      {pages.map((page) => (
        <LivePage app={app} key={page.id} page={page} />
      ))}
    </>
  );
});

/** Whether a pointer stands over any of the elements. */
const within = (event: globalThis.MouseEvent, elements: ReadonlyArray<Element | null>) =>
  elements.some((element) => {
    const rect = element?.getBoundingClientRect();
    return (
      rect !== undefined &&
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    );
  });

function LivePage({ app, page }: { readonly app: DesignApp; readonly page: LiveScreen }) {
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const changeManifest = useDesignSession((s) => s.changeManifest);
  const store = useDesignSessionStore();
  const [revision, setRevision] = useState(0);
  // A link inside the page went on from its address: said in the head, with the way back. Kept by
  // the frame it happened in: another address typed, or a reload, starts clean.
  const [wentFrom, setWentFrom] = useState<string | null>(null);
  const backHome = () => setRevision((count) => count + 1);
  const [by, setBy] = useState<{ x: number; y: number } | null>(null);
  /** A press on the head: `held` once it pulls the page (at once, or past a few pixels on the address). */
  const dragged = useRef<{ x: number; y: number; zoom: number; held: boolean } | null>(null);
  const shell = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [picked, setPicked] = useState(false);
  // Used: presses and scrolling go into the page instead of to the canvas.
  const [used, setUsed] = useState(false);
  // Pointing at the page's picture picks one of its elements, for Bring this in and Ask about this.
  const [pointing, setPointing] = useState(false);
  const [element, setElement] = useState<ElementBox | null>(null);
  const [working, setWorking] = useState<"taking" | "bringing" | null>(null);
  const offered = useDesignSession((s) => s.pagesOffered);
  const placed = useDesignSession((s) => s.livePlaces.get(page.id)) ?? page;
  const box = by === null ? placed : { ...placed, x: placed.x + by.x, y: placed.y + by.y };
  const at = page.url === null ? liveAt(app.addresses, app.from, page.service, page.path) : null;
  const url = page.url ?? (at?.kind === "open" ? at.url : null);
  const frameKey = `${url ?? ""}:${String(revision)}`;
  const wentOn = wentFrom === frameKey;
  const size = liveSizeOf(page);
  const name =
    page.title ??
    (page.url === null
      ? `${page.service}${page.path === "/" ? "" : page.path}`
      : webPageWords(page.url));
  // The page's frame takes no pointer while it is a look (the canvas's own hands pass over it), so
  // the page reads where the pointer is from the window: over the page or its head, where it was
  // pressed, and a double press on the page itself.
  const usable = url !== null;
  useEffect(() => {
    const onMove = (event: globalThis.PointerEvent) =>
      setNear(within(event, [shell.current, head.current]));
    const onDown = (event: globalThis.PointerEvent) => {
      // A press in a menu the head opened is the head's: its tools stay until the item is done.
      if ((event.target as Element | null)?.closest?.("[data-slot=menu-popup]")) return;
      const inside = within(event, [shell.current, head.current]);
      setPicked(inside);
      if (!inside) setUsed(false);
      // Pressed, the app's page is what the person is on: nothing else stays chosen, so the
      // properties and Export never speak of a page left behind.
      if (inside && store.getState().selection.kind !== "none") {
        store.getState().select(NOTHING_SELECTED);
      }
    };
    const onDouble = (event: globalThis.MouseEvent) => {
      if (usable && within(event, [shell.current])) setUsed(true);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setUsed(false);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { capture: true });
    window.addEventListener("dblclick", onDouble, { capture: true });
    window.addEventListener("keydown", onKey, { capture: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("dblclick", onDouble, { capture: true });
      window.removeEventListener("keydown", onKey, { capture: true });
    };
  }, [store, usable]);
  const active = near || picked || used || pointing || by !== null;
  // A site that refuses to be framed, as its Mate answers: its picture stands in for it.
  // One that answers with no page, or not at all, stands as our own calm state, never its server's
  // error page; until its Mate has answered, the page loads unseen.
  const { refusal, failing, checking } = useFrameRefusal(
    at?.kind === "open" ? at.address : undefined,
    url ?? undefined,
    revision,
    page.url === null ? undefined : app.environmentId,
  );
  const picture = page.picture !== null && page.picture.url === url ? page.picture : null;
  const pictureAddress = useDesignSession((s) =>
    picture === null ? null : s.assetUrl(picture.file),
  );
  const shown = refusal !== undefined || pointing ? "picture" : "live";
  const whyId = useId();
  const now = useNowMs(picture !== null);

  /** A picture of the page by the Mate's own browser, kept as the page's; `beside` puts it on the canvas too. */
  const take = async (beside: boolean) => {
    if (url === null || working !== null) return null;
    setWorking("taking");
    try {
      const answer = await store
        .getState()
        .takePicture({ url, width: page.width, name: `Picture of ${name}` });
      if (answer._tag === "refused") {
        store.getState().say(answer.message);
        return null;
      }
      const taken = { file: answer.file, url, at: new Date().toISOString() };
      change({ picture: taken });
      if (beside) {
        const height = Math.round((answer.height * page.width) / answer.width);
        newScreenAt(
          store,
          { x: placed.x + placed.width + 120, y: placed.y, width: page.width, height },
          {
            title: `Picture of ${name}`,
            body: `<img src="${answer.file}" alt="${escapeAttribute(name)}" class="block w-full" />`,
          },
        );
      }
      return taken;
    } catch (error) {
      store.getState().say(failureWords(error, "The picture could not be taken."));
      return null;
    } finally {
      setWorking(null);
    }
  };
  const point = async () => {
    if (pointing) {
      setPointing(false);
      return;
    }
    if (picture === null && (await take(false)) === null) return;
    setPointing(true);
  };
  const bring = async () => {
    if (url === null || working !== null) return;
    setWorking("bringing");
    const pressed = store.getState();
    try {
      const answer = await store.getState().bringPage({
        url,
        width: page.width,
        ...(element === null ? {} : { selector: element.selector }),
        // The page comes as it stands here: its frame takes the canvas's colour scheme (4.9).
        ...(shownDark() ? { dark: true as const } : {}),
      });
      if (answer._tag === "refused") {
        store.getState().say(answer.message);
        return;
      }
      showWhenArrived(store, answer.file, pressed, box);
      store.getState().say("The page came in.");
    } catch (error) {
      store.getState().say(failureWords(error, "The page could not be brought in."));
    } finally {
      setWorking(null);
    }
  };
  const ask = () => {
    if (url === null) return;
    app.askAbout(
      pageAboutAsk({ name, url, width: page.width, picture: picture?.file ?? null, element }),
    );
  };

  const change = (next: Partial<LiveScreen>) =>
    changeManifest((manifest) => ({
      ...manifest,
      live: manifest.live.map((each) => (each.id === page.id ? { ...each, ...next } : each)),
    }));

  // The addresses typed in its line, this visit: back and forward go only through these, the
  // pages a site's own links lead to being out of the canvas's sight.
  const [trail, setTrail] = useState<{ readonly list: ReadonlyArray<string>; readonly at: number }>(
    () => ({ list: url === null ? [] : [url], at: 0 }),
  );
  const appOrigin = at?.kind === "open" ? new URL(at.url).origin : null;
  const goTo = (address: string) => {
    const place = typedPlace(address, url, appOrigin);
    if (place === null) return false;
    if (place.kind === "path") change({ path: place.path, url: null });
    else change({ url: place.url, service: "", path: "" });
    return true;
  };
  const type = (text: string) => {
    const place = typedPlace(text, url, appOrigin);
    if (place === null || !goTo(text)) return false;
    const href =
      place.kind === "web" ? place.url : new URL(place.path, appOrigin ?? undefined).href;
    setTrail((now) => ({ list: [...now.list.slice(0, now.at + 1), href], at: now.at + 1 }));
    return true;
  };
  const step = (by: -1 | 1) => {
    const next = trail.list[trail.at + by];
    if (next === undefined) return;
    goTo(next);
    setTrail((now) => ({ ...now, at: now.at + by }));
  };

  // An unpaired page moves by its head, and then stands at a place of its own; one built from a
  // screen stands at its right.
  const movable = mayEdit && page.screen === null;
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!movable || event.button !== 0) return;
    // A press in its menu reaches the head through React's portal too: it is the item's, never a
    // drag of the page (the head would take the pointer, and the item its release).
    if (!event.currentTarget.contains(event.target as Node)) return;
    if ((event.target as Element).closest("button, a")) return;
    // The address stands in the name's place: a press there that goes on pulls the page, as the
    // name would; one that stays is the address's, to type in.
    const address = (event.target as Element).closest("input");
    // Written in already: a pull there chooses its words.
    if (address !== null && address === document.activeElement) return;
    const onAddress = address !== null;
    if (!onAddress) event.currentTarget.setPointerCapture(event.pointerId);
    dragged.current = {
      x: event.clientX,
      y: event.clientY,
      zoom: store.getState().view.zoom,
      held: !onAddress,
    };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const from = dragged.current;
    if (from === null) return;
    if (!from.held) {
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) < ADDRESS_SLOP) return;
      from.held = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    }
    setBy({ x: (event.clientX - from.x) / from.zoom, y: (event.clientY - from.y) / from.zoom });
  };
  const onPointerUp = () => {
    dragged.current = null;
    if (by === null) return;
    setBy(null);
    if (by.x !== 0 || by.y !== 0)
      change({ x: Math.round(placed.x + by.x), y: Math.round(placed.y + by.y), placed: true });
  };

  const canTake = mayEdit && offered && url !== null;
  const pickPress = !canTake ? null : (
    <Button
      aria-pressed={pointing}
      disabled={working !== null && !pointing}
      onClick={() => void point()}
      size="2xs"
      variant={pointing ? "secondary" : "ghost"}
    >
      <SquareDashedMousePointerIcon />
      {pointing ? "Done picking" : "Pick an element"}
    </Button>
  );
  const bringPress = !canTake ? null : (
    <Button disabled={working !== null} onClick={() => void bring()} size="2xs" variant="ghost">
      {working === "bringing" ? <Spinner /> : <DownloadIcon />}
      Bring this in
    </Button>
  );
  const askPress =
    url === null ? null : (
      <Button onClick={ask} size="2xs" variant="ghost">
        <MessageSquareIcon />
        Ask about this
      </Button>
    );
  // The page in its frame: of another site by its address, else at its own address.
  const framed =
    page.url !== null ? (
      <FramedPage
        address={undefined}
        asker={app.environmentId}
        onWentOn={() => setWentFrom(frameKey)}
        revision={revision}
        title={name}
        url={page.url}
      />
    ) : at?.kind === "open" ? (
      <FramedPage
        address={at.address}
        onWentOn={() => setWentFrom(frameKey)}
        revision={revision}
        title={name}
        url={at.url}
      />
    ) : null;
  const refusedWhy =
    refusal === undefined
      ? null
      : `It answers with “${refusal}”, which keeps it out of other sites' pages.`;
  // Everything else the page offers, one press away and named where the person looks.
  const more = (
    <Menu>
      <MenuTrigger
        render={<Button aria-label={`More for ${name}`} size="icon-xs" variant="ghost" />}
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end">
        {url === null ? null : shown === "picture" ? (
          <MenuItem
            aria-describedby={refusedWhy === null ? undefined : whyId}
            render={<a href={url} rel="noreferrer" target="_blank" />}
          >
            {refusedWhy === null ? (
              "Open in a new tab"
            ) : (
              <MenuItemText
                description={refusedWhy}
                descriptionId={whyId}
                label="Open in a new tab — it can't be shown live here"
              />
            )}
          </MenuItem>
        ) : (
          <MenuItem onClick={() => app.openSite(url)}>Sign in in a tab</MenuItem>
        )}
        {url === null ? null : <MenuItem onClick={ask}>Ask about this</MenuItem>}
        {!canTake ? null : (
          <MenuItem disabled={working !== null} onClick={() => void take(true)}>
            Take a picture beside it
          </MenuItem>
        )}
        {!canTake || shown === "picture" ? null : (
          <MenuItem onClick={() => void point()}>Pick an element</MenuItem>
        )}
        {!canTake || shown === "picture" ? null : (
          <MenuItem disabled={working !== null} onClick={() => void bring()}>
            Bring this in
          </MenuItem>
        )}
        {page.url !== null ? null : page.screen === null ? (
          <MenuItem onClick={() => app.drawAsScreen(page)}>Draw on the canvas</MenuItem>
        ) : (
          <MenuItem onClick={() => app.compare(page)}>Compare with its design</MenuItem>
        )}
        {!mayEdit ? null : (
          <MenuItem
            onClick={() =>
              changeManifest((manifest) => ({
                ...manifest,
                live: manifest.live.filter((each) => each.id !== page.id),
              }))
            }
          >
            Take it off the canvas
          </MenuItem>
        )}
      </MenuPopup>
    </Menu>
  );

  return (
    <div
      className={`absolute top-0 left-0 ${active ? "z-10" : ""}`}
      data-canvas-chrome
      data-live-page={page.id}
      data-live-page-used={used ? "true" : undefined}
      ref={shell}
      style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.width }}
    >
      {/* The head keeps its size at every zoom, as a screen's name does, and stands in the
        canvas's overlay as the names do: far out, a page drawn as its picture above it never
        covers it. */}
      <OnCanvas>
        <div
          className={`absolute top-0 left-0 ${active ? "z-10" : ""}`}
          style={worldPoint(box.x, box.y)}
        >
          <div
            className={`pointer-events-auto absolute bottom-0 left-0 flex h-8.5 items-center gap-1 pb-1.5 text-muted-foreground ${active ? "w-max" : ""}`}
            data-canvas-chrome
            onPointerCancel={onPointerUp}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            ref={head}
            style={{
              // Its name keeps to the page's width; its tools, when they show, may stand wider.
              [active ? "minWidth" : "width"]: `calc(${String(box.width)}px * var(--vz, 1))`,
              cursor: movable ? "grab" : undefined,
            }}
          >
            <GlobeIcon aria-hidden="true" className="size-3.5 shrink-0" />
            {active && mayEdit ? (
              <AddressLine
                key={url ?? ""}
                label={`Address of ${name}`}
                onType={type}
                url={url ?? ""}
              />
            ) : (
              <span className={`min-w-0 truncate text-caption ${wentOn ? "" : "flex-1"}`}>
                {wentOn ? `Went on from ${name}` : name}
                {wentOn ? null : at?.kind === "open" ? (
                  <span className="opacity-70">{` · ${liveCopyWords(at.address)}`}</span>
                ) : null}
                {refusal === undefined ? null : (
                  <span className="opacity-70">{" · Can't be shown live here"}</span>
                )}
              </span>
            )}
            {/* Brought in from a menu, it says so on the page at once, until the page has come. */}
            {working === "bringing" && !(active && (element !== null || shown === "picture")) ? (
              <span className="flex shrink-0 items-center gap-1 text-caption opacity-70">
                <Spinner />
                Bringing it in
              </span>
            ) : null}
            {wentOn && active ? (
              <span className="shrink-0 text-caption opacity-70">{`Went on from ${name}`}</span>
            ) : null}
            {wentOn ? (
              <Button aria-label={`Back to ${name}`} onClick={backHome} size="2xs" variant="ghost">
                Back
              </Button>
            ) : null}
            {!active ? null : element !== null ? (
              // An element picked: what it is, and what can be done with it alone.
              <>
                <Button
                  aria-label={`Let go of ${element.words || element.tag}`}
                  onClick={() => setElement(null)}
                  size="2xs"
                  title="Let go of it: the whole page again"
                  variant="outline"
                >
                  <span className="max-w-40 truncate">{element.words || `<${element.tag}>`}</span>
                  <XIcon />
                </Button>
                {bringPress}
                {askPress}
              </>
            ) : shown === "picture" ? (
              // The page as a picture: when it was taken, taking it again, picking in it.
              <>
                {picture === null ? null : (
                  <span className="text-caption opacity-70">
                    {working === "taking"
                      ? "Taking it…"
                      : `Taken ${agoWords(picture.at, now, { style: "sentence" }) ?? "earlier"}`}
                  </span>
                )}
                {picture === null || !offered || !mayEdit ? null : (
                  <Button
                    aria-label="Take it again"
                    disabled={working !== null}
                    onClick={() => void take(false)}
                    size="icon-xs"
                    title="Take it again"
                    variant="ghost"
                  >
                    {working === "taking" ? <Spinner /> : <RotateCwIcon />}
                  </Button>
                )}
                {pickPress}
                {bringPress}
                {more}
              </>
            ) : (
              // The page live: where it is, its width, and using it.
              <>
                {trail.at > 0 ? (
                  <Button
                    aria-label="Back"
                    onClick={() => step(-1)}
                    size="icon-xs"
                    title={`Back to ${trail.list[trail.at - 1] ?? ""}`}
                    variant="ghost"
                  >
                    <ArrowLeftIcon />
                  </Button>
                ) : null}
                {trail.at < trail.list.length - 1 ? (
                  <Button
                    aria-label="Forward"
                    onClick={() => step(1)}
                    size="icon-xs"
                    title={`Forward to ${trail.list[trail.at + 1] ?? ""}`}
                    variant="ghost"
                  >
                    <ArrowRightIcon />
                  </Button>
                ) : null}
                {url === null ? null : (
                  <Button
                    aria-label="Reload"
                    onClick={() => setRevision((count) => count + 1)}
                    size="icon-xs"
                    title="Reload"
                    variant="ghost"
                  >
                    <RotateCwIcon />
                  </Button>
                )}
                {mayEdit ? (
                  <ToggleGroup
                    aria-label="Width"
                    onValueChange={([value]) => {
                      const picked = (Object.keys(LIVE_SIZES) as LiveSize[]).find(
                        (each) => each === value,
                      );
                      if (picked !== undefined && picked !== size) change(LIVE_SIZES[picked]);
                    }}
                    value={[size]}
                  >
                    {(Object.keys(LIVE_SIZES) as LiveSize[]).map((each) => {
                      const Icon = SIZE_ICONS[each];
                      return (
                        <Toggle
                          aria-label={SIZE_WORDS[each]}
                          key={each}
                          title={SIZE_WORDS[each]}
                          value={each}
                        >
                          <Icon className="size-3.5" />
                        </Toggle>
                      );
                    })}
                  </ToggleGroup>
                ) : null}
                {url === null ? null : used ? (
                  <Button onClick={() => setUsed(false)} size="2xs" variant="secondary">
                    Done
                  </Button>
                ) : (
                  <Button
                    onClick={() => setUsed(true)}
                    size="2xs"
                    title="Presses and scrolling go into the page until Done or a press beside it. A double press on the page does it too."
                    variant="ghost"
                  >
                    <MousePointerClickIcon />
                    Use it
                  </Button>
                )}
                {more}
              </>
            )}
          </div>
        </div>
      </OnCanvas>
      <div
        className={`flex flex-col overflow-hidden bg-background ${used ? "pointer-events-auto ring-2 ring-primary" : "pointer-events-none ring-1 ring-foreground/10"}`}
        style={{ height: box.height }}
      >
        {url !== null && shown === "picture" ? (
          <PagePicture
            address={pictureAddress}
            element={element}
            file={picture?.file ?? null}
            onPick={(picked) => setElement(picked)}
            onTake={offered ? () => void take(false) : undefined}
            pointing={pointing}
            taking={working === "taking"}
            used={used}
            width={page.width}
          />
        ) : framed !== null && failing !== null ? (
          <div className="pointer-events-auto flex flex-1">
            <AppClosedView
              message={failing}
              picture={pictureAddress === null ? undefined : { kind: "read", src: pictureAddress }}
              ran
            />
          </div>
        ) : framed !== null && checking ? (
          // The page loads unseen under its last picture, or its ground, while its Mate answers.
          <div className="relative flex flex-1 flex-col">
            <div className="flex flex-1 flex-col opacity-0">{framed}</div>
            {pictureAddress === null ? null : (
              <img
                alt=""
                className="absolute inset-0 w-full object-cover object-top"
                src={pictureAddress}
              />
            )}
          </div>
        ) : framed !== null ? (
          framed
        ) : at?.kind === "asleep" ? (
          <div className="pointer-events-auto flex flex-1">
            <PreviewWake address={at.address} appId={app.groupId} />
          </div>
        ) : (
          <EmptyState
            size="page"
            title={
              at?.kind === "stopped"
                ? `${at.mate} is stopped`
                : at?.kind === "unknown"
                  ? `No part of the app is called ${page.service}`
                  : `${serviceOf(page.service)} isn't running`
            }
          >
            {at?.kind === "stopped"
              ? "Start it to see this page."
              : at?.kind === "unknown"
                ? "Ask the Mate which part this page is of."
                : "Neither this conversation's Draft nor its app with everything merged runs it now."}
          </EmptyState>
        )}
      </div>
    </div>
  );
}

/** The page's address, typed again at any time: Enter goes there, Escape puts back what stood. */
function AddressLine(props: {
  readonly url: string;
  readonly label: string;
  readonly onType: (text: string) => boolean;
}) {
  const [text, setText] = useState(props.url);
  const [wrong, setWrong] = useState(false);
  return (
    <form
      className="w-72 min-w-0"
      onSubmit={(event) => {
        event.preventDefault();
        setWrong(!props.onType(text));
      }}
    >
      <Input
        aria-invalid={wrong || undefined}
        aria-label={props.label}
        onChange={(event) => {
          setText(event.target.value);
          setWrong(false);
        }}
        // Pressed into, the whole address is picked: what is typed or pasted takes its place.
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") {
            setText(props.url);
            setWrong(false);
          }
        }}
        placeholder="https://"
        size="sm"
        spellCheck={false}
        value={text}
      />
    </form>
  );
}

const escapeAttribute = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/**
 * The page as the Mate's own browser took it, where its site refuses to be framed and while an
 * element is picked by pointing at it (its words and presses stand in the page's head): pointing
 * outlines the element under the pointer and a press picks it.
 */
function PagePicture(props: {
  readonly width: number;
  readonly address: string | null;
  /** The picture's file in the assets: its boxes are read from it. */
  readonly file: string | null;
  readonly pointing: boolean;
  readonly element: ElementBox | null;
  readonly taking: boolean;
  /** Absent where the Mate has no browser to take one with. */
  readonly onTake: (() => void) | undefined;
  readonly onPick: (element: ElementBox | null) => void;
  /** The page is in use: its picture scrolls and takes presses; else they are the canvas's. */
  readonly used: boolean;
}) {
  const [over, setOver] = useState<ElementBox | null>(null);
  const takes = props.used || props.pointing;
  const read = usePictureBoxes(props.pointing ? props.file : null);
  const boxes = read.kind === "read" ? read.boxes : [];
  const room = useRef<HTMLDivElement>(null);
  // Scrolling the picture of a page in use is the picture's, not the canvas's zoom; a page not in
  // use is a look, and the wheel over it moves the canvas.
  useEffect(() => {
    const element = room.current;
    if (element === null || !takes) return;
    const keep = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
    };
    element.addEventListener("wheel", keep, { passive: true });
    return () => element.removeEventListener("wheel", keep);
  }, [takes]);
  const pointAt = (event: PointerEvent<HTMLImageElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const scale = props.width / rect.width;
    return boxAt(boxes, {
      x: (event.clientX - rect.left) * scale,
      y: (event.clientY - rect.top) * scale,
    });
  };
  const outline = (box: ElementBox, picked: boolean) => (
    <div
      className={`pointer-events-none absolute ${picked ? "bg-primary/10 ring-2 ring-primary" : "ring-2 ring-primary/60"}`}
      key={picked ? "picked" : "over"}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
    />
  );
  if (props.address === null) {
    return (
      <div className="pointer-events-auto flex flex-1" data-live-picture>
        <EmptyState size="page" title={props.taking ? "Taking a picture…" : "No picture of it yet"}>
          {props.taking ? (
            <Spinner />
          ) : props.onTake === undefined ? null : (
            <Button onClick={props.onTake} size="sm" variant="secondary">
              <CameraIcon />
              Take a picture
            </Button>
          )}
        </EmptyState>
      </div>
    );
  }
  return (
    <div
      className={`${takes ? "pointer-events-auto" : "pointer-events-none"} relative min-h-0 flex-1 overflow-y-auto`}
      data-live-picture
      ref={room}
    >
      <div className="relative" style={{ width: props.width }}>
        <img
          alt=""
          className={`block w-full ${props.pointing ? "cursor-crosshair" : ""}`}
          draggable={false}
          onPointerDown={(event) => {
            if (!props.pointing || event.button !== 0) return;
            event.stopPropagation();
            props.onPick(pointAt(event));
          }}
          onPointerLeave={() => setOver(null)}
          onPointerMove={(event) => {
            if (props.pointing) setOver(pointAt(event));
          }}
          src={props.address}
        />
        {props.pointing && over !== null && over !== props.element ? outline(over, false) : null}
        {props.element === null ? null : outline(props.element, true)}
      </div>
      {props.pointing && read.kind === "unread" ? (
        <div className="absolute inset-x-0 top-0 bg-background/90 px-3 py-2">
          <Text render={<p />} variant="error">
            Its parts could not be read: take it again to pick one.
          </Text>
        </div>
      ) : null}
    </div>
  );
}

/** Whether the app's pages stand in the dark colour scheme: their frames take the app's own. */
const shownDark = () => getComputedStyle(document.documentElement).colorScheme.includes("dark");
