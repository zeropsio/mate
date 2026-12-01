import { PaperclipIcon } from "lucide-react";
import type { RefObject } from "react";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/**
 * The way to attach where nothing is dropped or pasted, as on a phone. `pictures`: only pictures go
 * (a New task's brief), and the picker offers only them.
 */
export function ComposerAttachFilesButton({
  disabled,
  pictures = false,
  pickerRef,
  onFiles,
}: {
  readonly disabled: boolean;
  readonly pictures?: boolean;
  readonly pickerRef: RefObject<HTMLInputElement | null>;
  readonly onFiles: (files: File[]) => void;
}) {
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={pictures ? "Attach pictures" : "Attach files"}
              data-chat-composer-attach=""
              disabled={disabled}
              // The caret stays where it was in the text, and a phone's composer
              // stays open under the picker.
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => pickerRef.current?.click()}
            >
              <PaperclipIcon aria-hidden="true" />
            </Button>
          }
        />
        <TooltipPopup side="top">
          {pictures ? "Attach pictures" : "Attach files or pictures"}
        </TooltipPopup>
      </Tooltip>
      <input
        ref={pickerRef}
        type="file"
        multiple
        {...(pictures ? { accept: "image/*" } : {})}
        hidden
        tabIndex={-1}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          // Cleared, so the same file picked again is a change again.
          event.currentTarget.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
    </>
  );
}
