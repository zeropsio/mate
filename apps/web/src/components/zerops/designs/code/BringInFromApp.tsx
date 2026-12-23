/**
 * Bring in from the app: the app's own component files, found in the conversation's code, the ones
 * not linked yet ticked; the press puts an ask naming exactly those in the composer. The Mate writes
 * them as the design's components, links each and checks it beside the app's own page.
 */
import { DownloadIcon } from "lucide-react";
import { useEffect, useState, type RefObject } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { EmptyState } from "~/components/ui/empty";
import { Label } from "~/components/ui/label";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { Spinner, SpinnerOver } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";

import { useCanvasAsk } from "../canvas/canvasAsk";
import { useDesignSession, useDesignSessionStore } from "../designSession";
import { bringInAsk, componentCandidates } from "./code.logic";

/** The searches the app's code is read with: each answers up to 200 paths. */
const SEARCHES = ["components", "ui", ".vue", ".svelte"];
/** Ticked at first: a long list starts with none, so the ask stays one the Mate can finish. */
const MOST_TICKED = 12;

/** The folder a file stands in, by its own name: what tells two Button files apart. */
const folderOf = (file: string) => file.split("/").at(-2) ?? "";

type Found =
  | { readonly kind: "idle" }
  | { readonly kind: "looking" }
  | { readonly kind: "found"; readonly files: ReadonlyArray<string> };

/**
 * With `open`, it opens beside `anchor` from a press of the host's (a menu's row) and draws no press
 * of its own; without, it is its own press.
 */
export function BringInFromApp(props: {
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly anchor?: RefObject<HTMLElement | null>;
}) {
  const store = useDesignSessionStore();
  const ask = useCanvasAsk();
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const [found, setFound] = useState<Found>({ kind: "idle" });
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [ownOpen, setOwnOpen] = useState(false);
  const hosted = props.open !== undefined;
  const open = props.open ?? ownOpen;
  const setOpen = (next: boolean) => (hosted ? props.onOpenChange?.(next) : setOwnOpen(next));
  // Opened by its host, it reads the app's code as it opens, the list standing over a spinner.
  useEffect(() => {
    if (hosted && open) void look(); // eslint-disable-line react-hooks/exhaustive-deps
  }, [hosted, open]);

  const look = async () => {
    setFound({ kind: "looking" });
    const state = store.getState();
    const paths = (await Promise.all(SEARCHES.map((query) => state.appFiles(query)))).flat();
    const files = componentCandidates(paths);
    const linked = new Set(Object.values(store.getState().manifest.links).map((link) => link.app));
    const fresh = files.filter((file) => !linked.has(file));
    setTicked(new Set(fresh.length <= MOST_TICKED ? fresh : []));
    setFound({ kind: "found", files });
    if (!hosted) setOpen(true);
  };
  const toggle = (file: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(file);
    else next.delete(file);
    setTicked(next);
  };
  const put = () => {
    if (found.kind !== "found") return;
    const files = found.files.filter((file) => ticked.has(file));
    setOpen(false);
    ask?.(bringInAsk({ design: store.getState().path, files }));
  };

  if (ask === undefined) return null;

  return (
    <Popover
      onOpenChange={(next) => (hosted ? setOpen(next) : next ? void look() : setOpen(false))}
      open={open}
    >
      {hosted ? null : (
        <PopoverTrigger
          disabled={!mayEdit || found.kind === "looking"}
          render={<Button className="w-full" size="xs" variant="secondary" />}
        >
          <SpinnerOver
            waitsFor={found.kind === "looking" ? "Looking for the app's components" : undefined}
          >
            <DownloadIcon />
            Bring in from the app
          </SpinnerOver>
        </PopoverTrigger>
      )}
      <PopoverPopup
        align="start"
        side="bottom"
        width="sm"
        {...(props.anchor === undefined ? {} : { anchor: props.anchor })}
      >
        <div className="flex flex-col gap-3">
          <PopoverTitle>The app's components</PopoverTitle>
          {found.kind === "looking" ? (
            <div className="grid h-24 place-items-center">
              <Spinner aria-label="Looking for the app's components" size="md" />
            </div>
          ) : found.kind !== "found" || found.files.length === 0 ? (
            <EmptyState size="line">No component files in this conversation's code.</EmptyState>
          ) : (
            <div className="-mx-1 flex max-h-72 flex-col gap-2 overflow-y-auto px-1">
              {found.files.map((file) => (
                <Label key={file}>
                  <Checkbox
                    checked={ticked.has(file)}
                    onCheckedChange={(checked) => toggle(file, checked === true)}
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{file.slice(file.lastIndexOf("/") + 1)}</span>
                    <Text truncate variant="meta">
                      {folderOf(file)}
                    </Text>
                  </span>
                </Label>
              ))}
            </div>
          )}
          <Button disabled={ticked.size === 0} onClick={put} variant="primary">
            Put in the composer
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
