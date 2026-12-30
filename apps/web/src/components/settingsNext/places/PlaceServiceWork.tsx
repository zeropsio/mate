/**
 * What a place's services need from a person, under its list of services: a service whose newest
 * deploy did not make it run, one that runs another version than HQ last put there, one its setup files declare
 * and Zerops lacks, with the verb that fixes each where HQ offers it; and the press that turns on
 * the Zerops address of a part nothing reaches from outside.
 */
import { flowVerbLabel, shortCommit, type ZeropsRouteOffer } from "@t3tools/client-runtime/zerops";
import type { RunAgain } from "@t3tools/client-runtime/zerops/flow";
import type { DeployAnswerJob, DeployLogTarget } from "@t3tools/client-runtime/zerops/hq";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { ZEROPS_ADDRESS_WORDS } from "~/components/zerops/addresses/addresses.logic";
import { ZeropsDeployLog } from "~/components/zerops/ZeropsDeployLog";
import type { PlaceServiceRow } from "~/components/zerops/place/place.logic";

/** *Deploy … again* on a service, by whoever may *Run again* (the deploy-jobs design). */
export interface StopDeployAgain {
  /** Whether it is under way for the service. */
  readonly running: (service: string) => boolean;
  readonly onDeployAgain: (redeploy: RunAgain) => void;
}

/** Where a service the setup files declare and Zerops lacks stands. */
const absentWords = (byRelease: boolean) =>
  byRelease
    ? "In the setup files · created by the next release"
    : "In its setup files, not in Platform yet";

/** One service's line and verb, where it is not calm; none where it is. */
interface ServiceWork {
  readonly line: ReactNode;
  readonly control: ReactNode;
  /** Its newest deploy, which did not make it run: *View deploy* opens its log under the row. */
  readonly log?: DeployLogTarget | undefined;
  /** Its presses go under its words where the row is narrow. */
  readonly controlUnder?: boolean;
}

/** What the last press or creation left on a service's row, in place of what its state said. */
export interface PlaceServiceSaid {
  readonly line: string;
  /** Its presses; none given, the row keeps its own. */
  readonly control?: ReactNode;
}

function serviceWork(
  row: PlaceServiceRow,
  {
    answer,
    said,
    deployAgain,
    absentVerb,
    byRelease,
    told,
  }: {
    readonly told: PlaceServiceSaid | undefined;
    readonly answer: DeployAnswerJob | undefined;
    readonly said: string | undefined;
    readonly deployAgain: StopDeployAgain | undefined;
    readonly absentVerb: (hostname: string) => ReactNode;
    readonly byRelease: boolean;
  },
): ServiceWork | undefined {
  // HQ's answer to the last verb stands in place of what its state said.
  if (answer !== undefined) return { line: answer.line, control: null };
  if (row.absent !== undefined && told !== undefined)
    return { line: told.line, control: told.control, controlUnder: true };
  if (row.absent !== undefined)
    return {
      line: absentWords(byRelease),
      control: row.absent.add ? absentVerb(row.hostname) : null,
    };
  const code = row.code;
  const drift = code?.drift;
  if (drift !== undefined) {
    const again = drift.redeploy;
    return {
      line: told?.line ?? drift.line,
      control:
        deployAgain === undefined || again === undefined ? null : (
          <Button
            disabled={deployAgain.running(again.service)}
            onClick={() => deployAgain.onDeployAgain(again)}
            size="sm"
            variant="secondary"
          >
            {deployAgain.running(again.service)
              ? flowVerbLabel("redeploy", true)
              : `Deploy ${shortCommit(again.sha)} again`}
          </Button>
        ),
    };
  }
  const job = code?.job;
  if (job === undefined) return undefined;
  const redeploy = job.redeploy;
  return {
    log: code?.deployLog,
    line:
      told?.line ??
      (job.reason === undefined || job.reason === said ? job.line : `${job.line} · ${job.reason}`),
    control:
      redeploy === undefined || deployAgain === undefined ? null : (
        <Button
          disabled={deployAgain.running(redeploy.service)}
          onClick={() => deployAgain.onDeployAgain(redeploy)}
          size="sm"
          variant="secondary"
        >
          {flowVerbLabel("redeploy", deployAgain.running(redeploy.service))}
        </Button>
      ),
  };
}

/** The services that need a person, each with its line and its verb; nothing while all are calm. */
export function PlaceServiceWork({
  projectId,
  rows,
  slots,
  answered,
  said,
  deployAgain,
  absentVerb,
  byRelease,
  toldOf,
  children,
}: {
  /** What a refused press or creation says on a service's row, by hostname. */
  readonly toldOf?: ((hostname: string) => PlaceServiceSaid | undefined) | undefined;
  /** The place's project, whose deploys' logs open under their rows. */
  readonly projectId: string;
  readonly rows: ReadonlyArray<PlaceServiceRow>;
  /** The services the setup files declare and Zerops lacks, with no row of their own. */
  readonly slots: ReadonlyArray<string>;
  /** HQ's answer to the last verb pressed here, by service. */
  readonly answered: ReadonlyMap<string | null, DeployAnswerJob>;
  /** What the place's failure already says: HQ's words, never said twice. */
  readonly said: string | undefined;
  readonly deployAgain: StopDeployAgain | undefined;
  /** *Add <service>* on a service Zerops lacks, where HQ offers it. */
  readonly absentVerb: (hostname: string) => ReactNode;
  /** A production's: the next release creates what it lacks. */
  readonly byRelease: boolean;
  /** After the rows: stopped services, unconfirmed stops, HQ's answer of other deploys. */
  readonly children?: ReactNode;
}) {
  const lines: ReadonlyArray<ServiceWork & { readonly hostname: string }> = [
    ...rows.flatMap((row) => {
      const work = serviceWork(row, {
        answer: answered.get(row.hostname),
        said,
        deployAgain,
        absentVerb,
        byRelease,
        told: toldOf?.(row.hostname),
      });
      return work === undefined ? [] : [{ hostname: row.hostname, ...work }];
    }),
    ...slots.map((hostname) => {
      const answer = answered.get(hostname);
      const told = answer === undefined ? toldOf?.(hostname) : undefined;
      if (told !== undefined)
        return { hostname, line: told.line, control: told.control, controlUnder: true };
      return {
        hostname,
        line: answer?.line ?? absentWords(byRelease),
        control: answer === undefined ? absentVerb(hostname) : null,
      };
    }),
  ];
  if (lines.length === 0 && children === undefined) return null;
  return (
    <div className="grid min-w-0 gap-3" data-place-service-work="">
      {lines.length === 0 ? null : (
        <Card size="rows">
          <List>
            {lines.map(({ hostname, line, control, log, controlUnder }) => (
              <div className="grid min-w-0" key={hostname}>
                <Row
                  control={control ?? undefined}
                  controlStays={controlUnder !== true}
                  data-place-service-work-row={hostname}
                  line={line}
                  lineWraps
                  size="sm"
                  title={hostname}
                />
                {log === undefined ? null : (
                  // Only a deploy that failed opens its log here: a calm row opens on Zerops.
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] px-3 pb-2">
                    <span />
                    <ZeropsDeployLog projectId={projectId} service={hostname} target={log} />
                  </div>
                )}
              </div>
            ))}
          </List>
        </Card>
      )}
      {children}
    </div>
  );
}

/**
 * *Turn on Zerops address* for a part of a place that serves the web and that nothing reaches from
 * outside (`ZeropsRouteOffer`), in the words the addresses page turns one on in; none where its
 * service has no such address to turn on.
 */
export function zeropsAddressPress({
  offer,
  enablingServiceId,
  onEnableRoute,
}: {
  readonly offer: ZeropsRouteOffer | undefined;
  readonly enablingServiceId: string | null;
  readonly onEnableRoute: (serviceId: string) => void;
}): ReactNode {
  if (offer === undefined) return undefined;
  const turningOn = enablingServiceId === offer.serviceId;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            disabled={enablingServiceId !== null}
            onClick={() => onEnableRoute(offer.serviceId)}
            size="sm"
            variant="secondary"
          />
        }
      >
        {turningOn ? ZEROPS_ADDRESS_WORDS.turningOn : ZEROPS_ADDRESS_WORDS.turnOn}
      </TooltipTrigger>
      <TooltipPopup>{ZEROPS_ADDRESS_WORDS.means}</TooltipPopup>
    </Tooltip>
  );
}
