/**
 * One changed file as every list of a change's files draws it: a 40 px row with its mark, its
 * folder quiet and its name strong (the folder gives way first), what it adds and takes, and a
 * chevron. Its press is its list's: Changes opens the file's diff under it (as a disclosure's
 * trigger, `render`), Files opens the file.
 */
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { changeFileParts } from "@t3tools/client-runtime/zerops";
import { ChevronRightIcon, FileIcon, FileImageIcon } from "lucide-react";

import { DiffStat } from "~/components/ui/diff-stat";
import { TooltipWhole } from "~/components/ui/tooltip";

import { changeFileKind } from "./changeFiles.logic";

interface ChangeFileRowProps extends Omit<useRender.ComponentProps<"button">, "children"> {
  readonly path: string;
  readonly additions: number;
  readonly deletions: number;
}

export function ChangeFileRow({
  path,
  additions,
  deletions,
  render,
  ...props
}: ChangeFileRowProps) {
  const { dir, name } = changeFileParts(path);
  const Mark = changeFileKind(path) === "pictures" ? FileImageIcon : FileIcon;
  const children = (
    <>
      <Mark aria-hidden="true" className="size-4 text-muted-foreground" />
      {/* A long path gives way from its folder first: the file's own name stays in sight. */}
      <TooltipWhole render={<span className="flex min-w-0" />} whole={path}>
        <span className="min-w-0 shrink-[100] truncate text-muted-foreground">{dir}</span>
        <span className="min-w-0 truncate">{name}</span>
      </TooltipWhole>
      {/* Its own cell, even where it draws nothing (a picture): the chevron keeps its column. */}
      <span className="flex justify-end">
        <DiffStat additions={additions} deletions={deletions} />
      </span>
      <span className="flex text-muted-foreground transition-[rotate] duration-200 ease-out-strong in-aria-expanded:rotate-90 motion-reduce:transition-none">
        <ChevronRightIcon aria-hidden="true" className="size-3.5" />
      </span>
    </>
  );
  return useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(
      {
        className:
          "grid h-10 w-full min-w-0 grid-cols-[16px_minmax(0,1fr)_auto_16px] items-center gap-x-2.5 rounded-control px-2.5 text-start text-body outline-none transition-colors duration-150 hover:bg-item-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        children,
      },
      props,
    ),
  });
}
