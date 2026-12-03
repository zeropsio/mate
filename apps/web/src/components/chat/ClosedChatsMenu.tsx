import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";

import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { MenuGroup, MenuGroupLabel, MenuItem, MenuItemLabel } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { useThreadActions } from "~/hooks/useThreadActions";
import { stackedThreadToast, toastManager } from "~/lib/toasts";
import { useMateArchive } from "~/zerops/mateArchive";
import { lineClosedChats, type LineClosedChats } from "./ConversationStrip.logic";

export function ClosedChatsMenuGroup({
  model: { chats, status },
  onReopen,
  onRetry,
}: {
  readonly model: LineClosedChats;
  readonly onReopen: (threadId: ThreadId) => void;
  readonly onRetry?: (() => void) | undefined;
}) {
  return (
    <MenuGroup>
      <MenuGroupLabel>Closed chats</MenuGroupLabel>
      {chats.map(({ id, title }) => (
        <MenuItem aria-label={`Reopen ${title}`} key={id} onClick={() => onReopen(id)}>
          <MenuItemLabel className="flex-1">{title}</MenuItemLabel>
          <Text className="shrink-0" variant="note">
            Reopen
          </Text>
        </MenuItem>
      ))}
      {status.kind === "empty" ? (
        <EmptyState className="mx-2 my-1" size="line">
          No closed chats.
        </EmptyState>
      ) : null}
      {status.kind === "loading" ? (
        <Loading className="mx-2 my-1" label="Reading closed chats" shape="words" />
      ) : null}
      {status.kind === "unavailable" ? (
        <>
          <Failure cause="Couldn't load closed chats" className="mx-2 my-1" size="line">
            {status.message}
          </Failure>
          {onRetry === undefined ? null : (
            <MenuItem closeOnClick={false} onClick={onRetry}>
              Try again
            </MenuItem>
          )}
        </>
      ) : null}
    </MenuGroup>
  );
}

export function ClosedChatsMenu({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const { reading, connected, retry } = useMateArchive(environmentId);
  const { unarchiveThread } = useThreadActions();
  const reopen = async (threadId: ThreadId) => {
    const result = await unarchiveThread(scopeThreadRef(environmentId, threadId), {
      navigate: true,
    });
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Couldn't reopen the chat",
          description: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  };
  return (
    <ClosedChatsMenuGroup
      model={lineClosedChats(reading, connected)}
      onReopen={(threadId) => void reopen(threadId)}
      onRetry={retry}
    />
  );
}
