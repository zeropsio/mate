/**
 * A send ask as the conversation and Needs you draw it: the card with the picker's account and
 * repository choice while it offers one. What it reads and presses is its owner's
 * (`useGithubSendAsk`); this draws its answers.
 */
import { InlineButton } from "../../ui/button";
import { GithubRepositoryChoice } from "../github/GithubConnectPicker";
import { GithubSendAskCard } from "./GithubSendAskCard";
import {
  type GithubSendAskWhere,
  useGithubSendAsk,
  useGithubSendAskRecord,
} from "./useGithubSendAsk";

export function GithubSendAskCardContainer(props: GithubSendAskWhere) {
  const held = useGithubSendAskRecord(props);
  return held === null ? null : <GithubSendAsk {...held} />;
}

function GithubSendAsk(props: NonNullable<ReturnType<typeof useGithubSendAskRecord>>) {
  const { card, choice } = useGithubSendAsk(props);
  return (
    <GithubSendAskCard
      {...card}
      choice={
        choice === null ? null : (
          <GithubRepositoryChoice
            {...choice}
            checkAgain={
              <InlineButton disabled={choice.checking} onClick={choice.again} tone="muted">
                {choice.checking ? "Checking…" : "Check again"}
              </InlineButton>
            }
          />
        )
      }
    />
  );
}
