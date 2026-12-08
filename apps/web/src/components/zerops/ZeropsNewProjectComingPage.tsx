import { comingSentenceOf } from "~/zerops/mateNoticeVoice";
/**
 * A New project's first Mate before the platform has made its project (`/mate/new/$birthId`):
 * where Create lands, at once (the owner, 2026-09-30: "you should go to the mate detail and the
 * only diff would be the progress"). It is the view Add a Mate lands on (`ZeropsMateComingPage`) —
 * the header line with the Mate's face and name, its face asleep above "Vera is
 * coming up on Acme CRM." — with the project's own steps before the Mate's in its progress
 * (`newProjectBirth.ts`): HQ where the organization had none, then the project, under its name. A step that stops says why here, with *Try again*, which resumes from it; one the platform
 * may have made anyway, with the way to the projects, where it would be listed.
 *
 * The moment the platform takes the Mate's project, that Mate's own view takes the route in place
 * of this one, painting the same frame (`MateComingFrame`). A creation this tab no longer holds —
 * the page was reloaded before the platform took it — says so in the route gate's words, with the
 * way to the projects: nothing here hands the person to another screen on its own.
 */
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef } from "react";

import { hqCreditUrl } from "~/zerops/hqCredit";
import { mateOpeningPhrase } from "~/zerops/mateComing";
import { recordedMateFace } from "@t3tools/client-runtime/zerops";
import { tryCreationAgain, useCreation, useCreationEnds } from "~/zerops/creations";
import {
  creationEnds,
  creationSubsteps,
  newProjectComing,
  newProjectHandOver,
  newProjectProgress,
} from "~/zerops/newProjectBirth";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useSharedBirths } from "~/zerops/sharedBirths";
import { newMateView } from "~/zerops/newMate";
import type { SharedBirth } from "@t3tools/client-runtime/data";

import {
  ComingBelow,
  type ArrivalProgress,
  MateComingFrame,
  MateComingHeader,
  SharedBirthStage,
} from "./ZeropsMateComingPage";
import { MateOpeningLine } from "./MateLinkLine";
import { MateEmptyStateView, type MateEmptyComing } from "./ZeropsMateEmptyState";
import { LadderFilm } from "./ladderFilm";
import { useLadderFilmVisit } from "./ladderFilm/visit";

/** Who a creation this tab does not hold is: nobody it can name, in the unread face. */
const NOBODY = {
  name: "This Mate",
  ...recordedMateFace(undefined),
  project: undefined,
  connected: false,
} as const;

export function ZeropsNewProjectComingPage({ birthId }: { readonly birthId: string }) {
  const birth = useSharedBirths().find((entry) => entry.id === birthId);
  const made = useCreation(birthId);
  // The creation this tab runs draws its own steps until its Mate's view takes the route: HQ
  // listing its birth meanwhile changes nothing the person sees. The shared stage is for a birth
  // nobody runs here, or one that stopped.
  return birth === undefined || (made !== undefined && made.failed === null) ? (
    <LocalNewProjectComingPage birthId={birthId} />
  ) : (
    <SharedNewProjectComingPage birth={birth} />
  );
}

function SharedNewProjectComingPage({ birth }: { readonly birth: SharedBirth }) {
  const navigate = useNavigate();
  const router = useRouter();
  const ladderFilmVisit = useLadderFilmVisit();
  useEffect(() => {
    if (birth.projectId === null) return;
    const target = { ...newMateView(birth.projectId), replace: true, state: { ladderFilmVisit } };
    let current = true;
    const go = () => {
      if (current) void navigate(target);
    };
    void router.preloadRoute(target).then(go, go);
    return () => {
      current = false;
    };
  }, [birth.projectId, ladderFilmVisit, navigate, router]);
  return (
    <SharedBirthStage
      birth={birth}
      film={ladderFilmVisit !== undefined ? <LadderFilm /> : undefined}
    />
  );
}

function LocalNewProjectComingPage({ birthId }: { readonly birthId: string }) {
  const navigate = useNavigate();
  const router = useRouter();
  const ladderFilmVisit = useLadderFilmVisit();
  const birth = useCreation(birthId);
  const endActions = useCreationEnds();

  // The platform took its Mate's project: that Mate's view takes the route, in place of this one —
  // once it can paint, so the page never goes blank between the two.
  const handOver = useMemo(() => newProjectHandOver(birth), [birth]);
  useEffect(() => {
    if (handOver === null) return;
    let current = true;
    const target = { ...handOver, state: { ladderFilmVisit } };
    // A preload that fails still hands over: the route then loads as any other.
    const go = () => {
      if (current) void navigate(target);
    };
    void router.preloadRoute(target).then(go, go);
    return () => {
      current = false;
    };
  }, [handOver, ladderFilmVisit, navigate, router]);

  // Let go of here or from its row (*Dismiss*, *Start over*): its view goes with it, to the
  // projects, never standing on a creation nobody holds.
  const held = useRef(false);
  useEffect(() => {
    if (birth !== undefined) {
      held.current = true;
      return;
    }
    if (held.current) void navigate({ to: "/zerops", replace: true });
  }, [birth, navigate]);

  // Its clock runs while it does, from the press.
  const nowMs = useSecondsNowMs(
    birth !== undefined && birth.failed === null && birth.projectId === null,
  );
  // The steps this tab runs go under the project's row — an added Mate's under its copy — as its
  // Mate's own view draws them after the hand-over.
  const progress = useMemo((): ArrivalProgress | undefined => {
    if (birth === undefined) return undefined;
    return {
      ...newProjectProgress(birth, null, nowMs),
      // Its Mate's press has not begun: the platform has not taken its project.
      press: creationSubsteps(birth),
    };
  }, [birth, nowMs]);

  const mate =
    birth === undefined
      ? NOBODY
      : {
          name: birth.botName,
          tint: birth.face.tint,
          shape: birth.face.shape,
          project: birth.name,
          connected: false,
        };
  const projects = <Link to="/zerops" />;
  const coming = birth === undefined ? undefined : newProjectComing(birth);
  // A creation that stopped before Zerops took it ends here — an Add refused for certain also
  // starts over with its name to change.
  const ends = birth === undefined ? null : creationEnds(birth);
  const view: MateEmptyComing =
    coming === undefined
      ? {
          kind: "unreachable",
          below: (
            <MateOpeningLine
              onTryNow={undefined}
              phrase={mateOpeningPhrase(
                { kind: "unreachable", reachability: null },
                { nowMs, mateName: mate.name },
              )}
              projects={projects}
              projectUrl={undefined}
            />
          ),
        }
      : {
          kind: coming.kind,
          pressed: true,
          sentence: comingSentenceOf({ coming, progress }),
          below: (
            <ComingBelow
              coming={coming}
              film={
                ladderFilmVisit !== undefined && coming.kind === "coming" ? (
                  <LadderFilm />
                ) : undefined
              }
              mate={mate}
              nowMs={nowMs}
              onTryAgain={() => {
                if (birth !== undefined) tryCreationAgain(birth);
              }}
              {...(birth === undefined ? {} : { addCredit: hqCreditUrl(birth.organizationId) })}
              {...(ends === null
                ? {}
                : {
                    ends: {
                      ...(ends.startOver === null
                        ? {}
                        : {
                            onStartOver: () => {
                              if (birth !== undefined) endActions.startOver(birth);
                            },
                          }),
                      onDismiss: () => {
                        if (birth !== undefined) endActions.dismiss(birth);
                      },
                    },
                  })}
              progress={progress}
              projects={projects}
            />
          ),
        };

  return (
    <MateComingFrame header={<MateComingHeader mate={{ ...mate, projectUrl: undefined }} />}>
      <MateEmptyStateView
        coming={view}
        // Landed on from the press: the dialog is gone, and the headline takes the focus.
        focusOnArrival
        mate={mate}
        phase={null}
        signIn={null}
        signInStanding={null}
        unknown={null}
      />
    </MateComingFrame>
  );
}
