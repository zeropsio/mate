/**
 * Joining shapes in the properties: where two or more shapes are selected, the four ways of
 * joining them; where a joined shape is, the way it joins (another one pressed changes it), with
 * Flatten and Separate at the head. Nothing for anything else.
 */
import { JOIN_KINDS, JOIN_WORDS, joinKindOf, type JoinKind } from "@t3tools/shared/design/joined";
import {
  SplineIcon,
  SquaresExcludeIcon,
  SquaresIntersectIcon,
  SquaresSubtractIcon,
  SquaresUniteIcon,
  UngroupIcon,
} from "lucide-react";

import type { ReactNode } from "react";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import {
  flattenJoin,
  joinableOf,
  joinSelectedOf,
  joinShapes,
  separateJoin,
  setJoinKind,
} from "../paint/joins";
import { Choices, IconPress, InspectorRow, InspectorSection } from "./InspectorParts";

const ICONS: Readonly<Record<JoinKind, ReactNode>> = {
  unite: <SquaresUniteIcon />,
  subtract: <SquaresSubtractIcon />,
  intersect: <SquaresIntersectIcon />,
  exclude: <SquaresExcludeIcon />,
};

const CHOICES = JOIN_KINDS.map((kind) => ({
  value: kind,
  label: JOIN_WORDS[kind].act,
  icon: ICONS[kind],
}));

export function JoinSection() {
  const store = useDesignSessionStore();
  // One word for what the selection is: a joined shape's kind, shapes that join, or neither.
  const stands = useDesignSession((s) => {
    const kind = joinKindOf(joinSelectedOf(s)?.join);
    return kind ?? (joinableOf(s) !== null ? "joinable" : null);
  });
  const mayEdit = useDesignSession((s) => s.mayEdit);
  if (stands === null) return null;
  const joined = stands !== "joinable";
  return (
    <InspectorSection
      actions={
        joined ? (
          <>
            <IconPress icon={<SplineIcon />} name="Flatten" onPress={() => flattenJoin(store)} />
            <IconPress
              icon={<UngroupIcon />}
              name="Separate"
              onPress={() => void separateJoin(store)}
            />
          </>
        ) : undefined
      }
      title="Join"
    >
      <InspectorRow>
        <Choices
          choices={CHOICES}
          disabled={!mayEdit}
          name="How the shapes join"
          onChoose={(kind) => {
            if (joined) void setJoinKind(store, kind);
            else void joinShapes(store, kind);
          }}
          value={joined ? stands : null}
        />
      </InspectorRow>
    </InspectorSection>
  );
}
