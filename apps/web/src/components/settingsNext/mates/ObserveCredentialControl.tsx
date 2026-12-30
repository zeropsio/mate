/**
 * A Mate reads Stage and Production with the access of its owner, which HQ keeps and renews by
 * itself. Its page's top card says so, as a row, only while the Mate has none and the reader may give it: that state and
 * its one press. While it reads them, while HQ has not answered, or to a reader who cannot give
 * it, the page draws nothing.
 */
import { observeMissing, projectOperator } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";

import { Button } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { useAuthorizeObserve, type ObserveAuthorizePress } from "~/zerops/useObserveAuthorization";
import { useObserveCredential } from "~/zerops/useObserveCredential";
import { useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";

import { PageRow, RowSeat } from "../pageRows";

const UNDECIDED = Atom.make<boolean | undefined>(undefined);

export function ObserveNotice({
  projectId,
  name,
}: {
  readonly projectId: string;
  readonly name: string;
}) {
  const { metadata } = useObserveCredential(projectId).state;
  const orgId = useAccountOrgId();
  const operates = useProjection(
    projectOperator,
    orgId === null ? null : { orgId, projectId },
    UNDECIDED,
  );
  const { authorize, press } = useAuthorizeObserve(projectId);
  const missing = observeMissing({ operates: operates === true, metadata });
  if (missing === undefined || authorize === null) return null;
  return (
    <ObserveNoticeBody
      name={name}
      onAllow={authorize}
      ownerChanged={missing.ownerChanged}
      press={press}
    />
  );
}

/** The Mate's missing access as its state and its one press: pure, so the design flow draws it. */
export function ObserveNoticeBody({
  name,
  ownerChanged,
  onAllow,
  press,
}: {
  readonly name: string;
  /** HQ ended its access when the Mate changed owner; any other end is said without a reason. */
  readonly ownerChanged: boolean;
  readonly onAllow: () => void;
  readonly press: ObserveAuthorizePress | null;
}) {
  return (
    <PageRow
      fix={
        <Button disabled={press?.state === "working"} onClick={onAllow} size="sm" variant="primary">
          Allow
        </Button>
      }
      lead={
        <RowSeat>
          <Dot tone="warning" />
        </RowSeat>
      }
      line={
        press?.state === "refused" ? (
          <Failure cause={press.words} role="alert" size="line" />
        ) : undefined
      }
      title={`${name} can’t read Stage and Production${ownerChanged ? " since it changed owner" : ""}`}
    />
  );
}
