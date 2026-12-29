/**
 * How the organization's Mates work: when an accepted change is checked again and when a Mate's own
 * copy of the merged app is brought up to date (`FollowRules` at the organization's level), the
 * personas a Mate can start from, and the upkeep that keeps Mates and HQ running.
 */
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import type { ComponentProps, ReactNode } from "react";

import { askConfirm } from "~/confirmDialog";
import { useAccountOperations } from "~/zerops/accountOperations";
import { useAssistantsSwitch } from "~/zerops/assistants";
import type { FollowRequest, FollowRows } from "~/zerops/follow.logic";
import { useAutoUpdatePolicy } from "~/zerops/useAutoUpdatePolicy";
import { useFollowSettings } from "~/zerops/useFollowSettings";
import { useOrgTierTags } from "~/zerops/useOrgTierTags";
import { useOrgPersonaTemplates, usePersonaTemplateWriter } from "~/zerops/usePersonaTemplates";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { FollowRules } from "../zerops/FollowSettings";
import { ZeropsHqCard } from "../zerops/ZeropsHqCard";
import { AttentionLine } from "./IntegrationRow";
import { PersonaTemplatesView } from "./PersonaTemplatesSettings";
import { SettingsGroup, SettingsLines, SettingsPageContainer, SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { TierTagsSetting } from "./TierTagsSetting";

export function MatesSettings() {
  const { activeOrganization } = useZeropsSession();
  // Keyed by organization: a draft or a write's state never carries into another one.
  return activeOrganization === null ? (
    <MatesSettingsView organization={null} />
  ) : (
    <WiredMatesSettings key={activeOrganization.id} orgId={activeOrganization.id} />
  );
}

function WiredMatesSettings({ orgId }: { readonly orgId: string }) {
  const { activeOrganization } = useZeropsSession();
  const admin = roleAtLeast(activeOrganization?.roleCode, "ADMIN");
  const follow = useFollowSettings({ level: "organisation" });
  const personas = useOrgPersonaTemplates();
  const writer = usePersonaTemplateWriter();
  const { policy, again } = useAutoUpdatePolicy(admin);
  const operations = useAccountOperations();
  const tierTags = useOrgTierTags(admin);
  const assistants = useAssistantsSwitch();
  const setAutoUpdate = (enabled: boolean) =>
    void operations.submit({ kind: "set-auto-update-policy", orgId, enabled }, policy.requestId);
  return (
    <MatesSettingsView
      organization={{
        follow,
        personas: {
          read: personas,
          write: writer.write,
          onSave: writer.save,
          onDelete: writer.remove,
          onReset: writer.reset,
          onAskAgain: writer.askAgain,
        },
        autoUpdate: {
          enabled: policy.policy.kind === "known" ? policy.policy.enabled : null,
          editable: policy.editable,
          pending: policy.pending,
          words: policy.words,
          error: policy.error,
          retryRead: policy.retryRead,
          recoverable: policy.recoverable,
          again,
          onSet: setAutoUpdate,
        },
        tierTags,
        hq: <ZeropsHqCard look="row" />,
        connectedApps:
          assistants === null
            ? null
            : {
                allowed: assistants.allowed,
                editable: admin && !assistants.saving,
                saving: assistants.saving,
                trouble: assistants.trouble,
                organization: activeOrganization?.name ?? "the organization",
                onSet: assistants.set,
              },
      }}
    />
  );
}

export interface MatesSettingsParts {
  readonly follow: {
    readonly rows: FollowRows;
    readonly save: (request: FollowRequest) => void;
    readonly again: () => void;
  };
  readonly personas: ComponentProps<typeof PersonaTemplatesView>;
  /** Whether Mates update themselves, as HQ's policy and its last change stand. */
  readonly autoUpdate: {
    /** `null` while HQ's policy is not known. */
    readonly enabled: boolean | null;
    readonly editable: boolean;
    /** A change is on its way, or HQ did not confirm it. */
    readonly pending: boolean;
    /** Where it stands in words: On, Off, an old read, an unconfirmed change, why it is unknown. */
    readonly words: string;
    readonly error: string | null;
    readonly retryRead: boolean;
    /** HQ did not confirm a change: a new one may be sent. */
    readonly recoverable: boolean;
    readonly again: () => void;
    /** Sends the policy HQ should hold; a new change of an unconfirmed one as well. */
    readonly onSet: (enabled: boolean) => void;
  };
  readonly tierTags: ComponentProps<typeof TierTagsSetting>;
  /** HQ's row (`HqRow`). */
  readonly hq: ReactNode;
  /** Whether members may connect outside apps; absent where HQ does not say. */
  readonly connectedApps?: ConnectedAppsSwitch | null;
}

interface ConnectedAppsSwitch {
  readonly allowed: boolean;
  /** An Owner or Admin, and no change on its way. */
  readonly editable: boolean;
  readonly saving: boolean;
  readonly trouble: string | null;
  readonly organization: string;
  readonly onSet: (allowed: boolean) => void;
}

/** The page; `organization` is `null` while none is chosen. */
export function MatesSettingsView({
  organization,
}: {
  readonly organization: MatesSettingsParts | null;
}) {
  if (organization === null)
    return (
      <SettingsPageContainer>
        <SettingsLines>
          <EmptyState size="row">Choose an organization to see how its Mates work.</EmptyState>
        </SettingsLines>
      </SettingsPageContainer>
    );
  const { follow, personas, autoUpdate, tierTags, hq, connectedApps } = organization;
  return (
    <SettingsPageContainer>
      <FollowRules level="organisation" {...follow} />
      <PersonaTemplatesView {...personas} />
      <SettingsGroup title="Upkeep">
        <AutoUpdateRow {...autoUpdate} />
        <TierTagsSetting {...tierTags} />
        {hq}
      </SettingsGroup>
      {connectedApps === undefined || connectedApps === null ? null : (
        <SettingsGroup title="Connected apps">
          <ConnectedAppsRow {...connectedApps} />
        </SettingsGroup>
      )}
    </SettingsPageContainer>
  );
}

const CONNECT_APPS = "Members can use Mate in other apps";

/** The organization's switch; turning it off ends every connected app, so it asks first. */
function ConnectedAppsRow({
  allowed,
  editable,
  saving,
  trouble,
  organization,
  onSet,
}: ConnectedAppsSwitch) {
  return (
    <SettingsRow
      control={
        <span className="flex items-center gap-2">
          {saving ? (
            <span className="flex" role="status">
              <Spinner size="md" tone="muted" />
              <span className="sr-only">Saving…</span>
            </span>
          ) : null}
          <Switch
            aria-label={CONNECT_APPS}
            checked={allowed}
            disabled={!editable}
            onCheckedChange={(next) => {
              if (!editable) return;
              if (next) return onSet(true);
              void askConfirm({
                title: "Turn off connected apps?",
                description: `Every app connected in ${organization} stops.`,
                confirm: "Turn off",
                tone: "destructive",
              }).then((confirmed) => {
                if (confirmed) onSet(false);
              });
            }}
          />
        </span>
      }
      description={
        <>
          Each person’s own ChatGPT, Claude or terminal
          {trouble === null ? null : (
            <span className="block" role="alert">
              <AttentionLine>{trouble}</AttentionLine>
            </span>
          )}
        </>
      }
      title={CONNECT_APPS}
    />
  );
}

// ── upkeep ──────────────────────────────────────────────────────────────────────────────────

const AUTO_UPDATE = "Keep Mates up to date";

function AutoUpdateRow({ again, onSet, ...policy }: MatesSettingsParts["autoUpdate"]) {
  const { enabled } = policy;
  // The switch says On and Off; the words say what else there is: an old read, a change HQ did
  // not confirm, or why it is not known.
  const words = /^(On|Off|Saving…)$/u.test(policy.words) ? null : policy.words;
  return (
    <SettingsRow
      {...searchableSetting("zerops-auto-update")}
      control={
        <span className="flex items-center gap-2">
          {policy.pending ? (
            <span className="flex" role="status">
              <Spinner size="md" tone="muted" />
              <span className="sr-only">Saving…</span>
            </span>
          ) : null}
          {policy.retryRead ? (
            <Button onClick={again} size="sm" variant="secondary">
              Retry read
            </Button>
          ) : null}
          {policy.recoverable && enabled !== null ? (
            <Button onClick={() => onSet(!enabled)} size="sm" variant="secondary">
              Send new change: {enabled ? "Off" : "On"}
            </Button>
          ) : null}
          <Switch
            aria-label={AUTO_UPDATE}
            checked={enabled ?? false}
            disabled={!policy.editable}
            onCheckedChange={(enabled) => {
              if (policy.editable) onSet(enabled);
            }}
          />
        </span>
      }
      description={
        <>
          Only while a Mate rests; it goes back if the new version fails
          {words === null ? null : <span className="block">{words}</span>}
          {policy.error === null ? null : (
            <span className="block" role="alert">
              <AttentionLine>{policy.error}</AttentionLine>
            </span>
          )}
        </>
      }
      title={AUTO_UPDATE}
    />
  );
}
