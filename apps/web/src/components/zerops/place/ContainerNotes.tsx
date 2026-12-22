/**
 * What a person sees of the comments that say which parts may run in several containers
 * (`containerNote.logic`): the ticked line that sends their Mate to get the rest ready, the parts a
 * release moves with *Keep*, and on Production's page the parts still on one with *Ask*.
 */
import { useState, type ReactNode } from "react";

import { moveWords, READY_WORDS as WORDS, type ContainerMove } from "~/zerops/containerNote.logic";

import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Checkbox } from "../../ui/checkbox";
import { List } from "../../ui/list";
import { Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import { Text } from "../../ui/text";

/** Ticked, the press also sends the person's Mate to get the parts ready. */
export function ReadyTick({
  mate,
  parts,
  disabled,
}: {
  readonly mate: string;
  readonly parts: ReadonlyArray<string>;
  readonly disabled?: boolean | undefined;
}) {
  const [checked, setChecked] = useState(true);
  return (
    <label className="flex cursor-pointer items-start gap-2 text-body" data-ready-tick="">
      <Checkbox
        checked={checked}
        className="mt-px"
        disabled={disabled}
        onCheckedChange={(next) => setChecked(next === true)}
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{WORDS.tick(mate, parts)}</span>
        <Text render={<span />} variant="note">
          {WORDS.until(parts.length)}
        </Text>
      </span>
    </label>
  );
}

/** Only what the release moves, each with why and *Keep* for this release; nothing where nothing moves. */
export function ContainerMoves({
  moves,
  children,
}: {
  readonly moves: ReadonlyArray<ContainerMove>;
  /** The ticked line, where the release leaves a part on one that a Mate can get ready. */
  readonly children?: ReactNode;
}) {
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const press = (hostname: string) =>
    setKept((now) => {
      const next = new Set(now);
      if (!next.delete(hostname)) next.add(hostname);
      return next;
    });
  return (
    <div className="grid min-w-0 gap-2" data-container-moves="">
      <div className="-mx-3">
        <List>
          {moves.map((move) => {
            const stays = kept.has(move.hostname);
            return (
              <Row
                control={
                  move.kind === "new" ? undefined : (
                    <Button onClick={() => press(move.hostname)} size="sm" variant="secondary">
                      {stays ? "Undo" : `Keep ${move.from}`}
                    </Button>
                  )
                }
                controlStays
                key={move.hostname}
                line={move.why}
                lineWraps
                size="sm"
                title={moveWords(move, stays)}
              />
            );
          })}
        </List>
      </div>
      {children}
    </div>
  );
}

/** Where the ask stands: not sent, the Mate at work, or waiting for the person to sign it in. */
export type ReadyAskState = "offer" | "working" | "signed-out";

/** On Production's page, under its services: the parts on one that a Mate can get ready. */
export function PartsOnOne({
  mate,
  parts,
  state,
  onAsk,
  onSignIn,
}: {
  readonly mate: string;
  readonly parts: ReadonlyArray<{ readonly hostname: string; readonly why: string }>;
  readonly state: ReadyAskState;
  readonly onAsk: () => void;
  readonly onSignIn: () => void;
}) {
  const alone = parts.length === 1;
  return (
    <Card size="rows">
      <List>
        <Row
          control={
            state === "working" ? undefined : (
              <Button onClick={state === "offer" ? onAsk : onSignIn} size="sm" variant="secondary">
                {state === "offer" ? WORDS.ask(mate) : "Sign in"}
              </Button>
            )
          }
          controlStays
          data-parts-on-one={state}
          line={
            <>
              {parts.map(({ hostname, why }) => (
                <span className="block" key={hostname}>
                  {alone ? why : `${hostname}: ${why}`}
                </span>
              ))}
              <span className="block">{WORDS.risk(parts.length)}</span>
              {state === "offer" ? null : (
                <span className="mt-1 flex items-center gap-1.5 text-foreground">
                  {state === "working" ? <Spinner size="xs" /> : null}
                  {state === "working" ? WORDS.working(mate) : WORDS.signedOut(mate)}
                </span>
              )}
            </>
          }
          lineWraps
          size="sm"
          title={WORDS.runs(parts.map(({ hostname }) => hostname))}
        />
      </List>
    </Card>
  );
}
