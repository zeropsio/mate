/**
 * Settings › You › Connected apps: the apps the person let use Mate in this organization, each with
 * its mark, how it is named (`assistantNamed`), what it may do, when it was last used and Remove,
 * confirmed first; "Use Mate in another app" over them. With none, that press and one line of why.
 * While the organization lets no member connect an app, one line says so and nothing is offered.
 */
import { dayWords } from "@t3tools/shared/dateWords";

import { askConfirm } from "~/confirmDialog";
import {
  type ConnectedApp,
  type ConnectedApps,
  useAssistantRemove,
  useHqAssistants,
} from "~/zerops/assistants";
import { useZeropsSession } from "~/zerops/sessionContext";
import { useNowMs } from "~/zerops/useNowMs";

import {
  SettingsGroup,
  SettingsLines,
  SettingsPageContainer,
  SettingsRow,
} from "../settings/settingsLayout";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty";
import { Failure } from "../ui/failure";
import { Loading } from "../ui/loading";
import { SpinnerOver } from "../ui/spinner";
import { assistantNamed } from "../zerops/connectAssistant.logic";
import { AssistantMark } from "./AssistantMark";
import { useConnectAppWindow } from "./connectApps";

const CONNECT = "Use Mate in another app";

export function ConnectedAppsSettings() {
  const assistants = useHqAssistants();
  const organization = useZeropsSession().activeOrganization?.name ?? null;
  const open = useConnectAppWindow((state) => state.open);
  return (
    <ConnectedAppsView
      assistants={assistants}
      onConnect={open}
      organization={organization}
      today={new Date(useNowMs()).toISOString().slice(0, 10)}
    />
  );
}

/** What a remove press does and how it stands. */
interface AppRemoval {
  readonly removing: boolean;
  readonly failure: string | null;
  readonly remove: () => void;
}

export function ConnectedAppsView({
  assistants,
  organization,
  today,
  onConnect,
}: {
  /** `null` while HQ has not said. */
  readonly assistants: ConnectedApps | null;
  readonly organization: string | null;
  /** Today's UTC day, `YYYY-MM-DD`, which HQ's days are counted in. */
  readonly today: string;
  readonly onConnect: () => void;
}) {
  const place = organization ?? "this organization";
  if (assistants === null)
    return (
      <SettingsPageContainer>
        <Loading height={120} label="Your connected apps" shape="area" />
      </SettingsPageContainer>
    );
  if (!assistants.allowed)
    return (
      <SettingsPageContainer>
        <SettingsLines>
          <EmptyState size="row">{`${organization ?? "Your organization"} has turned off connected apps.`}</EmptyState>
        </SettingsLines>
      </SettingsPageContainer>
    );
  const connect = (
    <Button onClick={onConnect} size="sm" variant="secondary">
      {CONNECT}
    </Button>
  );
  return (
    <SettingsPageContainer>
      {assistants.mine.length === 0 ? (
        <SettingsLines>
          <EmptyState action={connect} size="section">
            See your projects and ask your Mates from ChatGPT, Claude, Grok or your terminal.
          </EmptyState>
        </SettingsLines>
      ) : (
        <SettingsGroup action={connect} title={`In ${place}`}>
          {assistants.mine.map((assistant) => (
            <WiredAppRow assistant={assistant} key={assistant.id} today={today} />
          ))}
        </SettingsGroup>
      )}
    </SettingsPageContainer>
  );
}

function WiredAppRow(props: { readonly assistant: ConnectedApp; readonly today: string }) {
  return <AppRow {...props} removal={useAssistantRemove(props.assistant.id)} />;
}

/** When it was last used, by HQ's UTC day. */
const usedWords = (usedOn: string | null, today: string): string =>
  usedOn === null
    ? "Not used yet"
    : usedOn === today
      ? "Used today"
      : `Used ${dayWords(`${usedOn}T12:00:00Z`, "day", "UTC")}`;

function AppRow({
  assistant,
  today,
  removal,
}: {
  readonly assistant: ConnectedApp;
  readonly today: string;
  readonly removal: AppRemoval;
}) {
  const named = assistantNamed(assistant);
  const line = [
    named.line,
    assistant.mayAsk ? "Can ask your Mates" : "Only sees your projects",
    usedWords(assistant.usedOn, today),
  ]
    .filter((part) => part !== null)
    .join(" · ");
  return (
    <SettingsRow
      control={
        <Button
          disabled={removal.removing}
          onClick={() => {
            void askConfirm({
              title: `Remove ${named.lead}?`,
              description: "It can't use Mate any more.",
              confirm: "Remove",
              tone: "destructive",
            }).then((confirmed) => {
              if (confirmed) removal.remove();
            });
          }}
          size="sm"
          variant="ghost"
        >
          <SpinnerOver waitsFor={removal.removing ? "Removing" : undefined}>Remove</SpinnerOver>
        </Button>
      }
      description={
        removal.failure === null ? line : <Failure cause={removal.failure} size="line" />
      }
      lead={<AssistantMark backed={named.backed} name={named.lead} />}
      title={named.lead}
    />
  );
}
