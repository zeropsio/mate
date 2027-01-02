/**
 * What the page under the settings bar is about (`SectionHelp`), one entry a page: a page added to
 * the bar does not compile without its own.
 */
import { SectionHelp, type SectionHelpProps } from "~/components/ui/section-help";
import { AUTOMATED_MATE_SAYS, PERSONA_SAYS } from "~/zerops/helpWords";
import { PROJECT_DOCS, ZEROPS_DOCS_URL } from "~/zerops/zeropsDocs";

import { CODE_HELP } from "../zerops/github/CodeHelp";
import { SETTINGS_SECTION_LABELS } from "./settingsSearch";
import type { SettingsPagePath } from "./settingsRooms";

type PageHelp = Omit<SectionHelpProps, "about">;

const AGENTS: PageHelp = {
  more: { label: "Connect and switch agents", href: PROJECT_DOCS.agents },
  words: [
    { name: "Coding agent", line: "What does a Mate’s work, such as Claude or Codex." },
    { name: "Signing in", line: "Each agent runs on your own account with its maker." },
  ],
};

const KEYS: PageHelp = {
  words: [
    { name: "Key", line: "From OpenAI or OpenRouter. It pays for calls, pictures and videos." },
    { name: "The organization’s key", line: "Pays for everybody here." },
    { name: "Your key", line: "Pays only for what you do." },
  ],
};

const HELP: Readonly<Record<SettingsPagePath, PageHelp>> = {
  "/settings/team": {
    more: { label: "Give somebody access", href: `${ZEROPS_DOCS_URL}/mate/team#people` },
    words: [
      { name: "Owner", line: "Runs everything: projects, billing and the team." },
      { name: "Admin", line: "Runs every project and looks after everyone below Admin." },
      { name: "Developer", line: "Works on the projects they are given, and can add their own." },
      { name: "Guest", line: "Sees the projects they are given." },
    ],
  },
  "/git": CODE_HELP,
  "/usage": {
    more: { label: "Understand the estimate", href: `${ZEROPS_DOCS_URL}/mate/usage#cost` },
    words: [
      { name: "Tokens", line: "The pieces of text a model reads and writes. Prices count them." },
      {
        name: "Cost",
        line: "What those tokens would cost at list price. Your own plan may already cover them.",
      },
      { name: "Limits", line: "How much of your plan is left, and when it starts again." },
    ],
  },
  "/settings/billing": {
    more: { label: "How credit works", href: `${ZEROPS_DOCS_URL}/billing/overview` },
    words: [
      { name: "Credit", line: "What your projects are paid from while they run." },
      { name: "Top up", line: "Adds credit. It opens HQ, where invoices and cards are too." },
    ],
  },
  "/settings/activity": {
    words: [
      {
        name: "Activity",
        line: "Who did what here, newest first: people, Mates, GitHub and Zerops’ own operators.",
      },
      { name: "Who sees it", line: "Only the organization’s Owners and Admins." },
    ],
  },
  "/settings/automation": {
    more: {
      label: "Set up automated Mates",
      href: `${ZEROPS_DOCS_URL}/mate/automated-mates#setup`,
    },
    words: [
      { name: "Automated Mate", line: AUTOMATED_MATE_SAYS },
      {
        name: "Connections",
        line: "GitHub, Slack and Discord, connected once for every project.",
      },
      { name: "Runs on", line: "The model, and your provider’s key every automated Mate runs on." },
      { name: "May spend", line: "How much one task and one month may cost before they stop." },
      {
        name: "Projects",
        line: "The projects that use it. Where their tasks come from is set on each one’s page.",
      },
    ],
  },
  "/settings/voice": KEYS,
  "/settings/mates": {
    more: { label: "The three decisions", href: PROJECT_DOCS.presses },
    words: [
      { name: "After Accept", line: "When an accepted change is built again as main moves on." },
      { name: "After Merge", line: "When a Mate’s own copy of the app takes the merged code." },
      { name: "Persona", line: PERSONA_SAYS },
    ],
  },
  "/settings/general": {
    words: [
      { name: "Skills", line: "Ready-made instructions a coding agent follows, called with /." },
      { name: "Labs", line: "What we are still trying out. It can change or go." },
    ],
  },
  "/settings/appearance": {
    words: [
      { name: "Contrast", line: "How strongly words and lines stand out." },
      { name: "Glass", line: "How much shows through notices and tabs." },
    ],
  },
  "/settings/notifications": {
    words: [
      { name: "This device", line: "Rings here when a Mate needs you, even with Mate closed." },
      { name: "Mates you hear from", line: "Which of them may ring you, in every organization." },
    ],
  },
  "/settings/browsers": {
    words: [
      { name: "Browser", line: "Everywhere you are signed in. Sign any of them out from here." },
    ],
  },
  "/settings/providers": AGENTS,
  "/settings/your-voice": KEYS,
  "/settings/connected-apps": {
    words: [
      {
        name: "Connected app",
        line: "ChatGPT, Claude or another app you let use Mate for you. Remove it any time.",
      },
    ],
  },
  "/settings/keybindings": {
    words: [{ name: "Shortcut", line: "Keys that press something for you. Change any of them." }],
  },
  "/settings/archived": {
    words: [{ name: "Archive", line: "Chats you put away. Open one, or bring it back." }],
  },
};

const nameOf = (page: SettingsPagePath): string =>
  page === "/git" ? "Code" : page === "/usage" ? "Usage" : SETTINGS_SECTION_LABELS[page];

/** The open page's help, after the pages' names in the bar. Another page's opens closed. */
export const SettingsHelp = ({ page }: { readonly page: SettingsPagePath }) => (
  <SectionHelp about={nameOf(page)} key={page} {...HELP[page]} />
);
