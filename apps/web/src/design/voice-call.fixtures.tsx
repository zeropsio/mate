import { type DrawnCall, DrawnCallBox, PlayedCall } from "~/components/chat/call/DrawnCall";

const LIVE = { link: "live", greeted: true } as const;
const said = (
  words: string,
  more: { readonly cut?: boolean; readonly quiet?: boolean; readonly passed?: boolean } = {},
) => ({
  id: "said",
  words: words.split(" "),
  cut: false,
  quiet: false,
  passed: false,
  ...more,
});

interface Scene extends DrawnCall {
  readonly played?: boolean;
}

/** A call with Nova on its box. */
export function VoiceCallScene({ played = false, ...drawn }: Scene) {
  return played ? <PlayedCall /> : <DrawnCallBox {...drawn} />;
}

const REQUEST =
  "Na stránce s výběrem času:\n- zmenši nadpis\n- zmenši tlačítko Zrušit, ale nech ho tam\n- nabídni časy po půl hodině\nFotku zatím nepřidávej.";
const DONE = "Hotovo. Nadpis i Zrušit jsou menší, časy jsou po půl hodině.";
const MATE_VOICE = { mate: 0.7, open: 0.6, spread: 0.5 };

export const voiceCallScenes = {
  played: { played: true },
  ready: {},
  connecting: { call: { slow: true } },
  listens: { call: { link: "live" } },
  "you-speak": { call: { ...LIVE, turn: "you" }, voices: { you: 0.7 } },
  "mate-speaks": {
    call: {
      ...LIVE,
      turn: "mate",
      said: said("Výběr času je seznam po hodinách. U každé hodiny je tlačítko, a když je plno,"),
    },
    voices: MATE_VOICE,
  },
  thinks: {
    call: { ...LIVE, thinking: true, said: said("Dobře, fotku nechám být.", { quiet: true }) },
  },
  written: {
    call: {
      ...LIVE,
      turn: "mate",
      said: said("Zmenším nadpis i Zrušit a časy dám po půl hodině."),
      message: { phase: "written", text: REQUEST },
    },
    voices: MATE_VOICE,
    words: REQUEST,
  },
  waits: {
    call: {
      ...LIVE,
      message: {
        phase: "waits",
        text: REQUEST,
        why: "Nova can’t be reached right now. Your words wait here.",
      },
    },
    words: REQUEST,
  },
  sent: {
    call: { ...LIVE, message: { phase: "sent", text: REQUEST } },
    sent: [REQUEST],
  },
  works: { call: { ...LIVE, work: "works" }, sent: [REQUEST] },
  done: {
    call: { ...LIVE, turn: "mate", said: said(DONE) },
    voices: MATE_VOICE,
    sent: [REQUEST],
  },
  asks: {
    call: {
      ...LIVE,
      work: "asks",
      said: said("Mám jednu otázku. Podíváš se na ni?", { quiet: true }),
    },
  },
  muted: { call: { ...LIVE, muted: true, mutedTalk: true } },
  "can-share": { call: { ...LIVE, sight: "ready" } },
  shares: {
    call: {
      ...LIVE,
      sight: "on",
      turn: "mate",
      said: said("Galerie, ta druhá fotka. Až to budeš mít všechno, řekni a pošlu to."),
    },
    voices: MATE_VOICE,
  },
  "share-starting": { call: { ...LIVE, sight: "opening" } },
  "share-asking": { call: { ...LIVE, sight: "asking" } },
  "share-unanswered": { call: { ...LIVE, sight: "unanswered" } },
  "share-unseen": { call: { ...LIVE, sight: "unseen" } },
  "share-closed": { call: { ...LIVE, sight: "closed" } },
  "share-unable": { call: { ...LIVE, sight: "unable" } },
  "share-refused": { call: { ...LIVE, sight: "refused" } },
  resting: { call: { ...LIVE, resting: true } },
  dropped: { call: { ...LIVE, link: "dropped" } },
  "no-sound": { call: { ...LIVE, soundHeld: true } },
  blocked: { call: { link: "ended", ending: "microphone-blocked" } },
  "no-credit": { call: { link: "ended", ending: "spent-credit" } },
  "key-limit": { call: { link: "ended", ending: "spent-key" } },
  "not-left": { call: { link: "ended", ending: "not-left" } },
  "quiet-end": { call: { link: "ended", ending: "quiet" } },
  folded: { folded: true },
  "folded-speaks": {
    folded: true,
    call: {
      ...LIVE,
      turn: "mate",
      said: said("Ahoj. Výběr času. Máš ho vedle, můžeme ho projít."),
    },
    voices: MATE_VOICE,
  },
} satisfies Record<string, Scene>;
