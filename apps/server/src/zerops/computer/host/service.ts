// @effect-diagnostics nodeBuiltinImport:off globalDate:off
/**
 * Keeps the program running for the person who set it up, with no administrator: at every sign-in,
 * and again when it ends. macOS: a LaunchAgent. Linux: a systemd user service, or, on a machine
 * without one, a process that lasts until the next restart. Windows: the Run key of the person's own
 * registry. Where nothing restarts a program that ended, a second copy of it does (`supervise`).
 *
 * @module computer/host/service
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { ZeropsComputerSystem } from "@t3tools/contracts";

export interface Service {
  readonly system: ZeropsComputerSystem;
  readonly project: string;
  readonly node: string;
  readonly program: string;
  readonly root: string;
}

/** How the program ends when it is not to be started again. */
export const LEFT_FOR_GOOD = 78;

/** Says which process runs here, and since when: after a restart its number is someone else's. */
export const writePid = (root: string, name: "run" | "supervise") =>
  NodeFS.writeFileSync(NodePath.join(root, `${name}.pid`), `${process.pid} ${Date.now()}`);

const runningPid = (file: string): number | undefined => {
  if (!NodeFS.existsSync(file)) return undefined;
  const [pid = 0, since = 0] = NodeFS.readFileSync(file, "utf8").split(" ").map(Number);
  return pid > 0 && pid !== process.pid && since > Date.now() - NodeOS.uptime() * 1000
    ? pid
    : undefined;
};

const run = (file: string, args: ReadonlyArray<string>): boolean =>
  NodeChildProcess.spawnSync(file, [...args], {
    stdio: "ignore",
    windowsHide: true,
    timeout: 30_000,
  }).status === 0;

const label = (service: Service) => `io.zerops.mate.computer.${service.project}`;
const agentFile = (service: Service) =>
  NodePath.join(NodeOS.homedir(), "Library", "LaunchAgents", `${label(service)}.plist`);
const unitName = (service: Service) => `zerops-mate-${service.project.toLowerCase()}.service`;
const unitFile = (service: Service) =>
  NodePath.join(NodeOS.homedir(), ".config", "systemd", "user", unitName(service));
const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";

const xml = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const plist = (service: Service): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${xml(label(service))}</string>
<key>ProgramArguments</key><array>${[service.node, service.program, "run", service.root].map((arg) => `<string>${xml(arg)}</string>`).join("")}</array>
<key>ProcessType</key><string>Interactive</string>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardErrorPath</key><string>${xml(NodePath.join(service.root, "error.log"))}</string>
</dict></plist>
`;

const unit = (service: Service): string => `[Unit]
Description=Zerops Mate on this computer
[Service]
ExecStart="${service.node}" "${service.program}" run "${service.root}"
Restart=always
RestartSec=3
RestartPreventExitStatus=${LEFT_FOR_GOOD}
[Install]
WantedBy=default.target
`;

/** Starts a copy that keeps the program running, on its own. */
const supervise = (service: Service) =>
  NodeChildProcess.spawn(service.node, [service.program, "supervise", service.root], {
    // Not in its own folder: Windows would not let that go when the person stops.
    cwd: NodePath.dirname(service.root),
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();

/** Starts it now and at every sign-in; false when it lasts only until the computer restarts. */
export const install = (service: Service): boolean => {
  uninstall(service);
  if (service.system === "mac") {
    NodeFS.mkdirSync(NodePath.dirname(agentFile(service)), { recursive: true });
    NodeFS.writeFileSync(agentFile(service), plist(service));
    const uid = process.getuid?.() ?? 0;
    // A Mac nobody is signed in to (a mini reached over ssh) has no gui domain.
    for (const domain of [`gui/${uid}`, `user/${uid}`]) {
      if (run("launchctl", ["bootstrap", domain, agentFile(service)])) return true;
    }
    supervise(service);
    return false;
  }
  if (service.system === "windows") {
    const command = `conhost.exe --headless "${service.node}" "${service.program}" supervise "${service.root}"`;
    const kept = run("reg", [
      "add",
      RUN_KEY,
      "/v",
      label(service),
      "/t",
      "REG_SZ",
      "/d",
      command,
      "/f",
    ]);
    supervise(service);
    return kept;
  }
  NodeFS.mkdirSync(NodePath.dirname(unitFile(service)), { recursive: true });
  NodeFS.writeFileSync(unitFile(service), unit(service));
  if (
    run("systemctl", ["--user", "daemon-reload"]) &&
    run("systemctl", ["--user", "enable", "--now", unitName(service)])
  ) {
    // Runs while nobody is signed in too; a system that refuses it still runs it at sign-in.
    run("loginctl", ["enable-linger"]);
    return true;
  }
  NodeFS.rmSync(unitFile(service), { force: true });
  supervise(service);
  return false;
};

/** Takes it out of the system's own lists and stops it, whichever way it runs. */
export const uninstall = (service: Service, options: { readonly self?: boolean } = {}): void => {
  const stopRunning = () => {
    // Its own keeper is left to end by itself, told by how this ends (`LEFT_FOR_GOOD`): on Windows
    // a program goes down with the one that started it, and this one still has its files to remove.
    for (const name of options.self === true ? [] : ["supervise.pid", "run.pid"]) {
      const file = NodePath.join(service.root, name);
      const pid = runningPid(file);
      NodeFS.rmSync(file, { force: true });
      if (pid !== undefined) {
        try {
          process.kill(pid);
        } catch {
          // It ended already.
        }
      }
    }
  };
  if (service.system === "windows") run("reg", ["delete", RUN_KEY, "/v", label(service), "/f"]);
  if (service.system === "linux" && NodeFS.existsSync(unitFile(service))) {
    run("systemctl", ["--user", "disable", unitName(service)]);
    NodeFS.rmSync(unitFile(service), { force: true });
    if (options.self !== true) run("systemctl", ["--user", "stop", unitName(service)]);
  }
  stopRunning();
  if (service.system === "mac" && NodeFS.existsSync(agentFile(service))) {
    NodeFS.rmSync(agentFile(service), { force: true });
    // The last thing: it ends the program that asks for it.
    const uid = process.getuid?.() ?? 0;
    for (const domain of [`gui/${uid}`, `user/${uid}`]) {
      run("launchctl", ["bootout", `${domain}/${label(service)}`]);
    }
  }
};
