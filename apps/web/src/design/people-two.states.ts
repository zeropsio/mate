const together = "Two people at once";

export default {
  title: "Two people on one design",
  area: "Panels",
  states: [
    { id: "both", group: together, label: "Ada and Mira, each through her own Mate" },
    { id: "typing", group: together, label: "Mira is typing in Home's headline" },
    { id: "late", group: together, label: "Changes reach the other Mate seconds late" },
    { id: "seats", group: together, label: "Ana at two Mates of hers, and Ben" },
    { id: "crowd", group: together, label: "Five seats, two canvases: four faces beside each" },
    {
      id: "tabs",
      group: together,
      label: "Ana's two tabs at one Mate; the right one's link is lost",
    },
    { id: "away", group: together, label: "Ada's link is lost for a while, then back" },
    {
      id: "notes",
      group: together,
      label: "Mira is told a change of hers went, and an undo not taken",
    },
    { id: "rewrite", group: together, label: "Juno's agent writes Home whole every 0.3 s" },
    {
      id: "rough",
      group: together,
      label: "A bad link: words late, some lost, a stall every 3 s",
    },
    { id: "free", group: together, label: "One page whose things stand free, nobody else at it" },
    {
      id: "free-late",
      group: together,
      label: "The same, each change 1.5 s late at the other Mate",
    },
    {
      id: "free-later",
      group: together,
      label: "The same, each change 8 s late at the other Mate",
    },
    {
      id: "free-back",
      group: together,
      label: "The same, 1.5 s late, and a page one change older for 50 ms a second after",
    },
    { id: "bench", group: together, label: "The everyday acts' page: three grey boxes on Home" },
    {
      id: "bench-agent",
      group: together,
      label: "The same, Juno's agent putting a section before Box 2 and back every 2 s",
    },
  ],
} as const;
