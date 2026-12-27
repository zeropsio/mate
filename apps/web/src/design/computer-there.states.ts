export default {
  title: "At the computer: the question and the sign",
  area: "Panels",
  states: [
    { id: "mac-question", label: "A Mac asks for the yes", group: "The question" },
    { id: "mac-question-apps", label: "A Mac asks, apps too", group: "The question" },
    { id: "windows-question", label: "A Windows PC asks", group: "The question" },
    { id: "linux-question", label: "A Linux machine asks", group: "The question" },
    { id: "mac-connected", label: "A Mac, after Return", group: "The question" },
    { id: "mac-sign", label: "The sign in a Mac's menu bar", group: "The sign" },
    { id: "mac-sign-stopped", label: "Stopped from the sign", group: "The sign" },
    { id: "mac-sign-two", label: "Two Mates on one Mac", group: "The sign" },
    { id: "windows-sign", label: "The sign next to Windows' clock", group: "The sign" },
    { id: "linux-sign", label: "Linux without a desktop", group: "The sign" },
  ],
} as const;
