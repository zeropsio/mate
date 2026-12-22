export default {
  title: "Notification settings",
  area: "Settings",
  states: [
    { id: "off", label: "No device notifies the person" },
    { id: "turning-on", label: "The browser gets ready to notify" },
    { id: "not-turned-on", label: "The browser could not turn them on" },
    { id: "on", label: "This device notifies the person" },
    { id: "blocked", label: "An iPhone refused notifications" },
    { id: "install", label: "An iPhone before Mate is on its Home Screen" },
  ],
} as const;
