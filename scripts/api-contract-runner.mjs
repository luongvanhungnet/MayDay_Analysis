import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve, join } from "node:path";
import { parse } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { verifyUpstream } from "./verify-api-contract-source.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const upstream = join(root, "tests/api-contract/upstream");
verifyUpstream();
const adapter = join(root, "tests/api-contract/adapter.cjs");
const args = process.argv.slice(2),
  list = args.includes("--listTests");
const external = args.includes("--external");
const adapterCheck = args.includes("--adapter-check");
const jestArgs = args.filter(
  (arg) => !["--external", "--adapter-check"].includes(arg),
);
const runId = randomBytes(12).toString("hex");
const folder = join(root, ".data/api-contract", runId);
mkdirSync(folder, { recursive: true });
const npmCli = process.env.npm_execpath;
if (!npmCli || !existsSync(npmCli))
  throw new Error("Run through npm run test:api, not node directly.");
if (!existsSync(join(upstream, "node_modules/jest/bin/jest.js")))
  throw new Error("Install the pinned suite first: npm run test:api:install");
let child,
  db,
  created = false,
  pgEnv,
  testName,
  phase = "configuration",
  logs = "";
let result = 1;
function pg(command, options) {
  return execFileSync(command, options, {
    env: pgEnv,
    windowsHide: true,
    stdio: "pipe",
  });
}
function stop() {
  if (!child || child.exitCode !== null) return;
  child.kill();
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    stop();
  });
function summarize(path) {
  if (!existsSync(path)) return;
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const redact = (value) =>
    String(value)
      .replace(/\u001b\[[0-9;]*m/g, "")
      .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[redacted database URL]")
      .replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
  const report = {
    timestamp: new Date().toISOString(),
    upstream: "thanhngan283/mayday-test",
    revision: "e5e3fc3493731f20b34bec278492a656fa9c8a5d",
    database: "disposable schema-only database; no source rows copied",
    total: raw.numTotalTests,
    passed: raw.numPassedTests,
    failed: raw.numFailedTests,
    pending: raw.numPendingTests,
    suites: raw.testResults.map((suite) => ({
      file: suite.name.split(/[\\/]/).slice(-2).join("/"),
      message: redact(suite.message).slice(0, 2500),
      cases: suite.assertionResults.map((test) => ({
        id: test.title.match(/W\d+-[A-Z]+-\d+/)?.[0] ?? test.title,
        status: test.status,
        reason: test.failureMessages?.length
          ? redact(test.failureMessages[0]).slice(0, 900)
          : undefined,
      })),
    })),
  };
  if (external)
    report.database =
      "explicit isolated external test target; identity verified by adapter";
  writeFileSync(join(folder, "summary.json"), JSON.stringify(report, null, 2));
  console.log(
    `API contract: ${report.total} cases; ${report.passed} passed, ${report.failed} failed, ${report.pending} pending.`,
  );
  console.log(`Report: ${join(folder, "summary.json")}`);
}
try {
  let env = { ...process.env };
  if (list) {
    // Discovery does not import suite modules or connect to a backend/database.
    result =
      spawnSync(process.execPath, [npmCli, "test", "--", "--listTests"], {
        cwd: upstream,
        env,
        windowsHide: true,
        stdio: "inherit",
      }).status ?? 1;
  } else {
    if (!external) {
      const local = existsSync(join(root, ".env"))
        ? parse(readFileSync(join(root, ".env")))
        : {};
      const source = new URL(
        process.env.TEST_SCHEMA_SOURCE_URL || local.DATABASE_URL || "",
      );
      if (!["localhost", "127.0.0.1", "[::1]"].includes(source.hostname))
        throw new Error(
          "Automatic provisioning only uses a loopback schema source. Use a dedicated external test target explicitly.",
        );
      testName = `mayday_test_contract_${Date.now()}_${runId.slice(0, 8)}`;
      pgEnv = {
        ...process.env,
        PGHOST: source.hostname,
        PGPORT: source.port || "5432",
        PGUSER: decodeURIComponent(source.username),
        PGPASSWORD: decodeURIComponent(source.password),
        PGDATABASE: decodeURIComponent(source.pathname.slice(1)),
        PGCONNECT_TIMEOUT: "10",
      };
      phase = "copying source schema only";
      pg("pg_dump", [
        "--schema-only",
        "--schema=public",
        "--no-owner",
        "--no-privileges",
        "--file",
        join(folder, "schema.sql"),
      ]);
      phase = "creating disposable database";
      pg("createdb", [testName]);
      created = true;
      pg("psql", [
        "--dbname",
        testName,
        "--set",
        "ON_ERROR_STOP=1",
        "--command",
        "DROP SCHEMA public",
      ]);
      pg("psql", [
        "--dbname",
        testName,
        "--set",
        "ON_ERROR_STOP=1",
        "--file",
        join(folder, "schema.sql"),
      ]);
      pg("psql", [
        "--dbname",
        testName,
        "--set",
        "ON_ERROR_STOP=1",
        "--command",
        `COMMENT ON DATABASE "${testName}" IS '${JSON.stringify({ owner: "mayday-upstream-contract", runId })}'`,
      ]);
      const url = new URL(source);
      url.pathname = "/" + testName;
      db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
      // Real roles, only in the newly created test database. No source accounts or data are copied.
      phase = "seeding isolated roles";
      for (const [id, name] of [
        [1, "admin"],
        [2, "bac_si"],
        [3, "dieu_duong"],
        [4, "ky_thuat_vien"],
        [8, "benh_nhan"],
      ])
        await db.$executeRawUnsafe(
          "INSERT INTO public.vaitro (ma_vai_tro,ten_vai_tro,ten_hien_thi) OVERRIDING SYSTEM VALUE VALUES ($1::bigint,$2::varchar,$2::varchar)",
          BigInt(id),
          name,
        );
      await db.$queryRawUnsafe(
        "SELECT setval(pg_get_serial_sequence('public.vaitro','ma_vai_tro'), 8, true)",
      );
      await db.$disconnect();
      db = undefined;
      const port = await new Promise((done, reject) => {
        const server = createServer();
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
          const { port } = server.address();
          server.close(() => done(port));
        });
      });
      env = {
        ...process.env,
        NODE_ENV: "test",
        VERCEL: "",
        PORT: String(port),
        DATABASE_URL: url.toString(),
        CONNECTION_STRING: url.toString(),
        POSTGRES_URL: url.toString(),
        TEST_DATABASE_URL: url.toString(),
        SESSION_STORE: "file",
        SESSION_FILE: join(folder, "sessions.json"),
        UPLOAD_DIR: join(folder, "uploads"),
        ENABLE_SWAGGER: "true",
        MAYDAY_TEST_ENV: "1",
        MAYDAY_TEST_DB: "1",
        MAYDAY_TEST_DB_NAME: testName,
        MAYDAY_TEST_RUN_ID: runId,
        MAYDAY_TEST_RUN_DIR: folder,
        MAYDAY_TEST_BACKEND_KEY: randomBytes(32).toString("hex"),
        MAYDAY_TEST_BASE_URL: `http://127.0.0.1:${port}`,
        MAYDAY_TEST_CONFIRM_HOST: "127.0.0.1",
        MAYDAY_TEST_TARGET_NAME: "isolated-native-schema",
        MAYDAY_TEST_ADAPTER: adapter,
      };
      phase = "starting real backend";
      child = spawn(process.execPath, ["apps/api/dist/main.js"], {
        cwd: root,
        env,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
      child.stdout.on("data", (data) => {
        logs = (logs + data).slice(-8000);
      });
      child.stderr.on("data", (data) => {
        logs = (logs + data).slice(-8000);
      });
      let ready = false;
      for (let i = 0; i < 100; i++) {
        if (child.exitCode !== null) break;
        try {
          if (
            (
              await fetch(`${env.MAYDAY_TEST_BASE_URL}/api/v1/health`, {
                signal: AbortSignal.timeout(1000),
              })
            ).ok
          ) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((done) => setTimeout(done, 100));
      }
      if (!ready) throw new Error("Isolated backend did not become ready.");
    } else {
      env.MAYDAY_TEST_ADAPTER = adapter;
      if (!env.MAYDAY_TEST_BASE_URL || !env.TEST_DATABASE_URL)
        throw new Error(
          "External mode requires all MAYDAY_TEST_* variables and TEST_DATABASE_URL.",
        );
    }
    phase = "backend/database identity preflight";
    const check = spawnSync(
      process.execPath,
      [
        "-e",
        `require(${JSON.stringify(adapter)}).assertTestDatabase({expectedDatabaseName:process.env.MAYDAY_TEST_DB_NAME}).then(()=>process.exit(0)).catch(error=>{console.error(error.message);process.exit(1)})`,
      ],
      { cwd: root, env, windowsHide: true, stdio: "inherit" },
    );
    if (check.status !== 0)
      throw new Error(
        "Backend/database identity preflight failed; Jest was not started.",
      );
    if (adapterCheck) {
      phase = "checking real adapter behavior";
      result =
        spawnSync(
          process.execPath,
          [join(root, "scripts/api-contract-adapter-check.cjs")],
          { cwd: root, env, windowsHide: true, stdio: "inherit" },
        ).status ?? 1;
    } else {
      phase = "running upstream npm test";
      const rawPath = join(folder, "jest-results.json");
      const execution = spawnSync(
        process.execPath,
        [
          npmCli,
          "test",
          "--",
          ...jestArgs,
          "--forceExit",
          "--json",
          `--outputFile=${rawPath}`,
        ],
        {
          cwd: upstream,
          env,
          windowsHide: true,
          stdio: ["ignore", "pipe", "pipe"],
          maxBuffer: 64 * 1024 * 1024,
        },
      );
      // Raw Jest failures can be large; retain them only in the ignored per-run directory.
      writeFileSync(
        join(folder, "jest-output.log"),
        (execution.stdout ?? Buffer.alloc(0)).toString() +
          (execution.stderr ?? Buffer.alloc(0)).toString(),
      );
      result = execution.status ?? 1;
      summarize(rawPath);
      if (!existsSync(rawPath))
        console.error(
          "Jest did not produce JSON results. Inspect the local per-run log.",
        );
    }
  }
} catch (error) {
  console.error(
    `API contract runner failed during ${phase}: ${error.code ?? error.name}.`,
  );
  console.error(
    "No production database URL, password or backend token is printed. Check test configuration and PostgreSQL CLI access.",
  );
  result = 1;
} finally {
  if (db) await db.$disconnect();
  stop();
  if (child && child.exitCode === null)
    await new Promise((done) => {
      child.once("exit", done);
      setTimeout(done, 2000).unref();
    });
  if (created) {
    if (!/^mayday_test_contract_\d+_[a-f0-9]{8}$/.test(testName))
      throw new Error("Refusing unexpected database cleanup target.");
    try {
      pg("dropdb", ["--force", "--if-exists", testName]);
      console.log("Disposable API contract database removed.");
    } catch {
      console.error(
        `Could not remove disposable database ${testName}; remove it manually after inspection.`,
      );
      result = 1;
    }
  }
}
process.exitCode = result;
