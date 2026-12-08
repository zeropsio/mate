import {
  crewCluster,
  type CrewClusterCrewmate,
} from "@t3tools/client-runtime/zerops/crew/crewLineUp";

import {
  FaceCluster,
  type FaceClusterCorner,
  type FaceClusterSize,
} from "~/components/zerops/primitives";

import { defineKitSection } from "../kitSection";
import { KIT_CREWMATES, type KitCrewmate } from "../playground/crewmates";
import { Specimen, SpecimenBlock, SpecimenGrid, Specimens } from "../Specimen";
import { specimenLabel } from "../specimenLabel";

const SIZES: ReadonlyArray<FaceClusterSize> = [36, 32, 20, 16];
const CORNERS: ReadonlyArray<FaceClusterCorner | null> = [null, "working", "asks"];

const crewmates = (
  who: ReadonlyArray<KitCrewmate>,
  state: CrewClusterCrewmate["state"] = "idle",
): ReadonlyArray<CrewClusterCrewmate> =>
  who.map((handle, index) => ({ ...KIT_CREWMATES[handle], state: index === 0 ? state : "idle" }));

/** A Mate's crewmates as the pill draws them: the cluster, and how many more beside it. */
function Crewmates({
  who,
  size = 32,
  state,
}: {
  readonly who: ReadonlyArray<KitCrewmate>;
  readonly size?: FaceClusterSize;
  readonly state?: CrewClusterCrewmate["state"];
}) {
  const cluster = crewCluster(crewmates(who, state));
  return (
    <span className="flex items-center gap-1">
      <FaceCluster
        corner={cluster.corner}
        emptySeat={cluster.emptySeat}
        faces={cluster.faces}
        ground="card"
        size={size}
      />
      {cluster.more === 0 ? null : (
        <span className="text-caption font-medium text-muted-foreground tabular-nums">{`+${String(cluster.more)}`}</span>
      )}
    </span>
  );
}

function FaceClusterSpecimens() {
  return (
    <Specimens>
      <SpecimenBlock
        note="One with its crew's empty seat beside it, two on the diagonal, three as a triangle, the first on top; past three, the count beside it."
        title="Faces"
      >
        <SpecimenGrid>
          <Specimen
            label={specimenLabel({ faces: 1, size: 32 })}
            note="One crewmate: an empty seat"
          >
            <Crewmates who={["theo"]} />
          </Specimen>
          <Specimen label={specimenLabel({ faces: 2, size: 32 })}>
            <Crewmates who={["ines", "theo"]} />
          </Specimen>
          <Specimen label={specimenLabel({ faces: 3, size: 32 })}>
            <Crewmates who={["ines", "theo", "mira"]} />
          </Specimen>
          <Specimen label={specimenLabel({ faces: 3, size: 32 })} note="Five crewmates: +2 beside">
            <Crewmates who={["ines", "theo", "mira", "pax", "nell"]} />
          </Specimen>
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock note="One corner, outside the faces: at work, or asking you." title="Corner">
        <SpecimenGrid>
          {CORNERS.map((corner) => (
            <Specimen
              key={String(corner)}
              label={specimenLabel({ corner: corner ?? "null", size: 32 })}
            >
              <Crewmates
                state={corner === "asks" ? "asks" : corner === "working" ? "working" : "idle"}
                who={["ines", "theo", "mira"]}
              />
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
      <SpecimenBlock
        note="36 the menu's project row, 32 the pill, 20 a row or a sheet, 16 the pill's project mark."
        title="Sizes"
      >
        <SpecimenGrid>
          {SIZES.map((size) => (
            <Specimen key={size} label={specimenLabel({ size })}>
              <Crewmates size={size} state="working" who={["ines", "theo", "mira"]} />
            </Specimen>
          ))}
        </SpecimenGrid>
      </SpecimenBlock>
    </Specimens>
  );
}

export default defineKitSection({
  id: "face-cluster",
  title: "FaceCluster",
  purpose:
    "Several Mates as one mark: a project's in the menu, a Mate's crewmates in the pill and in a row.",
  group: "Chosen",
  kind: "Identity",
  source: "apps/web/src/components/zerops/primitives/FaceCluster.tsx",
  render: () => <FaceClusterSpecimens />,
});
