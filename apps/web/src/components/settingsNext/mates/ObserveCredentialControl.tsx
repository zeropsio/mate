/**
 * The Zerops permissions the Mate uses to observe stage and production. Project operators can
 * authorize or renew them from the Mate's Workspace settings.
 */
import { dayWords } from "@t3tools/shared/dateWords";
import { Text } from "~/components/ui/text";
import {
  offersObserveAuthorize,
  projectOperator,
  type ObserveCredentialRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useObserveCredential } from "~/zerops/useObserveCredential";
import { useAuthorizeObserve, type ObserveAuthorizePress } from "~/zerops/useObserveAuthorization";
import { useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { InlineButton } from "~/components/ui/button";

const UNDECIDED = Atom.make<boolean | undefined>(undefined);

export function ObserveLine({ projectId }: { readonly projectId: string }) {
  const control = useObserveCredential(projectId);
  const orgId = useAccountOrgId();
  const personName = useHqPersonNames(orgId ?? undefined);
  const operates = useProjection(
    projectOperator,
    orgId === null ? null : { orgId, projectId },
    UNDECIDED,
  );
  const { authorize, press } = useAuthorizeObserve(projectId);
  const offered = offersObserveAuthorize({
    operates: operates === true,
    metadata: control.state.metadata,
  });
  return (
    <ObserveLineBody
      authorize={offered ? authorize : null}
      available={control.available}
      personName={personName}
      press={press}
      state={control.state}
    />
  );
}

const day = (iso: string) => dayWords(iso, "day");

export function ObserveLineBody(props: {
  readonly state: ObserveCredentialRead;
  readonly available: boolean;
  readonly personName: (userId: string) => string | undefined;
  /** Offered to a viewer who may operate the Mate; else `null`. */
  readonly authorize: (() => void) | null;
  readonly press: ObserveAuthorizePress | null;
}) {
  const { metadata } = props.state;
  const working = props.press?.state === "working";
  const action = (words: string) =>
    props.authorize === null ? null : (
      <>
        {" · "}
        <InlineButton disabled={working} onClick={props.authorize}>
          {words}
        </InlineButton>
      </>
    );
  const refused =
    props.press?.state === "refused" ? (
      <Text className="block" role="alert" variant="error">
        {props.press.words}
      </Text>
    ) : null;
  if (!props.available) return <span className="text-muted-foreground">Unavailable here</span>;
  if (metadata.state === "known") {
    const { value, stale } = metadata;
    if (value.stopped !== undefined) {
      // HQ ended Observe and nobody started it again; the press records it afresh as the owner.
      return (
        <span data-observe-credential="stopped">
          {value.stopped === "owner_changed"
            ? "Observe stopped when the Mate changed owner"
            : "Observe stopped for a reason this page can't name"}
          {stale ? " · last known" : ""}
          {action("Start Observe again")}
          {refused}
        </span>
      );
    }
    if (!value.authorized) {
      return (
        <span data-observe-credential="none">
          Not authorized{stale ? " · last known" : ""}
          {action("Authorize")}
          {refused}
        </span>
      );
    }
    const who =
      value.userId === null ? "someone" : (props.personName(value.userId) ?? value.userId);
    return (
      <span data-observe-credential="authorized">
        Reads them as {who}
        {value.expiresAt === null ? "" : ` · until ${day(value.expiresAt)}`}
        {stale ? " · last known" : ""}
        {action("Renew")}
        {refused}
      </span>
    );
  }
  if (metadata.state === "reading" || metadata.state === "unread") {
    return (
      <span className="text-muted-foreground" role="status">
        Reading…
      </span>
    );
  }
  return (
    <Text role="alert" variant="error">
      {metadata.state === "failed" ? metadata.words : "You can't read whose permissions these are."}
    </Text>
  );
}
