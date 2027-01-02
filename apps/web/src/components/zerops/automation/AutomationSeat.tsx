/**
 * The Automation row's seat, in the menu and on the overview card: up to three of its Mates' faces,
 * its lead in front (`automationRowReading`), the ring while one works and the needs-you dot while
 * one asks the reader; with no Mate yet, the outline of one. In the menu they are grey: nobody's.
 */
import { FaceCluster } from "../primitives";
import { EmptyFace } from "./marks";
import type { AutomationRowReading } from "./automationRow.logic";

export function AutomationSeat({
  reading,
  ground,
}: {
  readonly reading: AutomationRowReading;
  readonly ground: "menu" | "card";
}) {
  if (reading.faces.length === 0)
    return (
      <span className="grid size-8 place-items-center text-muted-foreground/60">
        <EmptyFace className="size-6" />
      </span>
    );
  return (
    <FaceCluster
      asks={reading.asks}
      faces={reading.faces.map((face) => ({
        key: face.projectId,
        tint: face.tint,
        shape: face.shape,
        state: face.state,
        quiet: ground === "menu",
      }))}
      greets
      ground={ground}
      size={32}
      works={reading.works}
    />
  );
}
