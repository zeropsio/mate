import {
  repositoryStorage,
  type RepositoryStorageFacts,
} from "@t3tools/client-runtime/zerops/gitBrowse/home";
import type { ReactNode } from "react";
import { Badge } from "~/components/ui/badge";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { Text } from "~/components/ui/text";
import { Meter } from "~/components/ui/meter";

/** How full a repository is, as its attention: near its limit warns, at it pushes already fail. */
export const STORAGE_TONE = { room: undefined, near: "warning", full: "danger" } as const;

/** One HQ repository's storage, under its heading, with its limit's control where one is offered. */
export function GitRepositoryStorage({
  storage,
  control,
  priced = false,
  ruled = true,
}: {
  readonly storage: RepositoryStorageFacts;
  readonly control?: ReactNode;
  /** What Zerops bills for it, said to who decides its limit (the price is theirs to weigh). */
  readonly priced?: boolean;
  /** Near its limit, says what the limit does to a push; `false` where its frame says so already. */
  readonly ruled?: boolean;
}) {
  const said = repositoryStorage(storage);
  const tone = said.fill === null ? undefined : STORAGE_TONE[said.fill];
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Text variant="note">
          <Tooltip>
            <TooltipTrigger render={<span tabIndex={0} />}>{said.line}</TooltipTrigger>
            <TooltipPopup variant="rich">{said.hint}</TooltipPopup>
          </Tooltip>
        </Text>
        {control}
      </div>
      {storage?.usedBytes == null ? null : (
        <Meter
          size="sm"
          tone={tone ?? "neutral"}
          label="Storage used"
          value={storage.usedBytes / storage.limitBytes}
        />
      )}
      {!ruled || said.consequence === null ? null : <Text variant="note">{said.consequence}</Text>}
      {!priced || said.billed === null ? null : <Text variant="note">{said.billed.line}</Text>}
      {said.large ? (
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">Large repository</Badge>
          <Text variant="note">Starting a new workspace may take longer.</Text>
        </div>
      ) : null}
    </div>
  );
}
