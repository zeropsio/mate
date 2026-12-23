/**
 * Bring in from the app: the app's own components, found in the conversation's code by each file
 * (`appComponents`), what sits in a component folder and what more files use first, the first few
 * not linked yet ticked. A file or folder the search missed can be named. The press asks the Mate
 * for exactly those files, as the person's message: it writes them as the design's components,
 * links each and checks it beside the app's own page.
 */
import { countWords, oneOrMany } from "@t3tools/shared/listWords";
import { useEffect, useState, type RefObject } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { EmptyState } from "~/components/ui/empty";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Popover, PopoverPopup, PopoverTitle } from "~/components/ui/popover";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";

import { useDesignApp } from "../app/DesignApp";
import { soleAppService } from "../app/livePage.logic";
import { bringInAsk } from "../asks";
import { useCanvasAsk, useCanvasMate } from "../canvas/canvasAsk";
import { useDesignSessionStore, type DesignSessionStore } from "../designSession";
import {
  appComponents,
  COMPONENT_KINDS_WORDS,
  componentNameOf,
  EXPORT_LINE,
  IMPORT_LINE,
  MARKUP_LINE,
  namedFiles,
  type AppComponent,
} from "./code.logic";

/** The path searches the app's code is read with: each answers up to 200 paths. */
const PATH_SEARCHES = [".tsx", ".jsx", ".vue", ".svelte", ".astro", "components"];
/** Ticked at first, from the top of the list: an ask the Mate can finish in one go. */
const FIRST_TICKED = 8;

/** The folder a file stands in, by its own name: what tells two Button files apart. */
const folderOf = (file: string) => file.split("/").at(-2) ?? "";
const nameOf = (file: string) => file.slice(file.lastIndexOf("/") + 1);

type Found =
  | { readonly kind: "idle" }
  | { readonly kind: "looking" }
  | {
      readonly kind: "found";
      readonly components: ReadonlyArray<AppComponent>;
      /** Every file of the app's code the searches saw: where a named file or folder is found. */
      readonly paths: ReadonlyArray<string>;
    };

/** The app's components, ranked, and every path of its code seen on the way. */
export async function findAppComponents(store: DesignSessionStore) {
  const state = store.getState();
  const [pathLists, exporting, markup, imports] = await Promise.all([
    Promise.all(PATH_SEARCHES.map((query) => state.appFiles(query))),
    state.appMatches(EXPORT_LINE),
    state.appMatches(MARKUP_LINE),
    state.appMatches(IMPORT_LINE),
  ]);
  const paths = [
    ...new Set([
      ...pathLists.flat(),
      ...exporting.map((match) => match.path),
      ...markup.map((match) => match.path),
    ]),
  ];
  const components = appComponents({
    paths,
    exporting: new Set(exporting.map((match) => match.path)),
    markup: new Set(markup.map((match) => match.path)),
    imports,
  });
  return { components, paths };
}

/** Opened from a press of the host's (its menu's row), beside `anchor`. */
export function BringInFromApp(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly anchor: RefObject<HTMLElement | null>;
}) {
  const store = useDesignSessionStore();
  const ask = useCanvasAsk();
  const mate = useCanvasMate();
  const app = useDesignApp();
  const [found, setFound] = useState<Found>({ kind: "idle" });
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [named, setNamed] = useState("");
  const [namedNothing, setNamedNothing] = useState<string | null>(null);
  const { open, onOpenChange: setOpen } = props;
  // It reads the app's code as it opens, the list standing over a spinner.
  useEffect(() => {
    if (open) void look(); // eslint-disable-line react-hooks/exhaustive-deps
  }, [open]);

  const look = async () => {
    setFound({ kind: "looking" });
    setNamedNothing(null);
    const { components, paths } = await findAppComponents(store);
    const linked = new Set(Object.values(store.getState().manifest.links).map((link) => link.app));
    const fresh = components.filter((each) => !linked.has(each.file)).map((each) => each.file);
    setTicked(new Set(fresh.slice(0, FIRST_TICKED)));
    setFound({ kind: "found", components, paths });
  };
  const toggle = (file: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(file);
    else next.delete(file);
    setTicked(next);
  };
  // A file or folder the person named joins the list, ticked: they know their components.
  const addNamed = () => {
    if (found.kind !== "found") return;
    const files = namedFiles(found.paths, named);
    if (files.length === 0) {
      setNamedNothing(named.trim());
      return;
    }
    const listed = new Set(found.components.map((each) => each.file));
    const added = files
      .filter((file) => !listed.has(file))
      .map((file): AppComponent => ({ file, known: false, uses: 0 }));
    setFound({ ...found, components: [...added, ...found.components] });
    setTicked(new Set([...ticked, ...files]));
    setNamed("");
    setNamedNothing(null);
  };
  const put = () => {
    if (found.kind !== "found") return;
    const files = found.components.map((each) => each.file).filter((file) => ticked.has(file));
    setOpen(false);
    ask?.(
      bringInAsk({
        design: store.getState().path,
        files,
        names: files.map(componentNameOf),
        service: app === null ? null : soleAppService(app.addresses, app.from),
      }),
      { send: true },
    );
  };

  if (ask === undefined) return null;
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverPopup align="start" anchor={props.anchor} side="bottom" width="sm">
        <div className="flex flex-col gap-3">
          <PopoverTitle>The app's components</PopoverTitle>
          {found.kind === "looking" || found.kind === "idle" ? (
            <div className="grid h-24 place-items-center">
              <Spinner aria-label="Looking for the app's components" size="md" />
            </div>
          ) : found.components.length === 0 ? (
            <EmptyState size="line">{`None found. Looked for ${COMPONENT_KINDS_WORDS}.`}</EmptyState>
          ) : (
            <div className="-mx-1 flex max-h-72 flex-col gap-2 overflow-y-auto px-1">
              {found.components.map((each) => (
                <Label key={each.file}>
                  <Checkbox
                    checked={ticked.has(each.file)}
                    onCheckedChange={(checked) => toggle(each.file, checked === true)}
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{nameOf(each.file)}</span>
                    <Text truncate variant="meta">
                      {each.uses > 0
                        ? `${folderOf(each.file)} · used in ${countWords(each.uses, "file")}`
                        : folderOf(each.file)}
                    </Text>
                  </span>
                </Label>
              ))}
            </div>
          )}
          {found.kind === "found" ? (
            <form
              className="flex flex-col gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                addNamed();
              }}
            >
              <div className="flex gap-2">
                <Input
                  aria-label="A file or folder of your app"
                  onChange={(event) => setNamed(event.currentTarget.value)}
                  placeholder="Another file or folder"
                  size="field"
                  value={named}
                />
                <Button disabled={named.trim() === ""} type="submit" variant="secondary">
                  Add
                </Button>
              </div>
              {namedNothing === null ? null : (
                <Text variant="meta">{`Nothing in your app's code is called ${namedNothing}.`}</Text>
              )}
            </form>
          ) : null}
          <Button disabled={ticked.size === 0} onClick={put} variant="primary">
            {`Ask ${mate} to bring ${oneOrMany(ticked.size, "it", "them")} in`}
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
