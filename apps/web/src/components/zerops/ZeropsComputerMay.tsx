/**
 * What the Mate may do on a connected computer, where the Mate knows levels: one row with what its
 * person allows, and Change that opens the boxes (`LevelRows`). Less takes effect at once. More is
 * allowed on that computer only: its person pastes the line there and presses Return, so a tick here
 * opens the line and changes nothing else. The page draws the level the computer reports, never the
 * one just pressed.
 */
import type {
  ComputerLines,
  ComputerSystem,
  ComputerView,
} from "@t3tools/client-runtime/zerops/computers";
import { dayWords } from "@t3tools/shared/dateWords";
import { CircleAlertIcon, FolderIcon, LaptopIcon } from "lucide-react";
import { useState } from "react";

import { PanelGroup, PanelRows } from "../sidePanel/PanelPageParts";
import { Button } from "../ui/button";
import { LogoTile } from "../ui/logo-tile";
import { Row } from "../ui/row";
import { SpinnerOver } from "../ui/spinner";
import { Text } from "../ui/text";
import { type ComputerLevel, computerLevelOf, levelsOn } from "./computer.logic";
import { ConnectSteps, type Others, OthersRow, YOURS } from "./ZeropsComputerConnect";
import {
  AppsRow,
  type ComputerAct,
  Fold,
  useAppsAsk,
  useComputerPress,
} from "./ZeropsComputerDetail";
import { LEVEL_TITLE, LevelRows } from "./ZeropsComputerLevels";

/** The line to paste for a level; without one it only connects again, with what is allowed there. */
export type LinesFor = (level?: ComputerLevel) => ComputerLines | undefined;

/** The levels up to this one, in one line: "Exchange files · use your programs, files and accounts". */
const allOf = (system: ComputerSystem, level: ComputerLevel): string =>
  level === "lend"
    ? "Its power, in a closed space"
    : levelsOn(system)
        .slice(0, levelsOn(system).indexOf(level) + 1)
        .map((one, index) => {
          const title = LEVEL_TITLE[one];
          return index === 0 ? title : `${title.charAt(0).toLowerCase()}${title.slice(1)}`;
        })
        .join(" · ");

/** What is not closed yet, or not for sure, on a computer that only exchanges files; empty where all is. */
function closingWords(one: ComputerView, mateName: string): string {
  const { levelEnding, levelUnkept, ran, system } = one.computer;
  if (levelEnding === true) return "What it ran there before is still ending.";
  if (levelUnkept === true) {
    return `${sentenceCase(YOURS[system])} couldn't save that, so a restart may let ${mateName} run programs again. It keeps trying.`;
  }
  return ran === true
    ? "What it ran there before may have left something running, and what it changed stays."
    : "";
}

const gigabytes = (bytes: number): string => `${(bytes / 1e9).toFixed(1)} GB`;

/** What the closed space holds, or that this computer can't close it. */
const spaceWords = ({ confined, space }: ComputerView["computer"]): string =>
  confined
    ? `Nothing of yours is in it.${space === undefined || space.bytes === 0 ? "" : ` It takes ${gigabytes(space.bytes)} there, ${gigabytes(space.free)} are free.`}`
    : "This Mac couldn't close the space, so nothing runs there.";

const sentenceCase = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

export function MayDo({
  one,
  mateName,
  others,
  linesFor,
  onAct,
  opened,
}: {
  readonly one: ComputerView;
  readonly mateName: string;
  readonly others: Others;
  readonly linesFor: LinesFor;
  readonly onAct: ComputerAct;
  /** As a press left it: its boxes open, or more ticked and the line for it shown. */
  readonly opened?: { readonly changing?: boolean; readonly raising?: ComputerLevel } | undefined;
}) {
  const { allowed, apps, appsOffUnkept, name, system } = one.computer;
  const may = computerLevelOf(one.computer);
  const levels = levelsOn(system);
  const level = may === "before" || may === "unknown" ? undefined : may;
  const at = level === undefined ? -1 : levels.indexOf(level);
  const [raising, setRaising] = useState(opened?.raising);
  const [changing, setChanging] = useState(opened?.changing === true || raising !== undefined);
  // The computer now allows what was ticked: there is nothing left to allow there.
  if (
    raising !== undefined &&
    (raising === "lend" ? level === "lend" : level !== "lend" && at >= levels.indexOf(raising))
  ) {
    setRaising(undefined);
    setChanging(false);
  }
  const { busy, refused, press } = useComputerPress(
    onAct,
    `${mateName} did not answer, so this may not have changed there. Try again.`,
  );
  const ask = useAppsAsk(one, onAct);
  const here = one.presence === "here";
  const closing = closingWords(one, mateName);
  // What macOS still withholds stands in the boxes, so they are open until it is settled.
  const wants = here && level === "apps" && apps !== "on";
  const open = changing || wants;
  const pick = (next: ComputerLevel) => {
    if (levels.indexOf(next) > at) return setRaising(next);
    setRaising(undefined);
    if (next === level) return;
    press(next === "programs" ? { kind: "apps", on: false } : { kind: "files-only" });
  };
  return (
    <PanelGroup data-zerops-computer-may={may} title={`What ${mateName} may do`}>
      <PanelRows>
        {may === "unknown" ? (
          <Row
            lead={
              <LogoTile>
                <CircleAlertIcon />
              </LogoTile>
            }
            line="This page is older than the program on that computer. Reload the page. Stop and Forget work all the same."
            lineWraps
            title="What is allowed there can't be read"
            titleWraps
          />
        ) : null}
        {may === "before" ? (
          <>
            <Row
              lead={
                <LogoTile>
                  <FolderIcon />
                </LogoTile>
              }
              line={`${mateName} runs programs there from its own folder. That's where it works, not a lock on your other files, as this page once said.`}
              lineWraps
              title="Nothing changed here"
            />
            {apps === "none" ? null : <AppsRow onAct={onAct} one={one} />}
            <Fold show={raising === undefined}>
              <div className="flex flex-wrap gap-2 ps-13 pe-2.5 pb-2">
                <Button
                  disabled={!here || busy}
                  onClick={() => setRaising("programs")}
                  size="sm"
                  variant="secondary"
                >
                  {`Let ${mateName} use my programs and files`}
                </Button>
                <Button
                  aria-busy={busy || undefined}
                  disabled={!here || busy}
                  onClick={() => press({ kind: "files-only" })}
                  size="sm"
                  variant="ghost"
                >
                  <SpinnerOver waitsFor={busy ? "Closing everything else" : undefined}>
                    Only exchange files
                  </SpinnerOver>
                </Button>
              </div>
            </Fold>
          </>
        ) : null}
        {level === undefined ? null : (
          <>
            <Row
              control={
                <Button
                  aria-expanded={open}
                  disabled={wants}
                  onClick={() => {
                    setChanging(!open);
                    setRaising(undefined);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {open ? "Close" : "Change"}
                </Button>
              }
              controlStays
              data-zerops-computer-allowed={level}
              lead={
                <LogoTile>
                  <LaptopIcon />
                </LogoTile>
              }
              line={
                one.presence === "away"
                  ? "As it said when it was last here. You may have taken some of it back since."
                  : level === "files"
                    ? open
                      ? undefined
                      : `Everything else stays closed. ${closing}`.trim()
                    : level === "lend"
                      ? spaceWords(one.computer)
                      : allowed === undefined
                        ? undefined
                        : `Allowed on that computer on ${dayWords(allowed.at, "dayYear")} by ${allowed.by}.`
              }
              lineWraps
              title={allOf(system, level)}
              titleWraps
            />
            {level === "programs" && appsOffUnkept === true && here ? (
              <Row
                data-zerops-computer-unkept=""
                lead={
                  <LogoTile>
                    <CircleAlertIcon />
                  </LogoTile>
                }
                line={ask.line}
                lineWraps
                title="See and use apps"
              />
            ) : null}
            <Fold show={open && level === "lend"}>
              <div className="flex flex-wrap gap-2 ps-13 pe-2.5 pb-2">
                <Button
                  disabled={!here || busy}
                  onClick={() => setRaising("programs")}
                  size="sm"
                  variant="secondary"
                >
                  {`Let ${mateName} use my programs and files`}
                </Button>
                <Button
                  aria-busy={busy || undefined}
                  disabled={!here || busy}
                  onClick={() => press({ kind: "files-only" })}
                  size="sm"
                  variant="ghost"
                >
                  <SpinnerOver waitsFor={busy ? "Closing everything else" : undefined}>
                    Only exchange files
                  </SpinnerOver>
                </Button>
              </div>
            </Fold>
            <Fold show={open && level !== "lend"}>
              <LevelRows
                apps={wants ? { line: ask.line, control: ask.again } : undefined}
                brought={level === "files" && raising === "apps"}
                busy={busy || one.presence === "asking"}
                closing={closing}
                level={level}
                mateName={mateName}
                onLevel={pick}
                raising={raising === "lend" ? undefined : raising}
                still={one.presence === "away" ? "You can change this once it's back." : undefined}
                system={system}
              />
              {system === "mac" && here ? (
                <div className="ps-13 pe-2.5 pb-2">
                  <Button onClick={() => setRaising("lend")} size="sm" variant="ghost">
                    Lend only its power instead
                  </Button>
                </div>
              ) : null}
            </Fold>
          </>
        )}
        {refused === undefined ? null : (
          <Text className="block px-2.5 pb-2" role="alert" variant="error">
            {refused}
          </Text>
        )}
        <Fold show={raising !== undefined}>
          <Text className="block px-2.5 pt-2" render={<p />} variant="remark">
            {`Allow it on ${name} itself. Until then ${level === "files" ? "it only exchanges files" : "nothing changes"}.`}
          </Text>
          <ConnectSteps again={name} asks lines={linesFor(raising)} system={system} />
        </Fold>
        <OthersRow
          filesOnly={level === "files" && raising === undefined}
          lent={raising === undefined ? level === "lend" : raising === "lend"}
          mateName={mateName}
          others={others}
        />
      </PanelRows>
    </PanelGroup>
  );
}
