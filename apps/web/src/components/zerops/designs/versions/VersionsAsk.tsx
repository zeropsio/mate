/**
 * Versions, asked: how many and what makes them differ, for the screen selected or for the next
 * ask. For a screen the press asks the Mate, sending the ask as the person's message; for the next
 * ask it puts the start of one in the composer, for the person to say what to draw and send.
 * It opens from Ask's menu, over Ask: everything asked of the Mate starts at that one press.
 */
import { versionOfFile } from "@t3tools/shared/design/format";
import { oneOrMany } from "@t3tools/shared/listWords";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTitle } from "~/components/ui/popover";
import { RadioGroup, RadioRow } from "~/components/ui/radio-group";
import { Text } from "~/components/ui/text";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

import { useDesignSession, useDesignSessionStore, type DesignSession } from "../designSession";
import { ChoiceSelect } from "../inspector/InspectorParts";
import { versionsOfNextAsk, versionsOfScreenAsk, type PreparedAsk } from "../asks";
import { expectScreens } from "./holdAsked";
import type { SubagentModel } from "./versionModels";
import {
  LEAST_VERSIONS,
  MOST_VERSIONS,
  nextVersionFiles,
  VERSION_KINDS,
  type VersionKind,
} from "./versions.logic";

/** How many may be asked: new versions of a screen from one; the next ask's, the first included. */
const countsFrom = (least: number) =>
  Array.from({ length: MOST_VERSIONS - least + 1 }, (_, index) => String(index + least));
const SCREEN_COUNTS = countsFrom(1).slice(0, -1);
const NEXT_COUNTS = countsFrom(LEAST_VERSIONS);

/** The screen versions are asked of: the one selected, or the screen of what is selected in it. */
export function versionedScreen(session: DesignSession): string | null {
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
  mate,
  onAsk,
  models,
  open,
  onOpenChange: setOpen,
  anchor,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** What it opens over: Ask's press. */
  readonly anchor: HTMLElement | null;
  readonly mate: string | undefined;
  /** `send`: the ask goes as the person's message; else it waits in the composer for their words. */
  readonly onAsk: (ask: PreparedAsk, send: boolean) => void;
  /** The models the agent behind the composer can start a subagent on; null: it cannot pick one. */
  readonly models: ReadonlyArray<SubagentModel> | null;
}) {
  const screen = useDesignSession(versionedScreen);
  const title = useDesignSession((s) => (screen === null ? null : s.screenName(screen)));
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const [count, setCount] = useState(2);
  const [kind, setKind] = useState<VersionKind>("layout");
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<ReadonlyArray<string>>([]);
  const store = useDesignSessionStore();
  // The files the versions take, for naming each version in the choice.
  const counts = screen === null ? NEXT_COUNTS : SCREEN_COUNTS;
  const shown = Math.min(Math.max(count, Number(counts[0])), Number(counts.at(-1)));
  const files =
    screen === null
      ? Array.from({ length: shown - 1 }, (_, index) => `v${String(index + 2)}`)
      : nextVersionFiles(screen, store.getState().screens, shown);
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
        ? versionsOfNextAsk({ count: shown, kind, ...withModels(perVersion(shown - 1)) })
        : versionsOfScreenAsk({
            title,
            file: screen,
            kind,
            files,
            ...withModels(perVersion(files.length)),
          });
    setOpen(false);
    // What is asked for is held in view as it starts to be drawn.
    if (screen !== null) expectScreens(store, screen, files);
    onAsk(prepared, screen !== null);
  };
  const who = mate ?? "the Mate";
  const press =
    screen === null
      ? "Say what to draw"
      : `Ask ${who} to draw ${oneOrMany(files.length, "it", "them")}`;
  if (!mayEdit) return null;
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverPopup align="end" anchor={anchor} side="top" width="sm">
        <div className="flex flex-col gap-4">
          <PopoverTitle>
            {title === null ? "Versions of your next ask" : `Versions of ${title}`}
          </PopoverTitle>
          <div className="flex flex-col gap-2">
            <Text variant="label">{screen === null ? "How many" : "How many new ones"}</Text>
            <ToggleGroup
              aria-label="How many versions"
              className="w-full"
              onValueChange={(values: ReadonlyArray<unknown>) => {
                const picked = Number(values[0]);
                if (Number.isFinite(picked) && picked > 0) setCount(picked);
              }}
              value={[String(shown)]}
            >
              {counts.map((value) => (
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
          <Button onClick={ask} variant="primary">
            {press}
          </Button>
          {models === null ? null : (
            <div className="flex flex-col gap-2">
              <Button
                aria-pressed={choosing}
                onClick={() => setChoosing(!choosing)}
                size="xs"
                variant="ghost"
              >
                {choosing ? "One model for all" : "A different model for each"}
              </Button>
              {choosing
                ? files.map((file, index) => (
                    <div className="flex items-center gap-2" key={file}>
                      <Text className="w-24 shrink-0" truncate variant="meta">
                        {`Version ${String(versionOfFile(file)?.n ?? index + 2)}`}
                      </Text>
                      <ChoiceSelect
                        choices={[
                          { value: SAME, label: "Same model" },
                          ...models.map((model) => ({ value: model.id, label: model.name })),
                        ]}
                        name={`Version ${String(versionOfFile(file)?.n ?? index + 2)}'s model`}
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
