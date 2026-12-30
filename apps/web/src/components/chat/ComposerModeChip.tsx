/**
 * The composer's one mode control (`~/zerops/composerTask`): a quiet chip naming the mode, opening a
 * menu of Chat and the two ways to put a task on the Board, each with its line. In a manual task the
 * menu also holds who takes it and Urgent, and the chip names a choice that is not the default, so
 * the toolbar never grows a second control.
 */
import { ChevronDownIcon, SquareKanbanIcon } from "lucide-react";

import type { BoardFace } from "~/zerops/useBoardTasks";

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Menu,
  MenuCheckboxItem,
  MenuItemText,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSwitch,
  MenuTrigger,
} from "../ui/menu";
import { MateFace } from "../zerops/primitives/MateFace";
import {
  ANY_MATE_NORMAL,
  composerModeChip,
  composerModeEntries,
  type ComposerMode,
  type ComposerTaskChoice,
  type ComposerTaskTaker,
} from "~/zerops/composerTask";

const ANY = "any";

function TakerFace({ face }: { readonly face: BoardFace }) {
  return <MateFace shape={face.shape} size={16} state="idle" tint={face.tint} />;
}

/**
 * The chip's place while what the person may do on the Board is still read: its own box in Chat,
 * unseen. Come late into no place, it pushed the presses beside it 67 px left on every page load.
 */
export function ComposerModeRoom() {
  return (
    <span aria-hidden="true" className="invisible flex min-w-0">
      <Button
        className="min-w-0 shrink"
        size="xs"
        tabIndex={-1}
        type="button"
        variant="ghost-muted"
      >
        <span className="truncate">{composerModeChip("chat", "", ANY_MATE_NORMAL).label}</span>
        <ChevronDownIcon />
      </Button>
    </span>
  );
}

export function ComposerModeChip({
  mode,
  mateName,
  choice,
  takers,
  disabled,
  onMode,
  onChoice,
}: {
  readonly mode: ComposerMode;
  readonly mateName: string;
  readonly choice: ComposerTaskChoice;
  /** The application's Mates a manual task may name to take it. */
  readonly takers: ReadonlyArray<ComposerTaskTaker>;
  readonly disabled: boolean;
  readonly onMode: (mode: ComposerMode) => void;
  readonly onChoice: (choice: ComposerTaskChoice) => void;
}) {
  const chip = composerModeChip(mode, mateName, choice);
  const named =
    chip.forMate === null ? undefined : takers.find((taker) => taker.projectId === chip.forMate);
  return (
    <Menu modal={false}>
      <MenuTrigger
        data-chat-composer-mode={mode}
        disabled={disabled}
        render={<Button className="min-w-0 shrink" size="xs" type="button" variant="ghost-muted" />}
      >
        {mode === "chat" ? null : <SquareKanbanIcon aria-hidden="true" />}
        <span className="truncate">{chip.label}</span>
        {named === undefined ? null : <TakerFace face={named.face} />}
        {chip.urgent ? <Badge tone="warning">Urgent</Badge> : null}
        <ChevronDownIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="start" data-chat-composer-mode-menu="" side="top" width="fit">
        <MenuRadioGroup onValueChange={(next) => onMode(next as ComposerMode)} value={mode}>
          {composerModeEntries(mateName).map((entry) => (
            <MenuRadioItem
              aria-describedby={`composer-mode-${entry.mode}`}
              key={entry.mode}
              value={entry.mode}
            >
              <MenuItemText
                description={entry.line}
                descriptionId={`composer-mode-${entry.mode}`}
                label={entry.label}
              />
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        {chip.taskChoices ? (
          <>
            <MenuSeparator />
            <MenuSwitch
              label="For"
              onValueChange={(value) =>
                onChoice({ ...choice, forMate: value === ANY ? null : (value as string) })
              }
              value={choice.forMate ?? ANY}
            >
              <MenuRadioItem closeOnClick={false} value={ANY} variant="segment">
                Any Mate
              </MenuRadioItem>
              {takers.map((taker) => (
                <MenuRadioItem
                  closeOnClick={false}
                  key={taker.projectId}
                  value={taker.projectId}
                  variant="segment"
                >
                  {taker.face.name}
                </MenuRadioItem>
              ))}
            </MenuSwitch>
            <MenuCheckboxItem
              aria-describedby="composer-task-urgent"
              checked={choice.urgent}
              closeOnClick={false}
              onCheckedChange={(urgent) => onChoice({ ...choice, urgent })}
              variant="switch"
            >
              <MenuItemText
                description="Goes first in Backlog."
                descriptionId="composer-task-urgent"
                label="Urgent"
              />
            </MenuCheckboxItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}
