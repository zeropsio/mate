/**
 * A send ask as the conversation and Needs you draw it: the card with the picker's account and
 * repository choice while it offers one, and the picker's own step that adds a GitHub account
 * where none is added yet or at the choice's Add account. What it reads and presses is its owner's
 * (`useGithubSendAsk`); this draws its answers.
 */
import { PlusIcon } from "lucide-react";

import { Button, InlineButton } from "../../ui/button";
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
  const { card, choice, trip } = useGithubSendAsk(props);
  return (
    <GithubSendAskCard
      {...card}
      choice={
        choice === null ? null : (
          <GithubRepositoryChoice
            {...choice}
            addAccount={
              <Button disabled={choice.authority !== null} onClick={choice.onAdd} variant="ghost">
                <PlusIcon aria-hidden="true" />
                Add account
              </Button>
            }
            checkAgain={
              <InlineButton disabled={choice.checking} onClick={choice.again} tone="muted">
                {choice.checking ? "Checking…" : "Check again"}
              </InlineButton>
            }
          />
        )
      }
      trip={trip}
    />
  );
}
