/**
 * Versions, asked: how many and what makes them differ, for the screen selected or for the next
 * ask. The press puts the ask in the composer beside the canvas's chip; the person reads it, may
 * change it, and sends it. Nothing is sent from here.
 */
import { versionOfFile } from "@t3tools/shared/design/format";
import { CopyIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Text } from "~/components/ui/text";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { useDesignSession, useDesignSessionStore, type DesignSession } from "../designSession";
import {
  LEAST_VERSIONS,
  MOST_VERSIONS,
  nextVersionFiles,
  VERSION_KINDS,
  versionsOfAsk,
  versionsOfScreen,
  type VersionKind,
} from "./versions.logic";

const COUNTS = Array.from({ length: MOST_VERSIONS - LEAST_VERSIONS + 1 }, (_, index) =>
  String(index + LEAST_VERSIONS),
);

/** The screen versions are asked of: the one selected, or the screen of what is selected in it. */
function versionedScreen(session: DesignSession): string | null {
  const { selection } = session;
  const file =
    selection.kind === "screens" && selection.screens.length === 1
      ? selection.screens[0]!
      : selection.kind === "nodes"
        ? selection.screen
        : null;
  if (file === null) return null;
  // A version's versions are its screen's.
  return versionOfFile(file)?.base ?? file;
}

export function VersionsAsk({ onAsk }: { readonly onAsk: (words: string) => void }) {
  const screen = useDesignSession(versionedScreen);
  const title = useDesignSession((s) =>
    screen === null ? null : (s.tree(screen)?.head.title ?? screen),
  );
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(3);
  const [kind, setKind] = useState<VersionKind>("layout");
  const [models, setModels] = useState(false);
  const store = useDesignSessionStore();
  const ask = () => {
    const words =
      screen === null || title === null
        ? versionsOfAsk({ count, kind, models })
        : versionsOfScreen({
            title,
            file: screen,
            kind,
            files: nextVersionFiles(screen, store.getState().screens, count),
            models,
          });
    setOpen(false);
    onAsk(words);
  };
  if (!mayEdit) return null;
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={<Button aria-label="Versions" size="icon-sm" variant="ghost" />}
            />
          }
        >
          <CopyIcon aria-hidden />
        </TooltipTrigger>
        <TooltipPopup side="bottom">
          {title === null ? "Versions of your next ask" : `Versions of ${title}`}
        </TooltipPopup>
      </Tooltip>
      <PopoverPopup align="end" side="bottom" width="sm">
        <div className="flex flex-col gap-4">
          <PopoverTitle>
            {title === null ? "Versions of your next ask" : `Versions of ${title}`}
          </PopoverTitle>
          <div className="flex flex-col gap-2">
            <Text variant="label">How many</Text>
            <ToggleGroup
              aria-label="How many versions"
              className="w-full"
              onValueChange={(values: ReadonlyArray<unknown>) => {
                const picked = Number(values[0]);
                if (Number.isFinite(picked) && picked > 0) setCount(picked);
              }}
              value={[String(count)]}
            >
              {COUNTS.map((value) => (
                <ToggleGroupItem className="flex-1" key={value} value={value}>
                  {value}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <RadioGroup
            aria-label="What makes them differ"
            className="-mx-3"
            layout="list"
            onValueChange={(value) => {
              const picked = VERSION_KINDS.find((entry) => entry.kind === value);
              if (picked) setKind(picked.kind);
            }}
            value={kind}
          >
            {VERSION_KINDS.map((entry) => (
              <RadioRow
                key={entry.kind}
                line={LINES[entry.kind]}
                size="xs"
                title={entry.name}
                value={entry.kind}
              />
            ))}
          </RadioGroup>
          <Label>
            <Checkbox checked={models} onCheckedChange={(checked) => setModels(checked === true)} />
            Each on a different model
          </Label>
          <Button onClick={ask} variant="primary">
            Put in the composer
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** What each kind keeps and what it changes, in the person's words. */
const LINES: Readonly<Record<VersionKind, string>> = {
  layout: "Same words and look, another order",
  style: "Same layout and words, another look",
  surprise: "Each a bold idea of its own",
};
