import { once } from "node:events";
import { createConnection, createServer, type Socket } from "node:net";
import { isolatedTestDatabase } from "./test-database";

// Plain PostgreSQL wire protocol on disposable loopback connections only.
export async function postgresInterruption(value: string | undefined, options?: { hostedQuotationRehearsal: true }) {
  const supplied = options?.hostedQuotationRehearsal && value && URL.canParse(value) ? new URL(value) : null;
  const rehearsal = supplied && /^\/ghumioo_l512_rehearsal(?:_[a-z]+)?$/.test(supplied.pathname) ? supplied : null;
  const verified = rehearsal && new URL(rehearsal);
  if (verified) verified.pathname += "_test";
  const isolated = isolatedTestDatabase(verified?.href ?? value);
  const target = rehearsal ?? isolated;
  const sockets = new Set<Socket>();
  let fault: { sql: string; at: "query" | "commit" } | undefined;
  let available = true;
  let interruptions = 0;

  const server = createServer((app) => {
    if (!available) {
      app.destroy();
      return;
    }
    const postgres = createConnection({ host: target.hostname, port: Number(target.port || 5432) });
    app.setNoDelay(true);
    postgres.setNoDelay(true);
    sockets.add(app);
    sockets.add(postgres);
    const disconnect = () => { app.destroy(); postgres.destroy(); };
    for (const socket of [app, postgres]) {
      socket.on("error", disconnect);
      socket.once("close", () => { sockets.delete(socket); disconnect(); });
    }

    let startup = true;
    let outbound = Buffer.alloc(0);
    let inbound = Buffer.alloc(0);
    let armedForCommit = false;
    const interrupt = () => {
      interruptions++;
      fault = undefined;
      disconnect();
    };
    app.on("data", (chunk) => {
      outbound = Buffer.concat([outbound, chunk]);
      if (startup) {
        if (outbound.length < 4) return;
        const length = outbound.readUInt32BE(0);
        if (outbound.length < length) return;
        postgres.write(outbound.subarray(0, length));
        outbound = outbound.subarray(length);
        startup = false;
      }
      while (outbound.length >= 5) {
        const length = outbound.readUInt32BE(1) + 1;
        if (outbound.length < length) return;
        const type = String.fromCharCode(outbound[0]!);
        if (type === "Q" || type === "P") {
          const offset = type === "P" ? outbound.indexOf(0, 5) + 1 : 5;
          const sql = outbound.toString("utf8", offset, outbound.indexOf(0, offset));
          if (/^(BEGIN|ROLLBACK)\b/.test(sql)) armedForCommit = false;
          if (fault && sql.includes(fault.sql)) {
            if (fault.at === "query") return interrupt();
            armedForCommit = true;
          }
        }
        postgres.write(outbound.subarray(0, length));
        outbound = outbound.subarray(length);
      }
    });
    postgres.on("data", (chunk) => {
      inbound = Buffer.concat([inbound, chunk]);
      while (inbound.length >= 5) {
        const length = inbound.readUInt32BE(1) + 1;
        if (inbound.length < length) return;
        if (armedForCommit && fault?.at === "commit" && inbound[0] === 67 && inbound.toString("utf8", 5, length) === "COMMIT\0") {
          // PostgreSQL has sent CommandComplete. Withhold it and ReadyForQuery.
          return interrupt();
        }
        app.write(inbound.subarray(0, length));
        inbound = inbound.subarray(length);
      }
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test PostgreSQL listener has no TCP address.");
  const url = new URL(target);
  url.host = `127.0.0.1:${address.port}`;
  url.searchParams.set("sslmode", "disable");
  return {
    url: url.href,
    arm(sql: string, at: NonNullable<typeof fault>["at"]) { fault = { sql, at }; },
    get interruptions() { return interruptions; },
    setAvailable(value: boolean) {
      available = value;
      if (!value) for (const socket of sockets) socket.destroy();
    },
    close() {
      for (const socket of sockets) socket.destroy();
      return new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    },
  };
}
