// @effect-diagnostics nodeBuiltinImport:off globalDate:off
/**
 * The lent space's only way out. macOS can hold a program to this computer or to nothing, not to the
 * internet, so the space reaches one local port and this passes it on: to the internet, never to the
 * person's own network, this computer, or what a VPN of theirs reaches.
 *
 * The name is looked up here, once, and the address that was checked is the one connected to.
 *
 * @module computer/host/door
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeDNS from "node:dns/promises";
import * as NodeHttp from "node:http";
import * as NodeNet from "node:net";
import * as NodeOS from "node:os";

/** Addresses that are never the internet. */
const OWN: ReadonlyArray<readonly [string, number, "ipv4" | "ipv6"]> = [
  ["0.0.0.0", 8, "ipv4"],
  ["10.0.0.0", 8, "ipv4"],
  ["100.64.0.0", 10, "ipv4"],
  ["127.0.0.0", 8, "ipv4"],
  ["169.254.0.0", 16, "ipv4"],
  ["172.16.0.0", 12, "ipv4"],
  ["192.0.0.0", 24, "ipv4"],
  ["192.168.0.0", 16, "ipv4"],
  ["198.18.0.0", 15, "ipv4"],
  ["224.0.0.0", 3, "ipv4"],
  // An IPv4 address in other clothes.
  ["2001::", 32, "ipv6"],
  ["2002::", 16, "ipv6"],
];

/** Whether `address` is on the internet by its number: `near` are the networks this computer is on. */
export const isPublic = (address: string, near: ReadonlyArray<string>): boolean => {
  const family = NodeNet.isIPv6(address) ? "ipv6" : "ipv4";
  const block = new NodeNet.BlockList();
  for (const [net, bits, kind] of OWN) block.addSubnet(net, bits, kind);
  for (const cidr of near) {
    const [net = "", bits = ""] = cidr.split("/");
    block.addSubnet(net, Number(bits), NodeNet.isIPv6(net) ? "ipv6" : "ipv4");
  }
  if (family === "ipv6") {
    const global = new NodeNet.BlockList();
    global.addSubnet("2000::", 3, "ipv6");
    if (!global.check(address, "ipv6")) return false;
  }
  return !block.check(address, family);
};

const near = (): ReadonlyArray<string> =>
  Object.values(NodeOS.networkInterfaces())
    .flat()
    .flatMap((one) => (one?.cidr ? [one.cidr] : []));

/** The interface macOS would send `address` through. */
const through = (address: string): Promise<string | undefined> =>
  new Promise((resolve) => {
    const family = NodeNet.isIPv6(address) ? "-inet6" : "-inet";
    NodeChildProcess.execFile("/sbin/route", ["-n", "get", family, address], (_, out) =>
      resolve(/interface: (\S+)/u.exec(String(out))?.[1]),
    );
  });

/** An address of `host` this may connect to, or why there is none. */
const allowed = async (
  host: string,
): Promise<{ readonly address: string } | { readonly why: string }> => {
  const name = host.replace(/^\[|\]$/gu, "").replace(/\.$/u, "");
  if (
    NodeNet.isIP(name) === 0 &&
    (!name.includes(".") || /\.(local|localhost|home|lan|internal|home\.arpa)$/iu.test(name))
  ) {
    return { why: `${name} is not on the internet` };
  }
  const found = await NodeDNS.lookup(name, { all: true }).catch(() => []);
  const first = found.find(({ address }) => isPublic(address, near()));
  if (found.length === 0) return { why: `there is no ${name}` };
  if (first === undefined) return { why: `${name} is on this computer's own network` };
  // A VPN that carries some public addresses carries them to a place that is not the internet.
  const [its, all] = await Promise.all([
    through(first.address),
    through(first.family === 6 ? "2606:4700:4700::1111" : "1.1.1.1"),
  ]);
  if (its === undefined || its !== all)
    return { why: `${name} goes through a VPN of this computer` };
  return { address: first.address };
};

export interface Door {
  readonly port: number;
  readonly close: () => void;
}

/** Opens the door on a free local port. `tell` hears of each refusal. */
export const openDoor = (tell: (line: string) => void): Promise<Door> => {
  const refuse = (socket: NodeNet.Socket, why: string) => {
    tell(why);
    socket.end(
      `HTTP/1.1 403 Not from the lent space\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n${why}\n`,
    );
  };
  const server = NodeHttp.createServer((request, response) => {
    void (async () => {
      const url = URL.parse(request.url ?? "");
      if (url === null || url.protocol !== "http:") return response.writeHead(400).end();
      const to = await allowed(url.hostname);
      if ("why" in to) {
        tell(to.why);
        return response.writeHead(403, { "content-type": "text/plain" }).end(`${to.why}\n`);
      }
      const { "proxy-connection": _, ...headers } = request.headers;
      const passed = NodeHttp.request(
        {
          host: to.address,
          port: url.port || 80,
          method: request.method,
          path: url.pathname + url.search,
          headers: { ...headers, host: url.host },
        },
        (answer) => {
          response.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(response);
        },
      );
      passed.on("error", () => response.destroy());
      return request.pipe(passed);
    })();
  });
  server.on("connect", (request, socket: NodeNet.Socket, head) => {
    socket.on("error", () => socket.destroy());
    void (async () => {
      const at = /^(.+):(\d+)$/u.exec(request.url ?? "");
      if (at === null) return refuse(socket, "no address");
      const port = Number(at[2]);
      // Nobody lends their computer to send mail.
      if (port === 25) return refuse(socket, "mail is not sent from the lent space");
      const to = await allowed(at[1]!);
      if ("why" in to) return refuse(socket, to.why);
      const out = NodeNet.connect({ host: to.address, port }, () => {
        socket.write("HTTP/1.1 200 Connection established\r\n\r\n");
        if (head.length > 0) out.write(head);
        out.pipe(socket);
        socket.pipe(out);
      });
      out.on("error", () => socket.destroy());
      socket.on("close", () => out.destroy());
      out.on("close", () => socket.destroy());
    })();
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as NodeNet.AddressInfo;
      resolve({ port, close: () => server.close() });
    });
  });
};
