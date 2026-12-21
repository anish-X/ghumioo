import { fork, spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isolatedTestDatabase } from "./test-database";

export type Reply = { value?: unknown; code?: string };
export type Version = "current" | "prior" | "fallback";
const buildIds = {
  current: "5j8h74_4njJZphceNddmG", prior: "6pzRS6wQu3AsUZTzoNwZd", fallback: "a3PPWLzvj1Hh982jYX6Te",
};

export async function artifact(version: Version) {
  const directory = resolve(process.env.GHUMIOO_L55_EVIDENCE!, version);
  if ((await readFile(resolve(directory, ".next/BUILD_ID"), "utf8")).trim() !== buildIds[version]) {
    throw new Error("Unexpected rehearsal build.");
  }
  return directory;
}

export async function stopRuntime(child: ChildProcess, signal: NodeJS.Signals = "SIGTERM") {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const stopped = once(child, "exit");
  const timer = setTimeout(() => child.kill("SIGKILL"), 4_000);
  child.kill(signal);
  try {
    const [code, exitSignal] = await stopped;
    console.log("L5.5 runtime stopped", { pid: child.pid, code, signal: exitSignal });
  } finally { clearTimeout(timer); }
}

function runtimeEnvironment(env: NodeJS.ProcessEnv) {
  const database = isolatedTestDatabase(env.DATABASE_URL);
  if (database.host !== "127.0.0.1:55432" || database.username !== "ghumioo_test_app" ||
      !/^\/ghumioo_l55_(cutover|worker)_test$/.test(database.pathname) || env.VERCEL) {
    throw new Error("Expected a dedicated loopback L5.5 database and runtime role.");
  }
  return { ...env, NODE_ENV: "production" as const, NEXT_TELEMETRY_DISABLED: "1",
    MIGRATION_DATABASE_URL: undefined, TEST_PROVISION_DATABASE_URL: undefined,
    TEST_DATABASE_URL: undefined, TEST_MIGRATION_DATABASE_URL: undefined,
    RESEND_API_KEY: undefined, SPARROW_SMS_TOKEN: undefined, SPARROW_SMS_API_KEY: undefined };
}

export async function cutoverRuntime(version: Version, label: string, env: NodeJS.ProcessEnv) {
  const directory = await artifact(version);
  const name = `ghumioo-l55-${label}`;
  const child = fork(resolve(directory, "tests/support/tours-cutover-runtime.mjs"), [], {
    cwd: directory, execArgv: ["--import", resolve(directory, "scripts/register-ts-alias.mjs")],
    env: { ...runtimeEnvironment(env), PGAPPNAME: name }, stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  console.log("L5.5 runtime", { version, build: buildIds[version], name, pid: child.pid });

  function begin(operation: string, args: object = {}) {
    const ticket = randomUUID();
    let onBarrier: (stage: string) => void;
    const barrier = new Promise<string>(done => { onBarrier = done; });
    const result = new Promise<Reply>((done, fail) => {
      const timer = setTimeout(() => finish({ code: "timeout" }), 18_000);
      function cleanup() {
        clearTimeout(timer);
        child.off("message", reply);
        child.off("exit", exited);
      }
      function finish(value: Reply) { cleanup(); done(value); }
      function reply(message: Reply & { ticket: string; stage?: string }) {
        if (message.ticket !== ticket) return;
        if (message.stage) onBarrier(message.stage);
        else finish({ ...(message.code ? { code: message.code } : { value: message.value }) });
      }
      function exited() { finish({ code: "stopped" }); }
      child.on("message", reply);
      child.once("exit", exited);
      child.send({ ticket, command: { operation, ...args } }, error => {
        if (error) { cleanup(); fail(error); }
      });
    });
    return { result, barrier: () => Promise.race([barrier, result.then(() => { throw new Error("Operation ended before barrier."); })]),
      resume: () => child.send({ ticket, command: { operation: "resume" } }) };
  }

  return { pid: child.pid, name, version, begin,
    call: (operation: string, args: object = {}) => begin(operation,args).result,
    stop: (signal?: NodeJS.Signals) => stopRuntime(child, signal) };
}

export async function startCutoverServer(version: Version, baseURL: string, env: NodeJS.ProcessEnv) {
  const directory = await artifact(version);
  const origin = new URL(baseURL);
  if (origin.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(origin.hostname) || !origin.port) {
    throw new Error("The rehearsal server must use a loopback origin.");
  }
  const child = spawn(process.execPath, [resolve(directory, "node_modules/next/dist/bin/next"),
    "start", "--hostname", origin.hostname, "--port", origin.port], {
    cwd: directory, env: { ...runtimeEnvironment(env), PGAPPNAME: `ghumioo-l55-http-${version}` }, stdio: "pipe",
  });
  let ready = false;
  child.stdout!.on("data", data => { if (data.toString().includes("Ready")) ready = true; });
  child.stderr!.resume();
  for (let i = 0; i < 100; i++) {
    if (ready && (await fetch(baseURL + "/api/account/session", { signal: AbortSignal.timeout(500) }).catch(() => null))?.ok) {
      console.log("L5.5 serving build", { version, build: buildIds[version], pid: child.pid });
      return { stop: () => stopRuntime(child) };
    }
    if (child.exitCode !== null) break;
    await new Promise(done => setTimeout(done, 100));
  }
  await stopRuntime(child);
  throw new Error("The pinned rehearsal server failed to start.");
}

export function closedRuntimeEnv(env: NodeJS.ProcessEnv) {
  return {
    ...env, TRAVEL_REQUEST_SUBMISSION_ENABLED: "false", GHUMIOO_HOSTED_TOURS_PILOT_ENABLED: "false",
    OPPORTUNITY_ISOLATED_TEST_ENABLED: "false", GHUMIOO_ANONYMOUS_OFFER_FIXTURES: "false",
    GHUMIOO_REAL_WORLD_MATCHING_TEST: "", GHUMIOO_GEO_FIXTURES: "", GHUMIOO_PACKAGE_FIXTURES: "false",
    GHUMIOO_AUTO_QUOTATION_FIXTURES: "false", GHUMIOO_NOTIFICATION_WORKER_LOCAL_SIMULATION: "false",
  };
}
