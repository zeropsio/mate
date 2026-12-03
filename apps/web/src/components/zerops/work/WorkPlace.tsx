import { WORK_PLACE_WORDS } from "@t3tools/client-runtime/zerops";
import type { ComponentProps } from "react";

import { InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import type { WorkLook } from "~/rightPanelStore";
import { previewWindowLocation, usePreviewWindowSource } from "~/zerops/previewWindowLocation";

import { PreviewFrame } from "../preview/PreviewFrame";
import { lookTarget } from "../preview/preview.logic";
import { WorkPlaceLine } from "./WorkPlaceLine";
import type { WorkPlaceChoice } from "./workPlace.logic";

export function WorkPlace({
  choice,
  line,
  ...picture
}: Pick<
  Extract<ComponentProps<typeof PreviewFrame>, { size: "picture" }>,
  "fullPage" | "onOpen" | "onStart"
> & {
  readonly choice: WorkPlaceChoice | null;
  readonly line?: Omit<ComponentProps<typeof WorkPlaceLine>, "picture"> | undefined;
}) {
  if (choice === null) return null;
  const heading =
    line === undefined ? null : (
      <WorkPlaceLine
        {...line}
        picture={choice.kind === "picture"}
        words={choice.words ?? line.words}
      />
    );
  return (
    <div className="min-w-0 space-y-1.5" data-slot="work-place" data-work-place={choice.kind}>
      {heading}
      {choice.kind === "quiet" ? (
        heading === null && choice.words !== undefined ? (
          <Text render={<p />} variant="meta">
            {choice.words}
          </Text>
        ) : null
      ) : (
        <>
          <PreviewFrame {...picture} address={choice.address} size="picture" work={choice.work} />
          {choice.address === undefined ? null : (
            <Text render={<p />} variant="remark">
              Not showing?{" "}
              <InlineButton
                render={<a href={choice.address.url} rel="noreferrer" target="_blank" />}
              >
                {WORK_PLACE_WORDS.openInNewTab} ↗
              </InlineButton>
            </Text>
          )}
        </>
      )}
    </div>
  );
}

export function ApplicationWorkPlace({
  groupId,
  choice,
  onLook,
  line,
}: {
  readonly groupId: string;
  readonly choice: WorkPlaceChoice;
  readonly onLook: (look: WorkLook) => void;
  readonly line: NonNullable<ComponentProps<typeof WorkPlace>["line"]>;
}) {
  const source = usePreviewWindowSource();
  const look =
    choice.kind === "picture" && choice.address !== undefined
      ? lookTarget(choice.address)
      : undefined;
  return (
    <WorkPlace
      choice={choice}
      fullPage={previewWindowLocation(groupId, look?.host, source, look?.work)}
      line={line}
      onOpen={look === undefined ? undefined : () => onLook(look)}
    />
  );
}
