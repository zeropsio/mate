/**
 * One source's form as it stands on a page or in a sheet over the chat: its title, and what the
 * source is for over the form itself.
 */
import type { ReactNode } from "react";

import { Text } from "~/components/ui/text";

import type { SourceKind } from "./automationWords";

/** What each kind's form is for, over the form. */
const SOURCE_FORM_WORDS: Record<
  SourceKind,
  { readonly title: string; readonly description: string }
> = {
  github: {
    title: "Take tasks from GitHub issues",
    description:
      "Issues carrying the label on one of the project's GitHub repositories become tasks for its automated Mates.",
  },
  slack: {
    title: "Take tasks from a Slack channel",
    description:
      "A message that mentions Mate in the channel becomes a task; its thread follows it.",
  },
  discord: {
    title: "Take tasks from a Discord channel",
    description: "Use /mate in the channel to ask for a task.",
  },
  webhook: {
    title: "Webhooks",
    description:
      "Send a POST request with a JSON title and body. Sign it with the webhook's secret.",
  },
  schedule: {
    title: "Schedules",
    description: "A brief the project's automated Mates get as a task each time it is due.",
  },
};

/** What a kind's form is titled: its page's heading, or a sheet's title over the chat. */
export function sourceFormTitle(kind: SourceKind): string {
  return SOURCE_FORM_WORDS[kind].title;
}

/** One source's form, inline on its page: what it is for, then the form itself. */
export function SourceForm({
  kind,
  children,
}: {
  readonly kind: SourceKind;
  readonly children: ReactNode;
}) {
  const words = SOURCE_FORM_WORDS[kind];
  return (
    <section
      aria-label={words.title}
      className="grid min-w-0 gap-4"
      data-zerops-surface="project-source-form"
    >
      <Text className="m-0 max-w-[76ch]" render={<p />} variant="description">
        {words.description}
      </Text>
      {children}
    </section>
  );
}
