// Verify real adapter behavior against the disposable backend, independently of upstream expectations.
const assert = require("node:assert/strict");
const { randomInt } = require("node:crypto");
const adapter = require("../tests/api-contract/adapter.cjs");
const args = { expectedDatabaseName: process.env.MAYDAY_TEST_DB_NAME };
const phone = `09${randomInt(10000000, 100000000)}`;
const password = "AdapterFixture2026!";
async function request(path, method = "GET", body, token) {
  const response = await fetch(
    `${process.env.MAYDAY_TEST_BASE_URL}/api/v1${path}`,
    {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    },
  );
  return { status: response.status, body: await response.json() };
}
(async () => {
  try {
    await adapter.assertTestDatabase(args);
    const roles = await adapter.getRoleIds(args);
    assert.equal(roles.admin, 1);
    assert.equal(roles.patient, 8);
    await adapter.prepareStaffFixture(args);
    const registration = await request("/auth/signup", "POST", {
      full_name: "Adapter owned fixture",
      phone,
      password,
    });
    assert.equal(registration.status, 201);
    assert.equal(registration.body.code, 1001);
    const promoted = await adapter.promoteUser({
      ...args,
      phone,
      roleId: roles.doctor,
    });
    assert.equal(promoted.roleId, roles.doctor);
    const auth = await request("/auth/login", "POST", { phone, password });
    assert.equal(auth.status, 200);
    assert.equal(auth.body.data.user.role, "bac_si");
    assert.equal(
      (await request("/data/schema", "GET", undefined, auth.body.data.token))
        .status,
      200,
    );
    const expired = await adapter.getExpiredToken({ ...args, phone });
    assert.equal(
      (await request("/profile", "GET", undefined, expired)).status,
      401,
    );
    await adapter.setUserActive({ ...args, phone, isActive: false });
    assert.equal(
      (await request("/auth/login", "POST", { phone, password })).status,
      401,
    );
    await adapter.setUserActive({ ...args, phone, isActive: true });
    await adapter.prepareUserWithLinkedData({ ...args, phone });
    await assert.rejects(
      adapter.deleteTestRole({ ...args, name: "admin" }),
      /baseline/,
    );
    await adapter.deleteUser({ ...args, phone });
    await adapter.deleteUser({ ...args, phone });
    await adapter.cleanupTestFixtures(args);
    assert.equal(
      (await request("/auth/login", "POST", { phone, password })).status,
      401,
    );
    console.log(
      "PASS real adapter: database identity, roles, promotion, authentication, expiry, deactivation, baseline protection, linked-data cleanup and idempotency.",
    );
  } finally {
    await adapter.close();
  }
})().catch((error) => {
  console.error(
    `Adapter verification failed: ${error.name}: ${error.message.split("\n")[0]}`,
  );
  process.exitCode = 1;
});
