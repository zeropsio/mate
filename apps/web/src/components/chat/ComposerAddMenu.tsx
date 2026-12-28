import { KeyRoundIcon, PaperclipIcon, PlusIcon } from "lucide-react";
import type { Ref } from "react";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";

/**
 * What the message box takes besides words, behind one plus: files and pictures, and a value for
 * the vault. Whatever opens from them is the caller's (`ComposerAddButton`).
 */
export function ComposerAddMenu({
  ref,
  filesDisabled = false,
  onFiles,
  onSecret,
}: {
  /** The press, which the secret's card opens on. */
  readonly ref: Ref<HTMLButtonElement>;
  readonly filesDisabled?: boolean;
  readonly onFiles: () => void;
  readonly onSecret: () => void;
}) {
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            aria-label="Add files or a secret"
            data-chat-composer-add=""
            // The caret stays where it was in the text. Never on `pointerdown`, as the plain presses
            // beside it do: that takes the `mousedown` with it, which is what opens a menu.
            onMouseDown={(event) => event.preventDefault()}
            ref={ref}
            size="icon-sm"
            type="button"
            variant="ghost"
          />
        }
      >
        <PlusIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end" side="top" sideOffset={8}>
        <MenuItem disabled={filesDisabled} onClick={onFiles}>
          <PaperclipIcon aria-hidden="true" />
          Files or pictures
        </MenuItem>
        <MenuItem onClick={onSecret}>
          <KeyRoundIcon aria-hidden="true" />
          Secret for the vault
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
