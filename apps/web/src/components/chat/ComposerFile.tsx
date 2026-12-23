/**
 * A file where it sits in the composer's text: a quiet chip with the file's
 * icon, its whole name and its size. While it uploads the size gives way to how far along it is; a failed upload
 * offers to try again; its × (or Backspace and Delete on it) removes it. It
 * is a Lexical decorator's content, so it reads what it shows from the
 * composer, by the file's id.
 */
import { RotateCcwIcon, XIcon } from "lucide-react";
import { createContext, use, type KeyboardEvent } from "react";

import { useTheme } from "~/hooks/useTheme";
import { formatAttachmentUploadProgress } from "~/lib/attachmentUploadState";
import { fileChipName, SENT_FILE_NAME_CHARS } from "~/lib/composerFiles";
import { cn } from "~/lib/utils";
import { inferEntryKindFromPath } from "../../pierre-icons";
import { Button } from "../ui/button";
import { PictureFrame } from "../ui/picture-frame";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { formatPictureBytes } from "./ComposerPictureView";
import { PierreEntryIcon } from "./PierreEntryIcon";

/** What the text shows of a file: everything but its bytes. */
export interface ComposerFileView {
  readonly id: string;
  /** Its number among the files, in the order they sit. */
  readonly number: number;
  readonly name: string;
  readonly sizeBytes: number;
  readonly status: "uploading" | "ready" | "failed";
  /** How far the upload is, 0 to 1, while it uploads. */
  readonly progress: number;
}

export interface ComposerFilesValue {
  readonly files: ReadonlyMap<string, ComposerFileView>;
  readonly onRemoveFile: (id: string) => void;
  readonly onRetryFile: (id: string) => void;
}

const NO_FILES: ComposerFilesValue = {
  files: new Map(),
  onRemoveFile: () => {},
  onRetryFile: () => {},
};

export const ComposerFilesContext = createContext<ComposerFilesValue>(NO_FILES);

const FILE_NAME_CLASS_NAME = "text-line leading-4.5 font-medium";
const FILE_DETAIL_CLASS_NAME = "shrink-0 text-caption tabular-nums text-muted-foreground";

/** A sent file's face: its icon, its name and its size beside it. */
export function SentFileFace(props: {
  readonly name: string;
  readonly detail: string;
  readonly theme: "light" | "dark";
  /** The name stands whole however long, where another file of the message reads as it once cut. */
  readonly whole: boolean;
}) {
  const shown = props.whole ? props.name : fileChipName(props.name, SENT_FILE_NAME_CHARS);
  return (
    <>
      <PierreEntryIcon
        pathValue={props.name}
        kind={inferEntryKindFromPath(props.name)}
        theme={props.theme}
      />
      {shown === props.name ? (
        <span
          className={cn(FILE_NAME_CLASS_NAME, props.whole ? "min-w-0 wrap-anywhere" : "truncate")}
        >
          {shown}
        </span>
      ) : (
        // A name cut short shows whole on hover.
        <Tooltip>
          <TooltipTrigger render={<span className={cn(FILE_NAME_CLASS_NAME, "truncate")} />}>
            {shown}
          </TooltipTrigger>
          <TooltipPopup side="top">{props.name}</TooltipPopup>
        </Tooltip>
      )}
      <span className={FILE_DETAIL_CLASS_NAME}>{props.detail}</span>
    </>
  );
}

export function ComposerFile({ id }: { readonly id: string }) {
  const { files, onRemoveFile, onRetryFile } = use(ComposerFilesContext);
  const { resolvedTheme } = useTheme();
  const file = files.get(id);
  if (!file) return null;
  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    // The editor listens on its root: keys meant for the file stop here.
    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      event.stopPropagation();
      onRemoveFile(id);
    }
  };
  const detail =
    file.status === "uploading"
      ? formatAttachmentUploadProgress(file.progress)
      : file.status === "failed"
        ? "Not uploaded"
        : formatPictureBytes(file.sizeBytes);
  const retry =
    file.status === "failed" ? (
      <Button
        variant="secondary"
        size="icon-2xs"
        shape="round"
        aria-label={`Upload file ${file.number} again`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onRetryFile(id)}
      >
        <RotateCcwIcon aria-hidden="true" className="text-warning-foreground" />
      </Button>
    ) : null;
  return (
    // In a picture's frame, as tall as a picture, so a row of pictures and files reads as one
    // gallery; a ring when focused or picked, amber when its upload did not go through.
    <span
      className="group/file relative inline-flex min-h-20 w-42 max-w-full cursor-default rounded-control outline-none transition-shadow duration-150 ease-out-strong focus-visible:ring-2 focus-visible:ring-ring in-data-composer-chip-selected:ring-2 in-data-composer-chip-selected:ring-ring data-[status=failed]:ring-2 data-[status=failed]:ring-warning"
      data-composer-file={id}
      data-status={file.status}
      role="group"
      tabIndex={0}
      aria-label={`File ${file.number}, ${file.name}, ${formatPictureBytes(file.sizeBytes)}`}
      onKeyDown={onKeyDown}
    >
      <PictureFrame className="w-full" size="control">
        <span className="grid size-full grid-cols-[1fr_auto] content-between items-center gap-x-2 px-3 py-2.5 leading-normal text-foreground">
          <PierreEntryIcon
            pathValue={file.name}
            kind={inferEntryKindFromPath(file.name)}
            theme={resolvedTheme}
            className="size-5"
          />
          {/* The size stands beside the icon on every card, so a name may take the lines it needs
              and with two the card is still as tall as a picture. */}
          <span className={cn(FILE_NAME_CLASS_NAME, "col-span-2 row-start-2 mt-1 wrap-anywhere")}>
            {file.name}
          </span>
          <span
            className={cn(
              FILE_DETAIL_CLASS_NAME,
              "col-start-2 row-start-1 flex items-center gap-1.5 group-data-[status=failed]/file:text-warning-foreground",
            )}
          >
            {detail}
            {retry}
          </span>
        </span>
      </PictureFrame>
      <span className="absolute -top-2 -right-2 flex opacity-0 transition-opacity duration-150 ease-out-strong group-focus-within/file:opacity-100 group-hover/file:opacity-100 pointer-coarse:opacity-100">
        <Button
          variant="secondary"
          size="icon-2xs"
          shape="round"
          tabIndex={-1}
          aria-label={`Remove file ${file.number}`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onRemoveFile(id)}
        >
          <XIcon aria-hidden="true" />
        </Button>
      </span>
    </span>
  );
}
