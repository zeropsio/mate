/**
 * What each of a Mate's crews does now, at the head of its Crew visit: the crew's line
 * (`CrewPulseRow`: who works, the count of its pieces by the one rule, since when), then each piece
 * under way with its crewmate's face, its title and what that crewmate does this moment or why it
 * waits, then how many more wait their turn. Only crews with a pulse stand here; it draws the
 * answers of `crewPulse` and the crews card's runs (`useCrewCardRuns`) and decides nothing.
 */
import type { CrewPulseLine } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { CREW_PULSE_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { formatRunClock } from "@t3tools/client-runtime/zerops";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";

import type { CrewPopoverRun } from "~/components/chat/appBar/AppBarPopovers";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { MateFace } from "../primitives";
import { CrewPulseRow } from "./CrewPulseRow";

/** A crewmate as its seat in the crew wears it. */
export interface CrewNowSeat {
  readonly handle: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
}

/** One crew with a pulse: its line, its pieces under way, and its crewmates' faces. */
export interface CrewNowCrew {
  readonly crewId: string;
  readonly line: CrewPulseLine;
  readonly run: CrewPopoverRun | undefined;
  readonly seats: ReadonlyArray<CrewNowSeat>;
}

/** How long a crewmate's turn has run, by the second. */
function TurnClock({ since }: { readonly since: string }) {
  const nowMs = useSecondsNowMs(true);
  const ms = nowMs - Date.parse(since);
  return Number.isNaN(ms) ? null : (
    <Text render={<span />} variant="meta">
      {formatRunClock(Math.max(0, ms))}
    </Text>
  );
}

function CrewNowCard({ crew, named }: { readonly crew: CrewNowCrew; readonly named: boolean }) {
  const pieces = crew.run?.pieces ?? [];
  const upNext = crew.run?.upNext ?? 0;
  return (
    <Section
      data-crew-now={crew.crewId}
      level={3}
      size="panel"
      title={named ? crew.line.name : "Now"}
    >
      <Card size="rows" variant="flat">
        <div className="flex min-h-10 items-center px-2.5">
          <CrewPulseRow line={crew.line} />
        </div>
        {pieces.length === 0 ? null : (
          <List edges="top">
            {pieces.map((piece) => {
              const seat = crew.seats.find((each) => each.handle === piece.handle);
              return (
                <Row
                  data-crew-now-piece={piece.taskId}
                  key={piece.taskId}
                  lead={
                    seat === undefined ? null : (
                      <MateFace
                        shape={seat.shape}
                        size={32}
                        state={piece.moves ? "working" : "idle"}
                        tint={seat.tint}
                      />
                    )
                  }
                  // Who, on what; at its end how long its turn runs, or why it waits.
                  line={piece.title}
                  meta={
                    piece.moves ? (
                      piece.since === null ? null : (
                        <TurnClock since={piece.since} />
                      )
                    ) : piece.words === null ? null : (
                      <Text render={<span />} variant="meta">
                        {piece.words}
                      </Text>
                    )
                  }
                  title={seat?.name ?? piece.handle}
                />
              );
            })}
          </List>
        )}
        {upNext === 0 ? null : (
          <Text className="px-2.5 pt-1 pb-1.5" render={<p />} variant="meta">
            {CREW_PULSE_WORDS.moreUpNext(upNext)}
          </Text>
        )}
      </Card>
    </Section>
  );
}

export function CrewNow({ crews }: { readonly crews: ReadonlyArray<CrewNowCrew> }) {
  if (crews.length === 0) return null;
  return (
    <div className="flex flex-col gap-6" data-crew-now-list="">
      {crews.map((crew) => (
        <CrewNowCard crew={crew} key={crew.crewId} named={crews.length > 1} />
      ))}
    </div>
  );
}
