/**
 * The invented crewmates the crew's kit pages draw: a Mate's crew, its seats and the states a face
 * shows. Not a playground: the registry reads `.tsx`.
 */
import type { CrewLineUpSeat } from "@t3tools/client-runtime/zerops/crew/crewLineUp";

type Seat = Omit<CrewLineUpSeat, "kind" | "state">;

export const KIT_CREWMATES = {
  ines: { handle: "ines", name: "Ines", tint: "coral", shape: "pentagon" },
  theo: { handle: "theo", name: "Theo", tint: "amber", shape: "hexagon" },
  pax: { handle: "pax", name: "Pax", tint: "sky", shape: "pick" },
  mira: { handle: "mira", name: "Mira", tint: "olive", shape: "clover" },
  nell: { handle: "nell", name: "Nell", tint: "rose", shape: "flower" },
  rui: { handle: "rui", name: "Rui", tint: "sky", shape: "squircle" },
  kit: { handle: "kit", name: "Kit", tint: "coral", shape: "gem" },
  edda: { handle: "edda", name: "Edda", tint: "amber", shape: "hexagon" },
  moss: { handle: "moss", name: "Moss", tint: "sand", shape: "seal" },
  vale: { handle: "vale", name: "Vale", tint: "olive", shape: "clover" },
  lark: { handle: "lark", name: "Lark", tint: "violet", shape: "gem" },
  opal: { handle: "opal", name: "Opal", tint: "slate", shape: "squircle" },
  /** A name of 14 characters. */
  long: { handle: "long", name: "Christabelline", tint: "violet", shape: "seal" },
} as const satisfies Record<string, Seat>;

export type KitCrewmate = keyof typeof KIT_CREWMATES;

/** One crewmate in a seat, idle unless said. */
export const kitSeat = (
  who: KitCrewmate,
  kind: CrewLineUpSeat["kind"],
  state: CrewLineUpSeat["state"] = "idle",
): CrewLineUpSeat => ({ ...KIT_CREWMATES[who], kind, state });

/** The reader, standing in Reviews while nobody sits there. */
export const KIT_READER = { name: "Dana Kovač" };

/** The crews the kit pages draw, by what each shows. */
export const KIT_CREWS = {
  three: [kitSeat("ines", "lead"), kitSeat("theo", "writer"), kitSeat("mira", "reader")],
  you: [kitSeat("ines", "lead"), kitSeat("theo", "writer"), kitSeat("pax", "writer")],
  six: [
    kitSeat("nell", "lead"),
    kitSeat("rui", "writer"),
    kitSeat("kit", "writer"),
    kitSeat("edda", "writer"),
    kitSeat("moss", "writer"),
    kitSeat("vale", "reader"),
  ],
  nine: [
    kitSeat("nell", "lead"),
    kitSeat("rui", "writer"),
    kitSeat("kit", "writer"),
    kitSeat("edda", "writer"),
    kitSeat("moss", "writer"),
    kitSeat("theo", "writer"),
    kitSeat("pax", "writer"),
    kitSeat("lark", "writer"),
    kitSeat("vale", "reader"),
  ],
  states: [
    kitSeat("ines", "lead", "working"),
    kitSeat("theo", "writer", "working"),
    kitSeat("mira", "reader", "asks"),
  ],
  failed: [kitSeat("ines", "lead"), kitSeat("pax", "writer", "failed"), kitSeat("theo", "writer")],
  noLead: [kitSeat("theo", "writer"), kitSeat("mira", "reader")],
  leaving: [
    kitSeat("ines", "lead", "leaving"),
    kitSeat("theo", "writer"),
    kitSeat("mira", "reader"),
  ],
  long: [kitSeat("ines", "lead"), kitSeat("long", "writer"), kitSeat("theo", "writer")],
  empty: [],
} as const satisfies Record<string, ReadonlyArray<CrewLineUpSeat>>;

export type KitCrew = keyof typeof KIT_CREWS;
