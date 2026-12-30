/**
 * The Chief page (`/chief`), which the menu's top row opens while the person has no Chief to talk
 * to: the stage a Mate's empty conversation stands on (`MateEmptyStateView`) — the Chief's mark,
 * one headline, the sentence under it, one slot — saying what a Chief is over *Set up Chief*. The
 * press sends its Create to HQ (`chiefSetup.ts`), and the stage becomes a coming Mate's, its one
 * bar standing from there: here while its project is made, then in the Chief's own view
 * (`ZeropsMateComingPage`), which hands over to its conversation. A Create HQ refused says why and
 * offers *Try again* or *Start again*; a birth HQ stopped stands as every birth's (`SharedBirthStage`).
 */
import {
  restartChiefSetup,
  startChiefSetup,
  tryChiefSetupAgain,
  useChiefSetup,
} from "~/zerops/chiefSetup";
import { CHIEF_NAME } from "@t3tools/client-runtime/zerops/chief";
import { useMyMateFaces } from "~/zerops/mateFaces";
import { useOwnChief } from "~/zerops/ownChief";
import { useOwnChiefBirth } from "~/zerops/sharedBirths";
import { useOrgOffers } from "~/zerops/useHqOffers";
import { MATE_SHAPE_OF_TINT } from "@t3tools/shared/brand";

import { Button } from "../../ui/button";
import { ArrivalSwap } from "../ArrivalSwap";
import { Progress } from "../../ui/progress";
import { MateFaceAsMark } from "../primitives";
import {
  MateComingFrame,
  MateComingHeader,
  SharedBirthStage,
  ZeropsMateComingPage,
} from "../ZeropsMateComingPage";
import { MateEmptyStateView, type MateEmptyComing } from "../ZeropsMateEmptyState";
import { ChiefLeads, type LedMate } from "./ChiefLeads";
import { CHIEF_IS, chiefPageView, type ChiefPageView } from "./chiefTop.logic";
import { Text } from "~/components/ui/text";

/** The Chief as its page draws it before it exists: the product's mark, its name. */
const CHIEF_DRAWN = {
  name: CHIEF_NAME,
  tint: "slate",
  shape: MATE_SHAPE_OF_TINT.slate,
  project: undefined,
  connected: false,
  chief: true,
} as const;

export function ChiefPage() {
  const own = useOwnChief();
  const birth = useOwnChiefBirth();
  const { setup, startedAtMs } = useChiefSetup();
  const mates = useMyMateFaces();
  const create = useOrgOffers()("create_app");
  const view = chiefPageView({
    own,
    setup,
    pressedAt: startedAtMs,
    birth,
    mayCreate: create.kind !== "refused",
  });
  if (view.kind === "birth") return <SharedBirthStage birth={view.birth} />;
  if (view.kind === "coming")
    return <ZeropsMateComingPage key={view.projectId} projectId={view.projectId} holdScreenLease />;
  return (
    <MateFaceAsMark.Provider value>
      <MateComingFrame
        header={<MateComingHeader arriving mate={{ ...CHIEF_DRAWN, projectUrl: undefined }} />}
      >
        {view.kind === "reading" ? null : (
          <ChiefStage
            mates={mates}
            onAgain={tryChiefSetupAgain}
            onSetUp={startChiefSetup}
            onStartAgain={restartChiefSetup}
            view={view}
          />
        )}
      </MateComingFrame>
    </MateFaceAsMark.Provider>
  );
}

/**
 * The page's stage in each of its states before the Chief exists (`chiefPageView`), for the page
 * and a design harness alike: props only.
 */
export function ChiefStage({
  view,
  mates,
  onSetUp,
  onAgain,
  onStartAgain,
}: {
  readonly view: Exclude<ChiefPageView, { kind: "reading" | "birth" | "coming" }>;
  /** The person's own Mates: whom the offer draws the Chief over. */
  readonly mates: ReadonlyArray<LedMate>;
  readonly onSetUp: () => void;
  readonly onAgain: () => void;
  readonly onStartAgain: (birthId: string) => void;
}) {
  const coming = ((): MateEmptyComing => {
    switch (view.kind) {
      case "offer":
        return {
          kind: "coming",
          face: "idle",
          headline: CHIEF_IS.headline,
          sentence: `${CHIEF_IS.sentence} ${CHIEF_IS.approval}`,
          below: (
            <ArrivalSwap id="offer" kind="slot">
              <div className="flex flex-col items-center gap-3">
                <Button
                  data-zerops-surface="chief-set-up"
                  disabled={view.blocked !== undefined}
                  onClick={onSetUp}
                  size="lg"
                  variant="primary"
                >
                  Set up Chief
                </Button>
                <Text render={<p />} variant="remark">
                  {view.blocked ?? CHIEF_IS.takes}
                </Text>
              </div>
            </ArrivalSwap>
          ),
        };
      case "making":
        return {
          kind: "coming",
          step: "creating",
          since: view.since ?? undefined,
          pressed: true,
          below: null,
        };
      case "refused": {
        const { action, birthId, reason } = view.setup;
        const again = action === "try-again";
        return {
          kind: "failed",
          face: "needs",
          headline: "Setting up your Chief stopped.",
          sentence: again ? "Try again asks for the same Chief. Only one is ever made." : undefined,
          pressed: true,
          below: (
            <ArrivalSwap id="refused" kind="slot">
              <div className="w-full max-w-md text-start" data-zerops-surface="chief-setup">
                <Progress
                  at={0}
                  identity={birthId}
                  label="Setting up your Chief"
                  steps={["Making its workspace"]}
                  view={{
                    state: "failed",
                    cause: `Making its workspace stopped. ${reason}`,
                    ...(action === null
                      ? {}
                      : {
                          action: (
                            <Button
                              onClick={again ? onAgain : () => onStartAgain(birthId)}
                              size="sm"
                            >
                              {again ? "Try again" : "Start again"}
                            </Button>
                          ),
                        }),
                  }}
                />
              </div>
            </ArrivalSwap>
          ),
        };
      }
    }
  })();
  return (
    <MateEmptyStateView
      coming={coming}
      // In the face's own box, so its press changes the picture for the face and moves nothing.
      faceSlot={
        view.kind === "offer" && mates.length > 0 ? (
          <span className="grid place-items-center">
            <span className="scale-154">
              <ChiefLeads mates={mates} />
            </span>
          </span>
        ) : undefined
      }
      mate={CHIEF_DRAWN}
      phase={null}
      signIn={null}
      signInStanding={null}
      unknown={null}
    />
  );
}
