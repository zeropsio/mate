import { Link } from "@tanstack/react-router";
import type { HqEnvironmentId } from "@t3tools/contracts";
import { hqOffer } from "@t3tools/shared/hqOffers";
import { ArrowUpRightIcon } from "lucide-react";
import { useState } from "react";

import { InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { stoppedWords } from "~/zerops/stoppedWords";
import { useGitEnvironmentOffers, useGitTargetOperations } from "~/zerops/useGitTargetOperations";

import { ADD_STAGE_LABEL, type StageLine } from "@t3tools/client-runtime/zerops/work/stageLine";

export function StageLinePress({
  address,
  groupId,
  onAdd,
  openLabel = "Try on Stage",
  stage,
}: {
  readonly address?: string | undefined;
  readonly groupId: string | undefined;
  readonly onAdd?: (() => void) | undefined;
  readonly openLabel?: string;
  readonly stage: StageLine;
}) {
  if (stage.check !== undefined)
    return (
      <InlineButton render={<a href={stage.check.url} rel="noreferrer" target="_blank" />}>
        {stage.check.label} <ArrowUpRightIcon aria-hidden="true" />
      </InlineButton>
    );
  if (stage.link === "add" && onAdd !== undefined)
    return <InlineButton onClick={onAdd}>{ADD_STAGE_LABEL}</InlineButton>;
  if (stage.link === "open" && address !== undefined)
    return (
      <InlineButton render={<a href={address} rel="noreferrer" target="_blank" />}>
        {openLabel} <ArrowUpRightIcon aria-hidden="true" />
      </InlineButton>
    );
  if (groupId === undefined || (stage.place === undefined && stage.link !== "details")) return null;
  if (stage.place !== undefined && stage.retryRepo !== undefined)
    return (
      <RetryStage
        key={`${stage.place}/${stage.retryRepo}`}
        appId={groupId}
        place={stage.place}
        repo={stage.retryRepo}
      />
    );
  return (
    <StageDetails
      groupId={groupId}
      place={stage.place}
      label={stage.link === "details" ? "See why" : "Stage details"}
    />
  );
}

function StageDetails({
  groupId,
  place,
  label,
}: {
  readonly groupId: string;
  readonly place?: HqEnvironmentId | undefined;
  readonly label: string;
}) {
  return (
    <InlineButton
      render={
        <Link
          params={{ groupId }}
          search={{ setup: "places", ...(place === undefined ? {} : { place }) }}
          to="/group/$groupId/flow"
        />
      }
    >
      {label}
    </InlineButton>
  );
}

function RetryStage({
  appId,
  place,
  repo,
}: {
  readonly appId: string;
  readonly place: HqEnvironmentId;
  readonly repo: string;
}) {
  const can = useGitEnvironmentOffers(appId, place);
  const { actions } = useGitTargetOperations(appId);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  if (actions === undefined || hqOffer(can, "redeploy").kind !== "allowed")
    return <StageDetails groupId={appId} place={place} label="See why" />;
  return (
    <>
      <InlineButton
        disabled={busy}
        onClick={async () => {
          setNotice(undefined);
          setBusy(true);
          try {
            await actions.runAgain(place, repo);
          } catch (cause) {
            setNotice(
              stoppedWords(cause, "HQ couldn’t confirm Run again. Check Stage for its outcome."),
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Running again…" : "Run again"}
      </InlineButton>
      {notice === undefined ? null : (
        <Text render={<span />} role="status" variant="error">
          {" "}
          {notice}
        </Text>
      )}
    </>
  );
}
