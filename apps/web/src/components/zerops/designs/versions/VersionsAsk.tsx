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
import { ChoiceSelect } from "../inspector/InspectorParts";
import { versionsOfNextAsk, versionsOfScreenAsk, type PreparedAsk } from "../asks";
import type { SubagentModel } from "./versionModels";
import {
  LEAST_VERSIONS,
  MOST_VERSIONS,
  nextVersionFiles,
  VERSION_KINDS,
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

/** The choice of each version's model: this conversation's, or one the agent can start. */
const SAME = "";

export function VersionsAsk({
  onAsk,
  models,
}: {
  readonly onAsk: (ask: PreparedAsk) => void;
  /** The models the agent behind the composer can start a subagent on; null: it cannot pick one. */
  readonly models: ReadonlyArray<SubagentModel> | null;
}) {
  const screen = useDesignSession(versionedScreen);
  const title = useDesignSession((s) => (screen === null ? null : s.screenName(screen)));
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(3);
  const [kind, setKind] = useState<VersionKind>("layout");
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<ReadonlyArray<string>>([]);
  const store = useDesignSessionStore();
  // The files the versions take, for naming each version in the choice.
  const files =
    screen === null
      ? Array.from({ length: count - 1 }, (_, index) => `v${String(index + 2)}`)
      : nextVersionFiles(screen, store.getState().screens, count);
  const perVersion = (length: number) =>
    choosing && models !== null
      ? Array.from(
          { length },
          (_, index) => models.find((model) => model.id === picked[index]) ?? null,
        )
      : undefined;
  const ask = () => {
    const prepared =
      screen === null || title === null
        ? versionsOfNextAsk({ count, kind, ...withModels(perVersion(count - 1)) })
        : versionsOfScreenAsk({
            title,
            file: screen,
            kind,
            files,
            ...withModels(perVersion(files.length)),
          });
    setOpen(false);
    onAsk(prepared);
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
          {models === null ? null : (
            <div className="flex flex-col gap-2">
              <Label>
                <Checkbox
                  checked={choosing}
                  onCheckedChange={(checked) => setChoosing(checked === true)}
                />
                A model for each version
              </Label>
              {choosing
                ? files.map((file, index) => (
                    <div className="flex items-center gap-2" key={file}>
                      <Text className="w-28 shrink-0" truncate variant="meta">
                        {file}
                      </Text>
                      <ChoiceSelect
                        choices={[
                          { value: SAME, label: "Same model" },
                          ...models.map((model) => ({ value: model.id, label: model.name })),
                        ]}
                        name={`${file}'s model`}
                        onChoose={(value) => {
                          const next = [...picked];
                          next[index] = value;
                          setPicked(next);
                        }}
                        value={picked[index] ?? SAME}
                      />
                    </div>
                  ))
                : null}
            </div>
          )}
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

const withModels = (models: ReadonlyArray<SubagentModel | null> | undefined) =>
  models === undefined ? {} : { models };
