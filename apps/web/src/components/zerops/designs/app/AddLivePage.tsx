/**
 * Puts a page on the canvas: a page of the running app (one of the services this conversation
 * shows and a path; the canvas keeps those, never its address) or of any other site by its address,
 * and the width it is tried at.
 */
import { GlobeIcon, MonitorIcon, SmartphoneIcon, TabletIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";

import { Tip } from "../canvas/Tip";
import { useDesignApp } from "./DesignApp";
import type { DesignSessionStore } from "../designSession";
import {
  appServices,
  LIVE_SIZES,
  liveId,
  typedPlace,
  type AppService,
  type LiveSize,
} from "./livePage.logic";

const SIZE_ICONS = { desktop: MonitorIcon, tablet: TabletIcon, phone: SmartphoneIcon } as const;
const SIZE_WORDS = { desktop: "Desktop", tablet: "Tablet", phone: "Phone" } as const;

/** What a service's row says of where it stands, where it does not simply serve. */
const standing = (service: AppService): string | undefined =>
  service.at.kind === "asleep"
    ? "Asleep: it wakes when shown"
    : service.at.kind === "stopped"
      ? "Stopped"
      : service.at.kind === "none"
        ? "Not running"
        : undefined;

/** Puts the page in the flow, in a line of its own after the rest, and shows it there. */
export function addLivePage(
  store: DesignSessionStore,
  page: ({ readonly service: string; readonly path: string } | { readonly url: string }) & {
    readonly size: LiveSize;
  },
) {
  const state = store.getState();
  const id = liveId(state.manifest.live.map((each) => each.id));
  state.changeManifest((manifest) => ({
    ...manifest,
    live: [
      ...manifest.live,
      {
        id,
        ...("url" in page
          ? { service: "", path: "", url: page.url }
          : { service: page.service, path: page.path, url: null }),
        picture: null,
        title: null,
        screen: null,
        placed: false,
        x: 0,
        y: 0,
        ...LIVE_SIZES[page.size],
      },
    ],
  }));
  // It comes into sight where it stands, never flown to.
  const box = store.getState().livePlaces.get(id);
  if (box) state.see([box]);
}

export function AddLivePage(props: {
  /** The open design's canvas, once it stands. */
  readonly session: () => DesignSessionStore | null;
}) {
  const app = useDesignApp();
  const [open, setOpen] = useState(false);
  const [service, setService] = useState<string | null>(null);
  const [path, setPath] = useState("/");
  const [size, setSize] = useState<LiveSize>("desktop");
  const pathId = useId();
  if (app === null) return null;
  const services = appServices(app.addresses, app.from);
  const chosen = service ?? services[0]?.service ?? null;
  // A path is of the chosen part of the app; an address is a page of that site, whatever is chosen.
  const typed = /^\s*\//u.test(path) || path.trim() === "" ? null : typedPlace(path, null, null);
  const put = () => {
    const store = props.session();
    if (store === null) return;
    if (typed?.kind === "web") {
      addLivePage(store, { url: typed.url, size });
    } else if (chosen !== null) {
      const trimmed = path.trim();
      addLivePage(store, {
        service: chosen,
        path: trimmed === "" ? "/" : trimmed.startsWith("/") ? trimmed : `/${trimmed}`,
        size,
      });
    } else return;
    setOpen(false);
  };
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <Tip label="Put a page on the canvas">
        <PopoverTrigger
          render={<Button aria-label="Put a page on the canvas" size="icon-sm" variant="ghost" />}
        >
          <GlobeIcon aria-hidden="true" />
        </PopoverTrigger>
      </Tip>
      <PopoverPopup align="center" side="top" width="lg">
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            put();
          }}
        >
          <Text render={<h3 />} variant="heading">
            Put a page beside the screens
          </Text>
          {services.length === 0 ? (
            <Text render={<p />} variant="description">
              Nothing of the app runs for this conversation yet: give a site's address.
            </Text>
          ) : (
            <div className="-mx-1 flex flex-col" role="radiogroup" aria-label="Part of the app">
              {services.map((each) => (
                <Row
                  aria-checked={typed?.kind !== "web" && each.service === chosen}
                  key={each.service}
                  line={standing(each) ?? each.copy}
                  onClick={() => setService(each.service)}
                  picked={typed?.kind !== "web" && each.service === chosen}
                  pressable
                  render={<button type="button" role="radio" />}
                  size="sm"
                  title={each.service}
                />
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Text render={<label htmlFor={pathId} />} variant="label">
                {services.length === 0 ? "Address" : "Page of the app, or any address"}
              </Text>
              <Input
                id={pathId}
                onChange={(event) => setPath(event.target.value)}
                placeholder={services.length === 0 ? "https://" : "/ or https://"}
                value={path}
              />
            </div>
            <ToggleGroup
              aria-label="Width"
              onValueChange={([value]) => {
                const picked = (Object.keys(LIVE_SIZES) as LiveSize[]).find(
                  (each) => each === value,
                );
                if (picked !== undefined) setSize(picked);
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
          </div>
          <Button disabled={typed?.kind !== "web" && chosen === null} size="sm" type="submit">
            Put it on the canvas
          </Button>
        </form>
      </PopoverPopup>
    </Popover>
  );
}
