/**
 * Every key of the canvas on one sheet, by group: read from the acts themselves and the keys held
 * rather than pressed, so it says what the keys do and nothing else. ? opens it.
 */
import { useRef } from "react";

import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Kbd } from "~/components/ui/kbd";
import { Text } from "~/components/ui/text";

import { useDesignSessionStore } from "../designSession";
import { CANVAS_ACTS, LAYERS_KEYS, type CanvasActHost } from "./canvasActs";
import { HELD_KEYS } from "./viewActs";

export function ShortcutSheet({
  host,
  stage,
}: {
  readonly host: CanvasActHost;
  readonly stage: HTMLElement | null;
}) {
  const store = useDesignSessionStore();
  const session = store.getState();
  const list = useRef<HTMLDivElement | null>(null);
  const groups = new Map<string, Array<{ readonly keys: string; readonly name: string }>>();
  for (const act of CANVAS_ACTS) {
    if (act.keys === null || !(act.offered?.(host, session) ?? true)) continue;
    groups.set(act.group, [...(groups.get(act.group) ?? []), { keys: act.keys, name: act.name }]);
  }
  groups.set(
    "While held",
    HELD_KEYS.map(({ keys, name }) => ({ keys, name })),
  );
  groups.set(
    "In the layers",
    LAYERS_KEYS.map(({ keys, name }) => ({ keys, name })),
  );
  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) return;
        store.getState().setMenu(null);
        stage?.focus({ preventScroll: true });
      }}
      open
    >
      {/* It opens on its list, so the arrows scroll it at once; Tab goes on to the cross. */}
      <DialogPopup
        aria-label="Keyboard shortcuts"
        initialFocus={() =>
          list.current?.closest<HTMLElement>('[data-slot="scroll-area-viewport"]') ?? true
        }
      >
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="columns-2 gap-8" ref={list}>
            {[...groups].map(([group, keys]) => (
              <section className="mb-5 break-inside-avoid" key={group}>
                <div className="flex h-7 items-center">
                  <Text variant="label">{group}</Text>
                </div>
                {keys.map((each) => (
                  <div className="flex h-7 items-center gap-3" key={`${each.keys} ${each.name}`}>
                    <Text className="min-w-0 flex-1" truncate variant="note">
                      {each.name}
                    </Text>
                    <Kbd>{each.keys}</Kbd>
                  </div>
                ))}
              </section>
            ))}
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
