/**
 * The Chief page (`/chief`), which the menu's top row opens while the person has no Chief to talk
 * to: the stage a Mate's empty conversation stands on (`MateEmptyStateView`) — the Chief's mark,
 * one headline, the sentence under it, one slot — saying what a Chief is over *Set up Chief*. The
 * press sends its Create to HQ (`chiefSetup.ts`): the button hands over to its step in place, a
 * Create HQ refused says why and offers *Try again* or *Start again*. HQ's birth stands here once it is listed
 * (`SharedBirthStage`), and once it is set up the page is the Chief's own view while its container
 * comes up (`ZeropsMateComingPage`), which hands over to its conversation.
 */
import {
  restartChiefSetup,
  startChiefSetup,
  tryChiefSetupAgain,
  useChiefSetup,
} from "~/zerops/chiefSetup";
import { CHIEF_NAME } from "@t3tools/client-runtime/zerops/chief";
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
import {
  CHIEF_SETUP_DOING,
  CHIEF_SETUP_ESTIMATE_MS,
  chiefSetupSteps,
} from "~/zerops/chiefSetup.logic";
import { chiefPageView, type ChiefPageView } from "./chiefTop.logic";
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
  const create = useOrgOffers()("create_app");
  const view = chiefPageView({ own, setup, mayCreate: create.kind !== "refused" });
  if (birth !== undefined) return <SharedBirthStage birth={birth} />;
  if (view.kind === "coming")
    return <ZeropsMateComingPage key={view.projectId} projectId={view.projectId} holdScreenLease />;
  return (
    <MateFaceAsMark.Provider value>
      <MateComingFrame
        header={<MateComingHeader arriving mate={{ ...CHIEF_DRAWN, projectUrl: undefined }} />}
      >
        {view.kind === "reading" ? null : (
          <ChiefStage
            onAgain={tryChiefSetupAgain}
            onSetUp={startChiefSetup}
            onStartAgain={restartChiefSetup}
            startedAtMs={startedAtMs}
            view={view}
          />
        )}
      </MateComingFrame>
    </MateFaceAsMark.Provider>
  );
}

/** What a Chief is for, in the person's words: one headline and the sentence under it. */
const CHIEF_IS = {
  headline: "One Mate for all your projects.",
  sentence:
    "Ask it what runs where, what it costs, or who has access. Anything it would change waits for your approval.",
} as const;

/**
 * The page's stage in each of its states before the Chief exists (`chiefPageView`), for the page
 * and a design harness alike: props only.
 */
export function ChiefStage({
  view,
  onSetUp,
  onAgain,
  onStartAgain,
  startedAtMs = null,
}: {
  readonly view: Exclude<ChiefPageView, { kind: "reading" | "coming" }>;
  readonly onSetUp: () => void;
  readonly onAgain: () => void;
  readonly onStartAgain: (birthId: string) => void;
  /** When this tab pressed *Set up Chief*: the row's clock; `null` when unknown. */
  readonly startedAtMs?: number | null;
}) {
  const coming = ((): MateEmptyComing => {
    switch (view.kind) {
      case "offer":
        return {
          kind: "coming",
          face: "idle",
          headline: CHIEF_IS.headline,
          sentence: CHIEF_IS.sentence,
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
                {view.blocked === undefined ? null : (
                  <Text render={<p />} variant="description">
                    {view.blocked}
                  </Text>
                )}
              </div>
            </ArrivalSwap>
          ),
        };
      case "steps": {
        const stopped = view.setup.phase === "failed";
        const action = view.setup.phase === "failed" ? view.setup.action : null;
        const again = action === "try-again";
        const steps = chiefSetupSteps(view.setup);
        const on = steps.findIndex((step) => step.state === "active" || step.state === "failed");
        const at = on === -1 ? steps.length - 1 : on;
        return {
          kind: stopped ? "failed" : "coming",
          face: stopped ? "needs" : "working",
          headline: stopped ? "Setting up your Chief stopped." : "Setting up your Chief.",
          sentence: stopped
            ? again
              ? "Try again asks for the same Chief. HQ makes it once."
              : undefined
            : "Chief comes up on its own, whether this tab stays open or not.",
          pressed: true,
          below: (
            <ArrivalSwap id="steps" kind="slot">
              <div className="w-full max-w-md text-start" data-zerops-surface="chief-setup">
                <Progress
                  at={at}
                  estimateMs={CHIEF_SETUP_ESTIMATE_MS}
                  identity={view.setup.birthId}
                  label="Setting up your Chief"
                  startedAtMs={startedAtMs}
                  steps={CHIEF_SETUP_DOING}
                  view={
                    stopped
                      ? {
                          state: "failed",
                          cause: `${CHIEF_SETUP_DOING[at]} stopped. ${steps[at]?.detail ?? ""}`,
                          ...(action !== null
                            ? {
                                action: (
                                  <Button
                                    onClick={
                                      again ? onAgain : () => onStartAgain(view.setup.birthId)
                                    }
                                    size="sm"
                                  >
                                    {again ? "Try again" : "Start again"}
                                  </Button>
                                ),
                              }
                            : {}),
                        }
                      : undefined
                  }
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
      mate={CHIEF_DRAWN}
      phase={null}
      signIn={null}
      signInStanding={null}
      unknown={null}
    />
  );
}
