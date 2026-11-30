import { afterEach, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { TestIdentityController } from "./test-identity.controller";
import type { PrismaService } from "../common/prisma.service";
afterEach(() => vi.unstubAllEnvs());

function enable() {
  vi.stubEnv("MAYDAY_TEST_ENV", "1");
  vi.stubEnv("MAYDAY_TEST_DB", "1");
  vi.stubEnv("MAYDAY_TEST_DB_NAME", "mayday_test_fixture");
  vi.stubEnv("MAYDAY_TEST_RUN_ID", "fixture-run");
  vi.stubEnv("MAYDAY_TEST_BACKEND_KEY", "fixture-key");
}
it("hides test identity by default and for an incorrect key without querying the database", async () => {
  const query = vi.fn();
  const controller = new TestIdentityController({
    $queryRaw: query,
  } as unknown as PrismaService);
  vi.stubEnv("MAYDAY_TEST_ENV", "");
  await expect(controller.identity("fixture-key")).rejects.toMatchObject({
    status: 404,
  });
  enable();
  await expect(controller.identity("wrong-key")).rejects.toMatchObject({
    status: 404,
  });
  expect(query).not.toHaveBeenCalled();
});
it("only attests an actual database with the matching name and run ownership marker", async () => {
  enable();
  const query = vi
    .fn()
    .mockResolvedValue([
      {
        databaseName: "mayday",
        marker: JSON.stringify({
          owner: "mayday-upstream-contract",
          runId: "fixture-run",
        }),
      },
    ]);
  const controller = new TestIdentityController({
    $queryRaw: query,
  } as unknown as PrismaService);
  await expect(controller.identity("fixture-key")).rejects.toMatchObject({
    status: 404,
  });
  query.mockResolvedValue([
    {
      databaseName: "mayday_test_fixture",
      marker: JSON.stringify({
        owner: "mayday-upstream-contract",
        runId: "other-run",
      }),
    },
  ]);
  await expect(controller.identity("fixture-key")).rejects.toMatchObject({
    status: 404,
  });
  query.mockResolvedValue([
    {
      databaseName: "mayday_test_fixture",
      marker: JSON.stringify({
        owner: "mayday-upstream-contract",
        runId: "fixture-run",
      }),
    },
  ]);
  expect(await controller.identity("fixture-key")).toEqual({
    isTestDatabase: true,
    databaseName: "mayday_test_fixture",
    runId: "fixture-run",
  });
});
it("refuses a production database and the known production host before opening a database connection", async () => {
  const require = createRequire(resolve(process.cwd(), "package.json"));
  const adapter = require(
    resolve(process.cwd(), "../../tests/api-contract/adapter.cjs"),
  );
  enable();
  vi.stubEnv(
    "TEST_DATABASE_URL",
    "postgresql://fixture:fixture@127.0.0.1:1/mayday",
  );
  await expect(
    adapter.assertTestDatabase({ expectedDatabaseName: "mayday_test_fixture" }),
  ).rejects.toThrow("non-test or mismatched");
  vi.stubEnv(
    "TEST_DATABASE_URL",
    "postgresql://fixture:fixture@127.0.0.1:1/mayday_test_fixture",
  );
  vi.stubEnv(
    "MAYDAY_TEST_BASE_URL",
    "https://may-day-analysis-4fzt.vercel.app",
  );
  vi.stubEnv("MAYDAY_TEST_CONFIRM_HOST", "may-day-analysis-4fzt.vercel.app");
  await expect(
    adapter.assertTestDatabase({ expectedDatabaseName: "mayday_test_fixture" }),
  ).rejects.toThrow("production hosts");
});
