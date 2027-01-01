/**
 * The Mate asks the person to connect one of the project's code repositories to GitHub, on the ask
 * card: the verb and the repository, the agent's why, and — while it waits — the picker that
 * connects it, with Not now beside it. Props only: the container reads the engine's record and HQ,
 * and tells the engine how it ended.
 */
import { ArrowUpRightIcon } from "lucide-react";
import { type ReactNode, use, useState } from "react";
import { ConversationWatchContext } from "~/components/chat/conversationWatch";

import { type AskState, NOT_NOW } from "../../ask/ask.logic";
import { AskCard, AskFooter } from "../../ask/AskCard";
import { Button, InlineButton } from "../../ui/button";
import { CodeSettingsLink } from "../CodeSettingsLink";
import { mirrorAskTitle } from "./mirrorAsk.logic";

interface MirrorAskCardProps {
  /** The ask's request: what the indicator's row lands on. */
  readonly askId: string;
  readonly repo: string;
  readonly reason: string | null;
  /** The card's state, from the engine's record and HQ (`mirrorAskState`). */
  readonly state: AskState;
  readonly mateName: string;
  /** While it waits: the picker that connects the repository. */
  readonly picker?: ReactNode;
  /**
   * The picker ends its own footer with the card's *Not now* (`GithubConnectPicker footerEnd`):
   * the card then draws no second footer under it while it waits.
   */
  readonly pickerFoots?: boolean;
  readonly remoteUrl: string | null;
  /** The application whose page lifts a stop, for a person HQ lets change it. */
  readonly settings?: string | undefined;
  readonly onNotNow: () => void;
  /** Its presses are HQ's: an Owner or Admin connects it from a conversation they only read. */
  readonly readerPresses?: boolean;
  /** Failed: tells the engine again. */
  readonly onRetry: () => void;
}

export function MirrorAskCard(props: MirrorAskCardProps) {
  const { readerPresses = false, state } = props;
  const watching = use(ConversationWatchContext) && !readerPresses;
  // In the conversation the picker opens under the card's line at its press, not before.
  const [picking, setPicking] = useState(false);
  const picker = !watching && state.kind === "waiting" && picking ? props.picker : null;
  const settings =
    props.settings === undefined ? null : (
      <CodeSettingsLink appId={props.settings} words="Open the project" />
    );
  const action =
    state.kind === "failed" ? (
      <Button onClick={props.onRetry} size="md" variant="secondary">
        Try again
      </Button>
    ) : state.kind === "othersToAnswer" ? (
      <>
        {props.remoteUrl === null ? null : settings}
        {readerPresses || state.endsItself === true ? null : (
          <Button onClick={props.onNotNow} size="md" variant="ghost">
            {NOT_NOW}
          </Button>
        )}
      </>
    ) : state.kind === "done" && props.remoteUrl !== null ? (
      <>
        <InlineButton render={<a href={props.remoteUrl} rel="noreferrer" target="_blank" />}>
          Open on GitHub
          <ArrowUpRightIcon aria-hidden="true" />
        </InlineButton>
        {state.told === null ? null : settings}
      </>
    ) : undefined;
  return (
    <div data-mirror-request={props.repo} data-mirror-request-face={state.kind}>
      <AskCard
        askId={props.askId}
        // Not now is the Mate's own person's: it is said to the Mate.
        onNotNow={readerPresses ? undefined : props.onNotNow}
        footer={
          props.pickerFoots === true && picker !== null ? null : (
            <AskFooter
              action={action}
              main={picker === null ? { label: "Connect…", onPress: () => setPicking(true) } : null}
              readerPresses={readerPresses}
              state={state}
            />
          )
        }
        kind="mirror"
        readerPresses={readerPresses}
        state={state.kind}
        title={mirrorAskTitle(props.repo)}
        where={{ scope: "project", detail: props.repo }}
        why={props.reason === null ? null : { who: props.mateName, words: props.reason }}
      >
        {picker}
      </AskCard>
    </div>
  );
}
