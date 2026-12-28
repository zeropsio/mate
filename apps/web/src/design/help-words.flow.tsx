import type { ReactNode } from "react";

import ChatMarkdown from "~/components/ChatMarkdown";
import {
  TerminalLines,
  UnreadChanges,
  UnsavedPictures,
} from "~/components/chat/__fixtures__/helpWords";
import { FingerMarks, StateSigns } from "~/components/chat/__fixtures__/fingerMarks";
import { UsageDays } from "~/components/usage/__fixtures__/usageChart";
import { Card } from "~/components/ui/card";
import { CardQuietLine } from "~/components/zerops/projects/ProjectCards";
import { SameKeys } from "~/components/settings/__fixtures__/sameKeys";
import { ChangedProviderCard } from "~/components/settings/__fixtures__/providerCard";

import states from "./help-words.states";
import { defineFlow } from "./mount";

const ignore = () => {};

const HelpWords = ({ children }: { readonly children: ReactNode }) => (
  <div className="mx-auto w-full max-w-3xl p-5">{children}</div>
);

export default defineFlow(states, {
  view: HelpWords,
  frame: "page",
  states: {
    "run-code": {
      children: (
        <ChatMarkdown
          cwd={undefined}
          onRunShellCommand={ignore}
          text={
            "Move the database on the stage first, then deploy it:\n\n```bash\npnpm db:migrate --env stage && pnpm deploy stage\n```\n"
          }
        />
      ),
    },
    provider: {
      children: <ChangedProviderCard />,
    },
    "same-variables": {
      children: (
        <ChangedProviderCard
          environment={[
            { name: "ANTHROPIC_API_KEY", value: "", sensitive: true, valueRedacted: true },
            { name: "ANTHROPIC_API_KEY", value: "eu", sensitive: false },
          ]}
        />
      ),
    },
    picture: { children: <UnsavedPictures /> },
    lines: { children: <TerminalLines /> },
    "change-link": { children: <UnreadChanges /> },
    marks: { children: <FingerMarks /> },
    signs: { children: <StateSigns /> },
    "same-keys": { children: <SameKeys /> },
    "card-line": {
      children: (
        <Card className="max-w-sm" size="md" variant="sheet">
          <h2 className="text-title font-semibold">Almanac</h2>
          <CardQuietLine words="You need Full access to Almanac to finish setting up its Stage. Ask its Owner for it." />
        </Card>
      ),
    },
    "usage-day": { children: <UsageDays /> },
  },
});
