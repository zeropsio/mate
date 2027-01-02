/**
 * What a project's words mean (`SectionHelp`): one owner of the sentences, one block a title, the
 * same wherever that title stands, on its section and on the page it opens.
 */
import { BADGE_WORDS, LEVEL_MEANING } from "@t3tools/client-runtime/zerops/projectPeople";

import { SectionHelp } from "~/components/ui/section-help";
import { AUTOMATED_MATE_SAYS, MATE_SAYS, PERSONA_SAYS } from "~/zerops/helpWords";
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
    more={{ label: "Subscriptions, keys and models", href: PROJECT_DOCS.models }}
    words={[
      {
        name: "Mate",
        line: MATE_SAYS,
        mark: <MateFace size={32} state="idle" tint="sky" />,
      },
    ]}
  />
);

export const AUTOMATION_TITLE = "Automation";

export const AutomationHelp = () => (
  <SectionHelp
    about={AUTOMATION_TITLE}
    more={{ label: "Subscriptions, keys and models", href: PROJECT_DOCS.models }}
    words={[
      {
        name: "Automated Mate",
        line: AUTOMATED_MATE_SAYS,
        mark: <MateFace size={32} state="idle" tint="violet" />,
      },
      {
        name: "Tasks from",
        line: "Where their tasks come from. The Board is always one.",
      },
      {
        name: "Left",
        line: "What is left of your organization’s budget for them this month.",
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
        line: `${PERSONA_SAYS} Pick one, or write your own.`,
      },
    ]}
  />
);

const ACCEPT = {
  name: "Accept",
  line: "Takes a Draft on, to be built with everyone’s latest code.",
};
const MERGE = { name: "Merge", line: "Adds the change to main, where your team builds on it." };
const RELEASE = { name: "Release", line: "Puts the merged code live in Production." };

/** The three presses a project's and a Mate's settings are about. */
export const PressesHelp = () => (
  <SectionHelp
    about="Accept, Merge and Release"
    more={{ label: "The three decisions", href: PROJECT_DOCS.presses }}
    words={[ACCEPT, MERGE, RELEASE]}
  />
);

const LINES = {
  name: "The small lines",
  line: "How much of each it used, hour by hour, over the last day.",
};

/** What a place runs on. */
export const ServicesHelp = () => (
  <SectionHelp
    about="Services"
    more={{ label: "Trace a rise in spending", href: PROJECT_DOCS.spend }}
    words={[
      { name: "Service", line: "One part your app runs on: its code, a database or storage." },
      LINES,
      { name: "Other", line: "Small costs that belong to no single service." },
    ]}
  />
);

/** What a Mate runs on, its rows by the names they wear there. */
export const MateServicesHelp = () => (
  <SectionHelp
    about="Services"
    more={{ label: "How the Draft pool works", href: PROJECT_DOCS.pool }}
    words={[
      { name: "Its computer", line: "Where the Mate works and keeps its files." },
      {
        name: "Draft pool",
        line: "Runs several Drafts side by side, each on its own. More of them cost more.",
      },
      { name: "Its app", line: "Its own running copy of the merged code." },
      LINES,
      { name: "Other", line: "Small costs that belong to no single service." },
    ]}
  />
);

export const ReleasesHelp = () => (
  <SectionHelp
    about="Releases"
    more={{ label: "Release an update", href: PROJECT_DOCS.release }}
    words={[
      { name: "Release", line: "A numbered version of your app. It can carry several changes." },
      { name: "Live", line: "The version your users have now." },
      {
        name: "Roll back",
        line: "Puts an earlier version live again. Your data stays as it is.",
      },
    ]}
  />
);

export const DeploysHelp = () => (
  <SectionHelp
    about="Deploys"
    more={{ label: "How Stages work", href: PROJECT_DOCS.stages }}
    words={[{ name: "Deploy", line: "Each time this Stage was built again, newest first." }]}
  />
);

export const EntriesHelp = () => (
  <SectionHelp
    about="Who came in"
    words={[
      {
        name: "Who came in",
        line: "Every time somebody opened this Mate’s computer, or tried to. Only its owner sees it.",
      },
    ]}
  />
);

/** What a place's Settings holds. */
export const PlaceSettingsHelp = () => (
  <SectionHelp
    about="Settings"
    words={[
      { name: "Settings", line: "Who can open it, what a Stage follows, and how to remove it." },
    ]}
  />
);

/** What a Mate's Settings holds. */
export const MateSettingsHelp = () => (
  <SectionHelp
    about="Settings"
    words={[
      {
        name: "Settings",
        line: "Who can ask this Mate, what follows Accept and Merge, who has access, and deleting it.",
      },
    ]}
  />
);

export const WhoMergesHelp = () => (
  <SectionHelp
    about="who merges and releases"
    more={{ label: "The three decisions", href: PROJECT_DOCS.presses }}
    words={[MERGE, RELEASE]}
  />
);

export const AfterAcceptHelp = () => (
  <SectionHelp
    about="After Accept"
    more={{ label: "The three decisions", href: PROJECT_DOCS.presses }}
    words={[ACCEPT, { name: "After it", line: "When the change is built again as main moves on." }]}
  />
);

export const AfterMergeHelp = () => (
  <SectionHelp
    about="After Merge"
    more={{ label: "The three decisions", href: PROJECT_DOCS.presses }}
    words={[MERGE, { name: "After it", line: "When the merged code is built where it runs." }]}
  />
);

export const NewWorkHelp = () => (
  <SectionHelp
    about="new work while a change waits"
    words={[
      {
        name: "New work",
        line: "It can begin on top of the change that waits, or from main without it.",
      },
    ]}
  />
);

export const DroppedHelp = () => (
  <SectionHelp
    about="dropped changes"
    words={[{ name: "Dropped", line: "A change somebody ended without merging it." }]}
  />
);

export const WhoAsksHelp = () => (
  <SectionHelp
    about="who can ask"
    more={{ label: "How Mates ask each other", href: PROJECT_DOCS.asks }}
    words={[
      {
        name: "Asking",
        line: "Another Mate writes to this one and brings its answer back to its own chat.",
      },
    ]}
  />
);

export const SourceHelp = () => (
  <SectionHelp
    about="What it runs"
    more={{ label: "How Stages work", href: PROJECT_DOCS.stages }}
    words={[{ name: "Source", line: "The code this Stage builds: main, or a branch you name." }]}
  />
);

export const RequestsHelp = () => (
  <SectionHelp
    about="Asks for access"
    words={[{ name: "Ask", line: "Somebody wants to reach this project. Let them in or say no." }]}
  />
);

/** One part of the app and the addresses that lead to it. */
export const PartHelp = ({ name }: { readonly name: string }) => (
  <SectionHelp
    about={name}
    more={{ label: "Choose what a domain opens", href: PROJECT_DOCS.destination }}
    words={[{ name, line: "A part of your app that answers at the addresses below." }]}
  />
);

export const DirectHelp = () => (
  <SectionHelp
    about="Direct connections"
    words={[
      {
        name: "Direct connection",
        line: "An open port: another program reaches the service itself, not a web page.",
      },
    ]}
  />
);

export const IpHelp = () => (
  <SectionHelp
    about="IP addresses"
    more={{ label: "Add the DNS records", href: PROJECT_DOCS.domains }}
    words={[
      { name: "IP address", line: "The number a domain’s DNS records point to." },
      { name: "Your own IPv4", line: "Needed for direct connections over IPv4. It costs extra." },
    ]}
  />
);
