const { PrismaClient } = require("@prisma/client");
const { randomBytes, randomUUID, createHash } = require("node:crypto");
const {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
} = require("node:fs");
const { join, resolve, dirname, relative, isAbsolute } = require("node:path");
const schema = require("../../apps/api/src/native/schema.json");

const markerOwner = "mayday-upstream-contract";
const roleNames = {
  admin: "admin",
  doctor: "bac_si",
  nurse: "dieu_duong",
  patient: "benh_nhan",
  technician: "ky_thuat_vien",
};
const quote = (name) => `"${name.replaceAll('"', '""')}"`;
const digest = (value) => createHash("sha256").update(value).digest("hex");
let db, verified, baseline, staffFixture;
const owned = new Map();

function settings(expectedDatabaseName) {
  const env = process.env;
  if (
    env.MAYDAY_TEST_ENV !== "1" ||
    env.MAYDAY_TEST_DB !== "1" ||
    !env.MAYDAY_TEST_RUN_ID ||
    !env.MAYDAY_TEST_BACKEND_KEY
  )
    throw new Error(
      "Test flags, run ID and backend identity key are required.",
    );
  const url = new URL(env.TEST_DATABASE_URL || "");
  const databaseName = decodeURIComponent(url.pathname.slice(1));
  if (
    !/^mayday_test_[a-z0-9_]+$/.test(databaseName) ||
    databaseName !== expectedDatabaseName ||
    databaseName !== env.MAYDAY_TEST_DB_NAME
  )
    throw new Error(
      "Adapter refuses a non-test or mismatched database. DATABASE_URL/CONNECTION_STRING are never used as adapter fallbacks.",
    );
  const target = new URL(env.MAYDAY_TEST_BASE_URL || "");
  if (
    target.origin !== env.MAYDAY_TEST_BASE_URL ||
    target.username ||
    target.password ||
    env.MAYDAY_TEST_CONFIRM_HOST !== target.hostname
  )
    throw new Error(
      "Target must be an origin with an exact confirmed hostname.",
    );
  if (
    [
      "may-day-analysis.vercel.app",
      "may-day-analysis-4fzt.vercel.app",
    ].includes(target.hostname)
  )
    throw new Error(
      "The existing MayDay production hosts cannot be test targets.",
    );
  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) &&
    target.protocol !== "https:"
  )
    throw new Error("Remote test targets must use HTTPS.");
  return {
    url: url.toString(),
    databaseName,
    target: target.origin,
    runId: env.MAYDAY_TEST_RUN_ID,
  };
}

async function assertTestDatabase({ expectedDatabaseName }) {
  const config = settings(expectedDatabaseName);
  if (!db) db = new PrismaClient({ datasources: { db: { url: config.url } } });
  const [row] = await db.$queryRawUnsafe(
    `SELECT current_database() AS name, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()`,
  );
  let marker;
  try {
    marker = JSON.parse(row?.marker || "{}");
  } catch {
    throw new Error("Database has no valid test-run ownership marker.");
  }
  if (
    row?.name !== config.databaseName ||
    marker.owner !== markerOwner ||
    marker.runId !== config.runId
  )
    throw new Error(
      "Actual database identity/run ownership does not match this test run.",
    );
  // Also verify the backend's actual connection, not only the adapter's connection.
  const response = await fetch(`${config.target}/api/v1/testing/identity`, {
    headers: { "x-mayday-test-key": process.env.MAYDAY_TEST_BACKEND_KEY },
    signal: AbortSignal.timeout(10000),
  });
  const envelope = await response.json();
  const identity = envelope.data;
  if (
    !response.ok ||
    identity?.isTestDatabase !== true ||
    identity.databaseName !== config.databaseName ||
    identity.runId !== config.runId
  )
    throw new Error(
      "Backend did not prove that it uses the same isolated test database/run. No suite requests are authorized.",
    );
  verified = config;
  if (!baseline) {
    baseline = new Map();
    for (const table of schema) {
      const keys = table.columns.filter((c) => c.pk);
      if (!keys.length) continue;
      const rows = await db.$queryRawUnsafe(
        `SELECT ${keys.map((c) => quote(c.name)).join(",")} FROM public.${quote(table.name)}`,
      );
      baseline.set(table.name, new Set(rows.map((row) => rowKey(table, row))));
    }
  }
  return { isTestDatabase: true, databaseName: row.name };
}
async function guard(args) {
  const config = settings(args.expectedDatabaseName);
  if (
    !verified ||
    verified.runId !== config.runId ||
    verified.databaseName !== config.databaseName
  )
    await assertTestDatabase(args);
  const [row] = await db.$queryRawUnsafe(
    `SELECT current_database() AS name, shobj_description(oid,'pg_database') AS marker FROM pg_database WHERE datname=current_database()`,
  );
  const marker = JSON.parse(row?.marker || "{}");
  if (
    row?.name !== config.databaseName ||
    marker.owner !== markerOwner ||
    marker.runId !== config.runId
  )
    throw new Error("Database ownership changed during this run.");
}
function rowKey(table, row) {
  return JSON.stringify(
    table.columns.filter((c) => c.pk).map((c) => String(row[c.name])),
  );
}
function tableInfo(name) {
  const t = schema.find((t) => t.name === name);
  if (!t) throw new Error("Unknown fixture table.");
  return t;
}
function projection(table) {
  const names = new Set(table.columns.filter((c) => c.pk).map((c) => c.name));
  for (const child of schema)
    for (const rel of child.relations.filter((rel) => rel.table === table.name))
      for (const name of rel.references) names.add(name);
  return [...names].map(quote).join(",");
}
function ownedRow(table, row) {
  if (baseline.get(table.name)?.has(rowKey(table, row)))
    throw new Error(`Refusing to change baseline row in ${table.name}.`);
}
async function user(phone) {
  if (!/^\d{10}$/.test(phone))
    throw new Error("A suite-supplied ten-digit phone is required.");
  const row = await db.taikhoan.findFirst({
    where: { nguoi: { so_dien_thoai: phone } },
  });
  if (row) ownedRow(tableInfo("taikhoan"), row);
  return row;
}
// Collect descendants first, verify every row is outside the baseline, then delete exact PKs.
async function deleteRows(roots) {
  await db.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL DEFERRED");
      const visited = new Set(),
        ordered = [];
      async function visit(table, row) {
        const key = table.name + ":" + rowKey(table, row);
        if (visited.has(key)) return;
        if (visited.size >= 5000)
          throw new Error("Fixture cleanup size limit exceeded.");
        ownedRow(table, row);
        visited.add(key);
        for (const child of schema)
          for (const rel of child.relations.filter(
            (rel) => rel.table === table.name,
          )) {
            const values = rel.references.map((ref) => row[ref]);
            if (values.some((value) => value === null || value === undefined))
              continue;
            const where = rel.columns
              .map(
                (col, i) =>
                  `${quote(col)}=$${i + 1}::${child.columns.find((c) => c.name === col).type}`,
              )
              .join(" AND ");
            for (const descendant of await tx.$queryRawUnsafe(
              `SELECT ${projection(child)} FROM public.${quote(child.name)} WHERE ${where}`,
              ...values,
            ))
              await visit(child, descendant);
          }
        ordered.push({ table, row });
      }
      for (const root of roots) {
        const table = tableInfo(root.table),
          keys = table.columns.filter((c) => c.pk);
        const values = keys.map((c) => root.key[c.name]);
        const where = keys
          .map((c, i) => `${quote(c.name)}=$${i + 1}::${c.type}`)
          .join(" AND ");
        for (const row of await tx.$queryRawUnsafe(
          `SELECT ${projection(table)} FROM public.${quote(table.name)} WHERE ${where}`,
          ...values,
        ))
          await visit(table, row);
      }
      for (const { table, row } of ordered) {
        const keys = table.columns.filter((c) => c.pk);
        await tx.$executeRawUnsafe(
          `DELETE FROM public.${quote(table.name)} WHERE ${keys.map((c, i) => `${quote(c.name)}=$${i + 1}::${c.type}`).join(" AND ")}`,
          ...keys.map((c) => row[c.name]),
        );
      }
    },
    { timeout: 30000 },
  );
}
async function getRoleIds(args) {
  await guard(args);
  const rows = await db.vaitro.findMany();
  return Object.fromEntries(
    Object.entries(roleNames).map(([key, name]) => {
      const row = rows.find((row) => row.ten_vai_tro === name);
      if (!row || !Number.isSafeInteger(Number(row.ma_vai_tro)))
        throw new Error(`Missing real test role ${name}.`);
      return [key, Number(row.ma_vai_tro)];
    }),
  );
}
async function prepareStaffFixture(args) {
  await guard(args);
  if (staffFixture) return staffFixture;
  const fixture = await db.$transaction(async (tx) => {
    const branch = await tx.chinhanh.create({
      data: {
        ten_chi_nhanh: `Contract ${randomUUID()}`,
        dia_chi: "Isolated API test",
      },
    });
    const department = await tx.khoaphong.create({
      data: {
        ten_khoa_phong: "Contract department",
        loai_khoa: "KHOA",
        ma_chi_nhanh: branch.ma_chi_nhanh,
      },
    });
    const room = await tx.phongkham.create({
      data: {
        ten_phong_kham: "Contract room",
        ma_khoa_phong: department.ma_khoa_phong,
      },
    });
    return {
      branch_id: Number(branch.ma_chi_nhanh),
      department_id: Number(department.ma_khoa_phong),
      room_id: Number(room.ma_phong_kham),
    };
  });
  owned.set("staff", {
    table: "chinhanh",
    key: { ma_chi_nhanh: String(fixture.branch_id) },
  });
  return (staffFixture = fixture);
}
async function promoteUser(args) {
  await guard(args);
  const account = await user(args.phone);
  if (!account)
    throw new Error("Promotion requires an existing suite-created account.");
  const role = await db.vaitro.findUnique({
    where: { ma_vai_tro: BigInt(args.roleId) },
  });
  if (!role) throw new Error("Requested real role does not exist.");
  const fixture = await prepareStaffFixture(args);
  await db.$transaction(async (tx) => {
    if (role.ten_vai_tro !== "benh_nhan")
      await tx.nhanvien.upsert({
        where: { ma_nhan_vien: account.ma_nguoi },
        create: {
          ma_nhan_vien: account.ma_nguoi,
          ma_chi_nhanh: BigInt(fixture.branch_id),
        },
        update: {},
      });
    await tx.taikhoan.update({
      where: { ma_tai_khoan: account.ma_tai_khoan },
      data: { ma_vai_tro: role.ma_vai_tro },
    });
  });
  return { roleId: Number(role.ma_vai_tro) };
}
async function deleteUser(args) {
  await guard(args);
  const account = await user(args.phone);
  if (account)
    await deleteRows([
      { table: "nguoi", key: { ma_nguoi: String(account.ma_nguoi) } },
    ]);
  return { cleaned: true };
}
async function setUserActive(args) {
  await guard(args);
  const account = await user(args.phone);
  if (!account) throw new Error("Suite account not found.");
  await db.taikhoan.update({
    where: { ma_tai_khoan: account.ma_tai_khoan },
    data: { trang_thai_hoat_dong: !!args.isActive },
  });
  return { updated: true };
}
async function softDeleteUser(args) {
  return setUserActive({ ...args, isActive: false });
}
async function deleteTestRole(args) {
  await guard(args);
  const role = await db.vaitro.findUnique({
    where: { ten_vai_tro: args.name },
  });
  if (role)
    await deleteRows([
      { table: "vaitro", key: { ma_vai_tro: String(role.ma_vai_tro) } },
    ]);
  return { cleaned: true };
}
async function cleanupTestFixtures(args) {
  await guard(args);
  await deleteRows([...owned.values()]);
  owned.clear();
  staffFixture = undefined;
  return { cleaned: true };
}
async function cleanupWeek3Resources(args) {
  await guard(args);
  await deleteRows([
    ...[...(args.permissionIds || [])].map((id) => ({
      table: "quyenhan",
      key: { ma_quyen_han: String(id) },
    })),
    ...[...(args.branchIds || [])].map((id) => ({
      table: "chinhanh",
      key: { ma_chi_nhanh: String(id) },
    })),
    ...[...(args.roleIds || [])].map((id) => ({
      table: "vaitro",
      key: { ma_vai_tro: String(id) },
    })),
  ]);
  return { cleaned: true };
}
async function getExpiredToken(args) {
  await guard(args);
  const account = await user(args.phone);
  if (!account) throw new Error("Suite account not found.");
  if (
    process.env.SESSION_STORE !== "file" ||
    !process.env.SESSION_FILE ||
    !process.env.MAYDAY_TEST_RUN_DIR
  )
    throw new Error(
      "Expired-session fixture requires the isolated local file store.",
    );
  const path = resolve(process.env.SESSION_FILE),
    folder = resolve(process.env.MAYDAY_TEST_RUN_DIR),
    rel = relative(folder, path);
  if (!rel || rel.startsWith("..") || isAbsolute(rel))
    throw new Error("Session file must be inside this test run directory.");
  const token = randomBytes(32).toString("base64url");
  const sessions = existsSync(path)
    ? JSON.parse(readFileSync(path, "utf8"))
    : {};
  sessions[digest(token)] = {
    accountId: String(account.ma_tai_khoan),
    fingerprint: digest(
      `${account.mat_khau_ma_hoa}:${account.ma_nguoi}:${account.ma_vai_tro}`,
    ),
    expires: Date.now() - 1000,
  };
  const temp = join(dirname(path), `${randomUUID()}.tmp`);
  writeFileSync(temp, JSON.stringify(sessions), { mode: 0o600 });
  renameSync(temp, path);
  return token;
}
async function resetTestHooks(args) {
  await guard(args);
  return { reset: true };
}
async function prepareUserWithLinkedData(args) {
  await guard(args);
  const account = await user(args.phone);
  if (!account) throw new Error("Linked data requires a suite-owned patient.");
  const record = await db.$transaction(async (tx) => {
    const rows = await tx.$queryRawUnsafe(
      "INSERT INTO public.hosobenhan (ma_benh_nhan,loai_benh_an,trang_thai) VALUES ($1::bigint,'MAN','pending') RETURNING ma_ho_so",
      account.ma_nguoi,
    );
    await tx.$executeRawUnsafe(
      "INSERT INTO public.benhanmaydayman (ma_ho_so) VALUES ($1::bigint)",
      rows[0].ma_ho_so,
    );
    return rows[0];
  });
  const fixtureId = randomUUID();
  owned.set(fixtureId, {
    table: "hosobenhan",
    key: { ma_ho_so: String(record.ma_ho_so) },
  });
  return { fixtureId, medicalRecordId: String(record.ma_ho_so) };
}
async function prepareBranchDependencies(args) {
  await guard(args);
  const branch = await db.chinhanh.findUnique({
    where: { ma_chi_nhanh: BigInt(args.branchId) },
  });
  if (!branch) throw new Error("Suite branch not found.");
  ownedRow(tableInfo("chinhanh"), branch);
  return db.$transaction(async (tx) => {
    const department = await tx.khoaphong.create({
      data: {
        ten_khoa_phong: "Contract dependency",
        loai_khoa: "KHOA",
        ma_chi_nhanh: branch.ma_chi_nhanh,
      },
    });
    const fixtureId = randomUUID();
    owned.set(fixtureId, {
      table: "khoaphong",
      key: { ma_khoa_phong: String(department.ma_khoa_phong) },
    });
    let staffId;
    if (args.withStaff) {
      const person = await tx.nguoi.create({
        data: { ho_ten: "Contract dependent employee" },
      });
      await tx.nhanvien.create({
        data: {
          ma_nhan_vien: person.ma_nguoi,
          ma_chi_nhanh: branch.ma_chi_nhanh,
        },
      });
      staffId = String(person.ma_nguoi);
      owned.set(randomUUID(), { table: "nguoi", key: { ma_nguoi: staffId } });
    }
    return {
      fixtureId,
      departmentId: String(department.ma_khoa_phong),
      staffId,
    };
  });
}
async function restoreRolePermission(args) {
  await guard(args);
  const permission = await db.quyenhan.findUnique({
    where: { ma_quyen_han: BigInt(args.permissionId) },
  });
  if (!permission) throw new Error("Cannot restore an absent permission.");
  // Restoration may refer to a baseline grant, but only the exact supplied composite key.
  await db.vaitroquyenhan.upsert({
    where: {
      ma_vai_tro_ma_quyen_han: {
        ma_vai_tro: BigInt(args.roleId),
        ma_quyen_han: BigInt(args.permissionId),
      },
    },
    create: {
      ma_vai_tro: BigInt(args.roleId),
      ma_quyen_han: BigInt(args.permissionId),
    },
    update: {},
  });
  return { restored: true };
}
function unsupported(name, reason) {
  return async (args) => {
    await guard(args);
    throw new Error(
      `UNSUPPORTED_NATIVE_SCHEMA ${name}: ${reason}. Expected assertions have not been changed.`,
    );
  };
}

module.exports = {
  assertTestDatabase,
  getRoleIds,
  prepareStaffFixture,
  promoteUser,
  deleteUser,
  setUserActive,
  softDeleteUser,
  deleteTestRole,
  cleanupTestFixtures,
  cleanupWeek3Resources,
  getExpiredToken,
  resetTestHooks,
  prepareUserWithLinkedData,
  prepareBranchDependencies,
  restoreRolePermission,
};
for (const name of ["getOtp", "setOtpServiceFailure", "advanceTestClock"])
  module.exports[name] = unsupported(
    name,
    "the backend has no OTP/reset-token or clock-control service",
  );
for (const name of [
  "prepareWeek5TemplateUsage",
  "prepareWeek6Fixtures",
  "prepareWeek6MedicalRecord",
  "prepareWeek7Fixtures",
  "prepareWeek7MedicalRecord",
])
  module.exports[name] = unsupported(
    name,
    "the imported schema has no dynamic templates/questions/options/answers",
  );
module.exports.prepareWeek4OrganizationDependency = unsupported(
  "prepareWeek4OrganizationDependency",
  "employees reference branches, not departments/rooms; dynamic templates are absent",
);
module.exports.prepareWeek8LesionPhoto = unsupported(
  "prepareWeek8LesionPhoto",
  "the workbook photo fixture depends on dynamic record/template fixtures which are absent",
);
for (const name of [
  "cleanupWeek4OrganizationDependencies",
  "cleanupWeek5Fixtures",
  "cleanupWeek6Fixtures",
  "cleanupWeek7Fixtures",
  "cleanupWeek8Fixtures",
])
  module.exports[name] = async (args) => {
    await guard(args);
    if (
      args.fixtureIds?.length ||
      args.medicalRecordIds?.length ||
      args.patientIds?.length
    )
      throw new Error(
        `No ownership token was issued by ${name}; refusing untracked deletion.`,
      );
    return { cleaned: true };
  };
module.exports.setMinioFailure = unsupported(
  "setMinioFailure",
  "uploads use private local storage, not MinIO",
);
module.exports.close = async () => {
  if (db) await db.$disconnect();
};
