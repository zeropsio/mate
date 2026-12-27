import { OrganizationVoicePage } from "~/components/voice/VoicePages";

import { organizationEvidence } from "./add-mate.fixtures";
import { defineFlow, type EvidenceFixture } from "./mount";
import { VoiceForEveryone, type VoiceForEveryoneProps } from "./voice-for-everyone.fixtures";
import states from "./voice-for-everyone.states";

/** `nowhere`: the page itself, which stands in no organization here. */
type DrawnProps = VoiceForEveryoneProps & { readonly nowhere?: true };

const Drawn = ({ nowhere, ...props }: DrawnProps) =>
  nowhere ? <OrganizationVoicePage /> : <VoiceForEveryone {...props} />;

type StateId = (typeof states.states)[number]["id"];

const TYPED = "sk-typed-in-the-drawing";
const ON = { by: "Jana", on: "Dec 1" } as const;
const EVA = { viewer: "eva" } as const;
const REFUSES = { reason: "key-refused" } as const;
const REFUSED = { ...ON, trouble: REFUSES } as const;
const LIMIT = { ...ON, trouble: { reason: "no-credit", limit: "key" } } as const;
const CREDIT = { ...ON, trouble: { reason: "no-credit", limit: "credit" } } as const;
const ASKED = { state: "asked", at: "today at 14:05" } as const;

const drawn: Record<StateId, DrawnProps> = {
  walk: { walk: true },

  "admin-button": {},
  "admin-card": { cardOpen: true },
  "admin-checking": { cardOpen: true, draft: { typed: TYPED, checking: true } },
  "admin-key-refused": {
    cardOpen: true,
    draft: {
      typed: TYPED,
      refused: { text: "OpenAI refused this key. Check that you copied all of it." },
    },
  },
  "admin-alone": { cardOpen: true, world: { alone: true } },
  "admin-asked": { world: { place: "needs-you", ask: ASKED, alsoAsking: ["Tom"] } },
  "admin-page-off": { world: { place: "organization", ask: ASKED, alsoAsking: ["Tom"] } },
  "admin-page-nowhere": { nowhere: true },
  "admin-page": { world: { place: "organization", shared: ON } },

  "member-card": { cardOpen: true, world: EVA },
  "member-asked": { cardOpen: true, world: { ...EVA, ask: ASKED } },
  "member-not-now": {
    cardOpen: true,
    world: { ...EVA, ask: { state: "not-now", by: "Jana", on: "Dec 27" } },
  },
  "member-on": { told: true, world: { ...EVA, shared: ON } },
  "member-first": { cardOpen: true, world: { ...EVA, shared: ON } },
  "member-second": { calling: true, world: { ...EVA, shared: ON, met: ["eva"] } },

  "own-card": { cardOpen: true, ownOpen: true, world: EVA },
  "you-none": { world: { ...EVA, place: "you" } },
  "you-none-admin": { world: { place: "you" } },
  "you-shared": { world: { ...EVA, place: "you", shared: ON } },
  "you-use-own": { formOpen: true, world: { ...EVA, place: "you", shared: ON } },
  "you-own": { world: { ...EVA, place: "you", own: { eva: {} } } },
  "you-both": { world: { ...EVA, place: "you", shared: ON, own: { eva: {} } } },
  "you-elsewhere": {
    elsewhere: "Acme",
    several: true,
    world: { ...EVA, place: "you", organization: "Northwind" },
  },
  panel: { world: { place: "panel" } },
  mate: { world: { place: "mate", shared: ON } },

  usage: { world: { place: "usage", shared: ON } },
  "usage-day": { usage: { initialDay: "2026-12-18" }, world: { place: "usage", shared: ON } },
  "usage-person": {
    usage: { initialSplit: "person", detailsOpen: true },
    world: { place: "usage", shared: ON },
  },
  "usage-member-day": {
    usage: { initialDay: "2026-12-18" },
    world: { ...EVA, place: "usage", shared: ON },
  },
  "usage-member": { world: { ...EVA, place: "usage", shared: ON } },

  "refused-admin": { world: { shared: REFUSED, met: ["jana"] } },
  "refused-admin-card": { cardOpen: true, world: { shared: REFUSED, met: ["jana"] } },
  "refused-needs-you": { world: { place: "needs-you", shared: REFUSED } },
  "refused-page": { world: { place: "organization", shared: REFUSED } },
  "limit-admin": { cardOpen: true, world: { shared: LIMIT, met: ["jana"] } },
  "credit-admin": { cardOpen: true, world: { shared: CREDIT, met: ["jana"] } },
  "model-admin": {
    cardOpen: true,
    world: { shared: { ...ON, trouble: { reason: "model-refused" } }, met: ["jana"] },
  },
  "credit-page": { world: { place: "organization", shared: CREDIT } },
  "refused-member": { world: { ...EVA, shared: REFUSED, met: ["eva"] } },
  "limit-member": { cardOpen: true, world: { ...EVA, shared: LIMIT, met: ["eva"] } },
  "refused-own": {
    cardOpen: true,
    world: { ...EVA, shared: ON, own: { eva: { trouble: REFUSES } }, met: ["eva"] },
  },
  "refused-you": {
    world: { ...EVA, place: "you", shared: ON, own: { eva: { trouble: REFUSES } } },
  },

  "chief-card": { cardOpen: true, chief: true },
  "chief-first": { cardOpen: true, chief: true, world: { shared: ON } },
};

const fixture = (props: DrawnProps): EvidenceFixture<DrawnProps> => ({
  kind: "evidence",
  evidence: organizationEvidence,
  props,
});

export default defineFlow<(typeof states.states)[number], DrawnProps>(states, {
  view: Drawn,
  frame: "page",
  states: Object.fromEntries(
    Object.entries(drawn).map(([id, props]) => [id, fixture(props)]),
  ) as Record<StateId, EvidenceFixture<DrawnProps>>,
});
