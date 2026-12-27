import { PaperclipIcon } from "lucide-react";
import { type RefObject, useEffect } from "react";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/**
 * The way to attach where nothing is dropped or pasted, as on a phone. `pictures`: only pictures go
 * (a New task's brief), and the picker offers only them. `onPicking` hears the picker open and
 * close (files picked, or cancelled).
 */
export function ComposerAttachFilesButton({
  disabled,
  pictures = false,
  pickerRef,
  onFiles,
  onPicking,
}: {
  readonly disabled: boolean;
  readonly pictures?: boolean;
  readonly pickerRef: RefObject<HTMLInputElement | null>;
  readonly onFiles: (files: File[]) => void;
  readonly onPicking?: (open: boolean) => void;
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
              onClick={() => {
                const picker = pickerRef.current;
                if (!picker) return;
                onPicking?.(true);
                picker.click();
              }}
            >
              <PaperclipIcon aria-hidden="true" />
            </Button>
          }
        />
        <TooltipPopup side="top">
          {pictures ? "Attach pictures" : "Attach files or pictures"}
        </TooltipPopup>
      </Tooltip>
      <ComposerFilePicker
        onFiles={onFiles}
        pickerRef={pickerRef}
        pictures={pictures}
        {...(onPicking === undefined ? {} : { onPicking })}
      />
    </>
  );
}

/** The browser's own file picker, opened by a press on `pickerRef`. */
export function ComposerFilePicker({
  pictures = false,
  pickerRef,
  onFiles,
  onPicking,
}: {
  readonly pictures?: boolean;
  readonly pickerRef: RefObject<HTMLInputElement | null>;
  readonly onFiles: (files: File[]) => void;
  readonly onPicking?: (open: boolean) => void;
}) {
  // React wires no `cancel` on an input: the picker closed without files is heard here.
  useEffect(() => {
    const picker = pickerRef.current;
    if (!picker || !onPicking) return;
    const closed = () => onPicking(false);
    picker.addEventListener("cancel", closed);
    return () => picker.removeEventListener("cancel", closed);
  }, [pickerRef, onPicking]);

  return (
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
        onPicking?.(false);
        if (files.length > 0) onFiles(files);
      }}
    />
  );
}
