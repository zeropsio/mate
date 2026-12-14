/**
 * One draft's reply head (product.md, One draft): on the author's newest reply of a ready Draft,
 * Try and Accept ▾ beside its number; what it reads and presses is `useReplyHeadDraft`'s.
 */
import { ChevronDownIcon, PlayIcon } from "lucide-react";

import { Group } from "~/components/ui/group";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "~/components/ui/menu";
import { changeCardId } from "../ask/askReveal";
import { useReplyHeadDraft, type HeadedDraft, type ReplyConversation } from "./replyHeads";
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
  const { tryIt, lead, choices, held } = read;
  // Why a press is held, else what HQ answered it: said at every width, a phone included.
  const note = held ?? read.said;
  // The head is its Draft's control while it decides: a reveal of the Draft (its number pressed
  // elsewhere, Needs you) finds and rings it here, as it would the card (`SightedCard`); its row
  // claims the Draft then (`rowCardAnchors`). A Try-only head leaves that to the card.
  return (
    <span
      {...(head.decides
        ? { "data-ask-density": "full", "data-ask-id": changeCardId({ groupId: appId, number }) }
        : {})}
    >
      <span
        className="inline-flex min-w-0 flex-wrap items-center justify-end gap-1"
        data-reply-head={number}
      >
        {tryIt === undefined ? null : (
          <Button data-reply-try="" onClick={tryIt} size="xs" variant="ghost">
            <PlayIcon />
            {REPLY_HEAD_WORDS.try}
          </Button>
        )}
        {lead === undefined || head.includes === undefined ? null : (
          <Text data-reply-includes="" variant="note">
            {REPLY_HEAD_WORDS.includes(head.includes)}
          </Text>
        )}
        {lead === undefined ? null : (
          <Group data-reply-accept={lead}>
            <Button
              disabled={held !== undefined || read.pending}
              onClick={() => read.press(lead)}
              size="xs"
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
                    disabled={held !== undefined || read.pending}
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
                      onClick={() => read.press(choice)}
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
        {note === undefined ? null : (
          <Text className="max-sm:basis-full max-sm:text-right" data-reply-said="" variant="note">
            {note}
          </Text>
        )}
      </span>
    </span>
  );
}
