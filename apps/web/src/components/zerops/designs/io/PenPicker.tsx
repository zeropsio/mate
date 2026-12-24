/**
 * Which screens of a large pen.dev file come: its screens by the pages they stand in, each drawn
 * small (only those near the view are drawn), each a choice, a page's all at once or the whole
 * file's. Opened by `pickPenScreens`, which answers the chosen screens' ids, or null to bring none.
 */
import { designPageFiles } from "@t3tools/shared/design/compose";
import type { PenImport } from "@t3tools/shared/design/io/pen";
import { countWords } from "@t3tools/shared/listWords";
import { useMemo, useState, useSyncExternalStore } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import { Text } from "~/components/ui/text";

import { ScreenPicture } from "../panel/ScreenPicture";

type Asked = {
  readonly design: PenImport;
  readonly answer: (ids: ReadonlySet<string> | null) => void;
};
let asked: Asked | null = null;
const listeners = new Set<() => void>();
const watch = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const tell = () => {
  for (const listener of listeners) listener();
};

/** Asks the person which screens come; null when they bring none. */
export const pickPenScreens = (design: PenImport): Promise<ReadonlySet<string> | null> =>
  new Promise((resolve) => {
    asked = {
      design,
      answer: (ids) => {
        asked = null;
        tell();
        resolve(ids);
      },
    };
    tell();
  });

export function PenPicker() {
  const state = useSyncExternalStore(watch, () => asked);
  if (state === null) return null;
  return <PenPickerDialog asked={state} />;
}

const noAsset = () => null;

function PenPickerDialog({ asked: { design, answer } }: { readonly asked: Asked }) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(design.screens.map((screen) => screen.id)),
  );
  // Its theme and components, as every small picture draws with them.
  const files = useMemo(
    () =>
      designPageFiles(
        design.files
          .filter((entry) => entry.file.includes("/") || entry.file.endsWith(".css"))
          .map((entry) => [entry.file, entry.text] as const),
      ),
    [design],
  );
  const texts = useMemo(
    () => new Map(design.files.map((entry) => [entry.file, entry.text])),
    [design],
  );
  const pages = useMemo(() => {
    const grouped = new Map<string, Array<(typeof design.screens)[number]>>();
    for (const screen of design.screens) {
      const page = screen.page ?? "Screens";
      grouped.set(page, [...(grouped.get(page) ?? []), screen]);
    }
    return [...grouped];
  }, [design]);
  const toggle = (ids: ReadonlyArray<string>, on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const all = chosen.size === design.screens.length;

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) answer(null);
      }}
      open
    >
      <DialogPopup placement="window">
        <DialogHeader>
          <DialogTitle>Which pages come?</DialogTitle>
          <DialogDescription>
            {`The file holds ${countWords(design.screens.length, "page")} on ${countWords(pages.length, "canvas", "canvases")}. Its components and theme come with the pages you pick.`}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-8">
            <Label>
              <Checkbox
                checked={all}
                indeterminate={!all && chosen.size > 0}
                onCheckedChange={(on) =>
                  toggle(
                    design.screens.map((screen) => screen.id),
                    on === true,
                  )
                }
              />
              All
            </Label>
            {pages.map(([page, screens]) => {
              const every = screens.every((screen) => chosen.has(screen.id));
              const some = screens.some((screen) => chosen.has(screen.id));
              return (
                <section className="flex flex-col gap-3" key={page}>
                  <Label>
                    <Checkbox
                      checked={every}
                      indeterminate={!every && some}
                      onCheckedChange={(on) =>
                        toggle(
                          screens.map((screen) => screen.id),
                          on === true,
                        )
                      }
                    />
                    {page}
                  </Label>
                  <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3">
                    {screens.map((screen) => (
                      <li className="flex flex-col gap-1.5" key={screen.id}>
                        <ScreenPicture
                          assetUrl={noAsset}
                          className="aspect-video"
                          design={files}
                          text={texts.get(screen.file) ?? ""}
                          title={screen.name}
                        />
                        <Label>
                          <Checkbox
                            checked={chosen.has(screen.id)}
                            onCheckedChange={(on) => toggle([screen.id], on === true)}
                          />
                          <Text render={<span />} variant="meta">
                            {screen.name}
                          </Text>
                        </Label>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button onClick={() => answer(null)} type="button" variant="secondary">
            Cancel
          </Button>
          <Button disabled={chosen.size === 0} onClick={() => answer(chosen)} type="button">
            {`Bring in ${countWords(chosen.size, "page")}`}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
