/**
 * One draft's reply head (product.md, One draft): on the author's newest reply of a ready Draft,
 * Try and Accept ▾ beside its number; what it reads and presses is `useReplyHeadDraft`'s.
 */
import { ChevronDownIcon, PlayIcon } from "lucide-react";
import { useState } from "react";

import { Group } from "~/components/ui/group";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "~/components/ui/menu";
import { useReplyHeadDraft, type HeadedDraft, type ReplyConversation } from "./replyHeads";
import { ConfirmDialog } from "../ConfirmDialog";
import { Button } from "../ui/button";
import { Text } from "../ui/text";
import { REPLY_HEAD_WORDS } from "./replyHead.logic";

/** The reply head's right side for its Draft: Try, and Accept ▾ while this reply's save is what HQ would take. */
export function ReplyHeadDraft({
  appId,
  number,
  head,
  conversation,
}: HeadedDraft & {
  /** The conversation the reply stands in: Try opens beside it. */
  readonly conversation: ReplyConversation | null | undefined;
}) {
  const read = useReplyHeadDraft({ appId, number, head, conversation });
  const [confirming, setConfirming] = useState(false);
  const { tryIt, lead, choices, held } = read;
  const send = (choice: (typeof choices)[number]) =>
    choice === "release" ? setConfirming(true) : read.press(choice);
  const said = read.said === undefined ? undefined : { line: read.said };
  return (
    <span className="inline-flex min-w-0 items-center gap-1" data-reply-head={number}>
      {tryIt === undefined ? null : (
        <Button data-reply-try="" onClick={tryIt} size="xs" variant="ghost">
          <PlayIcon />
          {REPLY_HEAD_WORDS.try}
        </Button>
      )}
      {lead === undefined ? null : (
        <Group data-reply-accept={lead}>
          <Button
            disabled={held !== undefined}
            onClick={() => send(lead)}
            size="xs"
            title={held}
            variant="primary"
          >
            <span className="sm:hidden">{REPLY_HEAD_WORDS[lead].short}</span>
            <span className="max-sm:hidden">{REPLY_HEAD_WORDS[lead].label}</span>
          </Button>
          <Menu modal={false}>
            <MenuTrigger
              render={
                <Button
                  aria-label={REPLY_HEAD_WORDS.menu(number)}
                  disabled={held !== undefined}
                  size="icon-xs"
                  variant="primary"
                />
              }
            >
              <ChevronDownIcon />
            </MenuTrigger>
            <MenuPopup align="end" className="w-80 max-w-[calc(100vw-2rem)]">
              <MenuGroup>
                <MenuGroupLabel>{REPLY_HEAD_WORDS.menu(number)}</MenuGroupLabel>
                {choices.map((choice) => (
                  <MenuItem
                    className="items-start"
                    data-accept-choice={choice}
                    key={choice}
                    onClick={() => send(choice)}
                  >
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="font-medium">{REPLY_HEAD_WORDS[choice].menu}</span>
                      <Text variant="note">{REPLY_HEAD_WORDS[choice].tip(number)}</Text>
                    </span>
                  </MenuItem>
                ))}
              </MenuGroup>
            </MenuPopup>
          </Menu>
        </Group>
      )}
      {said === undefined ? null : (
        <Text className="max-sm:hidden" data-reply-said="" variant="note">
          {said.line}
        </Text>
      )}
      <ConfirmDialog
        confirm={REPLY_HEAD_WORDS.release.confirm}
        description={REPLY_HEAD_WORDS.release.description(number)}
        onConfirm={() => read.press("release")}
        onOpenChange={setConfirming}
        open={confirming}
        title={REPLY_HEAD_WORDS.release.title(number)}
        tone="primary"
      />
    </span>
  );
}
