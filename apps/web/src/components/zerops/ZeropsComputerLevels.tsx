/**
 * What a person lets a Mate do on a computer (`LevelRows`): three boxes, each saying what it opens: exchange files, use the person's programs, files and accounts,
 * see and use apps (a Mac only). Each box holds the ones before it, so a tick brings them along in
 * view and an untick takes back what stood on it. No text here names a program the person must have.
 */
import type { ComputerSystem } from "@t3tools/client-runtime/zerops/computers";
import { FolderLockIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Checkbox } from "../ui/checkbox";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { type ComputerLevel, levelsOn } from "./computer.logic";
import { YOURS } from "./ZeropsComputerConnect";

/** A computer's levels as they stand, and what a tick asks for. */
export interface LevelsShown {
  readonly mateName: string;
  readonly system: ComputerSystem;
  readonly level: ComputerLevel;
  /** What is not closed for sure there, said after what is. */
  readonly closing?: string;
  /** Ticked, and waiting for the person to allow it on the computer itself. */
  readonly raising?: ComputerLevel | undefined;
  /** Apps were ticked over an unticked box, which ticked along. */
  readonly brought?: boolean;
  /** Why the boxes don't move now. */
  readonly still?: string | undefined;
  readonly busy?: boolean;
  /** Beside a choice whose marks stand closer than the page's. */
  readonly tight?: boolean;
  /** What apps still want from the person, in place of what they give. */
  readonly apps?: { readonly line: ReactNode; readonly control?: ReactNode } | undefined;
  readonly onLevel: (level: ComputerLevel) => void;
}

export const LEVEL_TITLE: Record<ComputerLevel, string> = {
  files: "Exchange files",
  programs: "Use your programs, files and accounts",
  apps: "See and use apps",
};

/** What each level gives, in the person's words. */
function gives(level: ComputerLevel, { mateName, brought = false }: LevelsShown): string {
  switch (level) {
    case "files":
      return `One folder for the two of you, inside ZeropsMate in your home folder. Put files in it; what ${mateName} gives you arrives there too.`;
    case "programs":
      return `${brought ? "Also ticked: whoever uses your apps can reach what they reach. " : ""}${mateName} runs programs in the background. They can open, change and delete your files and use accounts you're signed in to, also while you're away. ${mateName} works in its own folder and is told to ask before it deletes, sends, publishes or pays for anything of yours. Those are instructions, not locks.`;
    case "apps":
      return `${mateName} sees an app's window, clicks and types. It is told to ask you before each piece of work, and its clicks wait while you use the Mac, until you say they may go on. macOS asks for permission to control this Mac and record its screen and audio. For the first picture, macOS may also ask to bypass the system private window picker. This lets ${mateName} capture a window without asking you to select it. ${mateName} takes pictures of one window at a time, without sound.`;
  }
}

export function LevelRows(shown: LevelsShown) {
  const {
    mateName,
    system,
    level,
    still,
    busy = false,
    tight = false,
    apps,
    closing = "",
    onLevel,
  } = shown;
  const levels = levelsOn(system);
  const at = levels.indexOf(shown.raising ?? level);
  return (
    <>
      {levels.map((one, index) => {
        const asked = one === "apps" ? apps : undefined;
        return (
          <Row
            control={asked?.control}
            data-zerops-computer-level={one}
            key={one}
            lead={
              <span className={cn("flex items-center justify-center", tight ? "size-4" : "size-8")}>
                <Checkbox
                  aria-describedby={`computer-level-${one}`}
                  aria-label={LEVEL_TITLE[one]}
                  checked={index <= at}
                  disabled={index === 0 || busy || still !== undefined}
                  onCheckedChange={(ticked) => {
                    const next = ticked ? one : levels[index - 1];
                    if (next !== undefined) onLevel(next);
                  }}
                />
              </span>
            }
            line={<span id={`computer-level-${one}`}>{asked?.line ?? gives(one, shown)}</span>}
            lineWraps
            title={LEVEL_TITLE[one]}
            titleWraps
          />
        );
      })}
      {level === "files" && shown.raising === undefined ? (
        <Row
          data-zerops-computer-reach="files"
          lead={
            <LogoTile>
              <FolderLockIcon />
            </LogoTile>
          }
          line={`${mateName} can't run anything on ${YOURS[system]} or open your other files. ${closing}`.trim()}
          lineWraps
          title="Everything else stays closed"
          titleWraps
        />
      ) : null}
      {still === undefined ? null : (
        <Text className="px-2.5 pt-1" render={<p />} variant="remark">
          {still}
        </Text>
      )}
    </>
  );
}
