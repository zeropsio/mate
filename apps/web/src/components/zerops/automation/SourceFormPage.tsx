/**
 * One source's form, the Automation page's next level (`?source=<kind>`): its top with the way back
 * to Automation, what the source is for, then the form as it stands today (`sourceForms`). Where
 * the source needs a connection of the organization that is missing, the form starts with it: the
 * same row Settings › Automation connects Slack or Discord with, and for GitHub issues the project's
 * own *Connect to GitHub*, whose trip to GitHub comes back here.
 */
import { Link, useRouter } from "@tanstack/react-router";
import { Suspense, useState } from "react";

import { SettingsLines } from "~/components/settings/settingsLayout";
import { DiscordSettingsView, SlackSettingsView } from "~/components/settings/TaskSourcesSettings";
import { PageTop } from "~/components/settingsNext/PageTop";
import { automationLocation } from "~/components/settingsNext/settingsNext.logic";
import { Loading } from "~/components/ui/loading";
import { PageBody } from "~/components/ui/page";
import { Text } from "~/components/ui/text";
import { appLazy } from "~/lib/appChunks";
import { useProjectName } from "~/zerops/projectDoor";

import { GitMirrorDialog } from "../GitMirrorDialog";
import { connectionMissing } from "../projectAutomation/projectAutomation.logic";
import { SourceForm, sourceFormTitle } from "./SourceForm";
import type { SourceKind } from "./automationWords";
import { useSourceFormReads, type ProjectSourcesRead } from "./useProjectAutomation";

/** A source's form is drawn on a press, never on the first screen: its code comes in the background. */
const sourceForms = () => import("../projectAutomation/sourceForms");
const AppIntakeView = appLazy(() =>
  sourceForms().then((forms) => ({ default: forms.AppIntakeView })),
);
const AppChannelView = appLazy(() =>
  sourceForms().then((forms) => ({ default: forms.AppChannelView })),
);
const AppWebhooksView = appLazy(() =>
  sourceForms().then((forms) => ({ default: forms.AppWebhooksView })),
);
const AppSchedulesView = appLazy(() =>
  sourceForms().then((forms) => ({ default: forms.AppSchedulesView })),
);

export function SourceFormPage({
  groupId,
  kind,
  sources,
  connectReturned,
}: {
  readonly groupId: string;
  readonly kind: SourceKind;
  readonly sources: ProjectSourcesRead;
  /** Back from GitHub's install page: the GitHub form's dialog opens again, for that repository. */
  readonly connectReturned: { readonly repo?: string | undefined } | null;
}) {
  return (
    <PageBody data-settings-sub-page="" data-zerops-surface="automation-source">
      <PageTop back={<Link {...automationLocation(groupId)} />} name={sourceFormTitle(kind)} />
      <SourceForm kind={kind}>
        <Suspense fallback={<Loading label="Reading task sources" />}>
          <SourceFormBody
            connectReturned={connectReturned}
            groupId={groupId}
            kind={kind}
            sources={sources}
          />
        </Suspense>
      </SourceForm>
    </PageBody>
  );
}

function SourceFormBody({
  groupId,
  kind,
  sources,
  connectReturned,
}: {
  readonly groupId: string;
  readonly kind: SourceKind;
  readonly sources: ProjectSourcesRead;
  readonly connectReturned: { readonly repo?: string | undefined } | null;
}) {
  const name = useProjectName(groupId) ?? "This project";
  const reads = useSourceFormReads(groupId, kind, sources);
  const router = useRouter();
  const [mirroring, setMirroring] = useState(connectReturned !== null);
  const { controls, connected, refusal } = sources;
  const missing = connectionMissing(kind, connected);
  // The organization's connection first, in the row Settings › Automation draws: once it stands,
  // the channel's form follows under it.
  if (missing !== null)
    return (
      <div className="grid gap-3">
        <Text render={<p />} variant="description">
          {missing}
        </Text>
        <SettingsLines>
          {kind === "slack" ? (
            <SlackSettingsView controls={controls.orgSlack} defaultOpen />
          ) : (
            <DiscordSettingsView controls={controls.orgDiscord} defaultOpen />
          )}
        </SettingsLines>
      </div>
    );
  switch (kind) {
    case "github":
      return (
        <ul className="grid">
          <AppIntakeView
            appId={groupId}
            choices={reads.onGithub ?? []}
            githubApp={reads.githubApp}
            name={name}
            onConnect={() => setMirroring(true)}
            onSet={controls.intake.set}
            onStop={controls.intake.stop}
            read={controls.intake.read}
            reposRead={reads.onGithub !== undefined}
          />
          {mirroring ? (
            <GitMirrorDialog
              appId={groupId}
              appName={name}
              onClose={() => setMirroring(false)}
              repo={connectReturned?.repo}
              returnTo={(repo) =>
                router.buildLocation({
                  ...automationLocation(groupId, "github"),
                  search: { tab: "automation", source: "github", mirror: groupId, repo },
                }).publicHref
              }
            />
          ) : null}
        </ul>
      );
    case "slack":
      return (
        <AppChannelView
          choices={reads.slackChannels}
          controls={controls.slack}
          refusal={refusal}
          source="slack"
        />
      );
    case "discord":
      return <AppChannelView controls={controls.discord} source="discord" />;
    case "webhook":
      return <AppWebhooksView controls={controls.webhooks} name={name} />;
    case "schedule":
      return <AppSchedulesView controls={controls.schedules} name={name} />;
  }
}
