/**
 * What a project's words mean (`SectionHelp`): one owner of the sentences, one block a title, the
 * same wherever that title stands, on its section and on the page it opens.
 */
import { BADGE_WORDS, LEVEL_MEANING } from "@t3tools/client-runtime/zerops/projectPeople";

import { SectionHelp } from "~/components/ui/section-help";
import { MATE_SAYS } from "~/zerops/helpWords";
import { PROJECT_DOCS } from "~/zerops/zeropsDocs";

import { MateFace } from "../primitives";
import { PlaceTile } from "./ProjectPlaceRow";

export const PLACES_TITLE = "Production and stage";
export const MATES_TITLE = "Mates";
export const ACCESS_TITLE = "Who has access";

/** On the project page's places, and on the page of one of them. */
export const PlacesHelp = () => (
  <SectionHelp
    about={PLACES_TITLE}
    more={{ label: "How they fit together", href: PROJECT_DOCS.places }}
    words={[
      {
        name: "Production",
        line: "The app your users reach, updated by each release.",
        mark: <PlaceTile kind="production" />,
      },
      {
        name: "Stage",
        line: "An optional copy at its own address, for testing together or a demo.",
        mark: <PlaceTile kind="stage" />,
      },
    ]}
  />
);

export const MatesHelp = () => (
  <SectionHelp
    about={MATES_TITLE}
    more={{ label: "The words Mate uses", href: PROJECT_DOCS.words }}
    words={[
      {
        name: "Mate",
        line: MATE_SAYS,
        mark: <MateFace size={32} state="idle" tint="sky" />,
      },
      {
        name: "Automated Mate",
        line: "Takes tasks from the Board by itself, even while you’re away.",
        mark: <MateFace size={32} state="idle" tint="violet" />,
      },
    ]}
  />
);

/** The levels in the words the access page says them in. */
export const AccessHelp = () => (
  <SectionHelp
    about={ACCESS_TITLE}
    more={{ label: "What each person can see", href: PROJECT_DOCS.access }}
    words={(["full", "basic", "read"] as const).map((level) => ({
      name: `${BADGE_WORDS[level]} access`,
      line: LEVEL_MEANING[level],
    }))}
  />
);

export const DesignsHelp = () => (
  <SectionHelp
    about="Designs"
    words={[
      {
        name: "Design",
        line: "A page drawn with your Mate before it is built. Change it by hand, or ask.",
      },
    ]}
  />
);

/** Its parts as the card lists them, and the one cost it never holds. */
export const SpendHelp = () => (
  <SectionHelp
    about="Spend"
    more={{ label: "Trace a rise in spending", href: PROJECT_DOCS.spend }}
    words={[
      { name: "Production and Stages", line: "The services your app runs on." },
      { name: "Mates", line: "The computers they work on." },
      {
        name: "Automation",
        line: "The models automated Mates run, on your organization’s key.",
      },
      {
        name: "Not counted here",
        line: "Your own plan with Claude, ChatGPT or another. They bill you themselves.",
      },
    ]}
  />
);

export const VaultHelp = () => (
  <SectionHelp
    about="Vault"
    more={{ label: "Choose where a value goes", href: PROJECT_DOCS.vault }}
    words={[
      {
        name: "Vault",
        line: "Keys and settings your app reads by name, kept out of the code and the chat.",
      },
      { name: "Shared vault", line: "Every app here can read it." },
      { name: "An app’s vault", line: "Only that app can read it." },
    ]}
  />
);

export const DomainsHelp = () => (
  <SectionHelp
    about="Domains"
    more={{ label: "Add the DNS records", href: PROJECT_DOCS.domains }}
    words={[
      { name: "Your own domain", line: "An address you own, pointed at this app." },
      {
        name: "DNS records",
        line: "What you add where you manage the domain, so it leads here. Zerops checks them.",
      },
      { name: "HTTPS", line: "Zerops looks after the certificate once the records are right." },
    ]}
  />
);

export const LinksHelp = () => (
  <SectionHelp
    about="Public links"
    words={[
      {
        name: "Public link",
        line: "Anyone who has it can open what it leads to without signing in, until it ends or is turned off.",
      },
    ]}
  />
);

/** A Mate's own page: what its card's rows are. */
export const MatePageHelp = () => (
  <SectionHelp
    about="this Mate"
    more={{ label: "Which copy of the app is which", href: PROJECT_DOCS.copies }}
    words={[
      { name: "Mate", line: MATE_SAYS },
      { name: "Its work", line: "The changes it is making, from a Draft until they merge." },
      {
        name: "Its app",
        line: "Its own running copy of the merged code. It is not what visitors see.",
      },
    ]}
  />
);

export const AgentsHelp = () => (
  <SectionHelp
    about="agents"
    more={{ label: "Connect and switch agents", href: PROJECT_DOCS.agents }}
    words={[
      {
        name: "Coding agent",
        line: "What does the work here, such as Claude or Codex. Connect several and choose.",
      },
      { name: "Model", line: "The AI the agent uses for your request." },
    ]}
  />
);

export const PersonaHelp = () => (
  <SectionHelp
    about="personas"
    words={[
      {
        name: "Persona",
        line: "How a Mate works and talks in every chat. Pick one, or write your own.",
      },
    ]}
  />
);

/** The three presses a project's and a Mate's settings are about. */
export const PressesHelp = () => (
  <SectionHelp
    about="Accept, Merge and Release"
    more={{ label: "The three decisions", href: PROJECT_DOCS.presses }}
    words={[
      { name: "Accept", line: "Takes a Draft on, to be built with everyone’s latest code." },
      { name: "Merge", line: "Adds the change to main, where your team builds on it." },
      { name: "Release", line: "Puts the merged code live in Production." },
    ]}
  />
);
