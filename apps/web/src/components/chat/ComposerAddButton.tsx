/**
 * What the message box takes besides words, behind one plus: files and pictures, and a value for
 * the vault, whose card opens over the box (`ComposerVaultAddPopup`). Where the conversation has no
 * vault there is only one thing to add, so the press is the paperclip itself.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { KeyRoundIcon, PaperclipIcon, PlusIcon } from "lucide-react";
import { useRef, useState, type Ref, type RefObject } from "react";

import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { ComposerVaultAddPopup, useVaultToAddTo } from "../zerops/vault/ComposerVaultAdd";
import { ComposerAttachFilesButton, ComposerFilePicker } from "./ComposerAttachFilesButton";

/** The plus and its two ways, whatever opens from them. */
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
            // The caret stays where it was in the text.
            onPointerDown={(event) => event.preventDefault()}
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

export function ComposerAddButton({
  environmentId,
  disabled,
  pickerRef,
  onFiles,
  onPicking,
  onVaultKey,
}: {
  readonly environmentId: EnvironmentId;
  /** No file goes with a message now. */
  readonly disabled: boolean;
  readonly pickerRef: RefObject<HTMLInputElement | null>;
  readonly onFiles: (files: File[]) => void;
  readonly onPicking: (open: boolean) => void;
  /** The key is in the vault: its `$NAME` goes into the message; false where it could not. */
  readonly onVaultKey: (key: string) => boolean;
}) {
  const vault = useVaultToAddTo(environmentId);
  const press = useRef<HTMLButtonElement | null>(null);
  const [adding, setAdding] = useState(false);
  if (vault === undefined)
    return (
      <ComposerAttachFilesButton
        disabled={disabled}
        onFiles={onFiles}
        onPicking={onPicking}
        pickerRef={pickerRef}
      />
    );
  return (
    <>
      <ComposerAddMenu
        filesDisabled={disabled}
        onFiles={() => {
          onPicking(true);
          pickerRef.current?.click();
        }}
        onSecret={() => setAdding(true)}
        ref={press}
      />
      <ComposerFilePicker onFiles={onFiles} onPicking={onPicking} pickerRef={pickerRef} />
      <ComposerVaultAddPopup
        anchor={press}
        onAdded={onVaultKey}
        onOpenChange={setAdding}
        open={adding}
        vault={vault}
      />
    </>
  );
}
