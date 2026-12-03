import { mateShapeOf } from "@t3tools/client-runtime/zerops";
import type { MateTintId } from "@t3tools/shared/brand";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { RealName } from "~/components/ui/real-name";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import type { ZeropsCandidatePresentation } from "~/zerops/useZeropsCandidates";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { mateSettingsLocation } from "../../settings/agentSettingsLocation";
import { MateFace } from "../primitives";
import { MateSettingsLink } from "./MateSettings";
import { mateConfigurationLine } from "./projectSettings.logic";

export function MateRosterLink({
  groupId,
  projectId,
  name,
  face,
  line,
  attention = false,
}: {
  readonly groupId: string;
  readonly projectId: string;
  readonly name: string;
  readonly face: ReactNode;
  readonly line?: string | undefined;
  readonly attention?: boolean;
}) {
  return (
    <MateSettingsLink
      attention={attention}
      lead={face}
      line={line || undefined}
      render={<Link {...mateSettingsLocation(groupId, projectId)} />}
      title={<RealName>{name}</RealName>}
    />
  );
}

export function MateConfigurationRow({
  candidate,
  groupId,
  name,
  operationWaiting,
  tint,
  version,
}: {
  readonly candidate: ZeropsCandidatePresentation;
  readonly groupId: string;
  readonly name: string;
  readonly operationWaiting: boolean;
  readonly tint: MateTintId;
  readonly version: string | undefined;
}) {
  const { project } = candidate;
  const person = useHqProjectPerson(project.id);
  const signIn = useMateSignIn(project.id);
  const { line, attention } = mateConfigurationLine({
    automated: project.hq?.mate?.automated === true,
    mine: person?.mine === true,
    owner: person?.owner?.called,
    version,
    signIn,
    signers: person?.signedInNow,
    operation: project.hq?.operation,
    operationWaiting,
  });
  return (
    <MateRosterLink
      attention={attention}
      face={<MateFace shape={mateShapeOf(project, tint)} size={24} state="idle" tint={tint} />}
      groupId={groupId}
      line={line}
      name={name}
      projectId={project.id}
    />
  );
}
