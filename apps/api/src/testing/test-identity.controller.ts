import {
  Controller,
  Get,
  Headers,
  Inject,
  NotFoundException,
} from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";
import { createHash, timingSafeEqual } from "node:crypto";
import { Public } from "../auth/access.decorator";
import { PrismaService } from "../common/prisma.service";

@ApiExcludeController()
@Controller("testing")
export class TestIdentityController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  // Identity only: this endpoint cannot promote users, reset data or execute caller-supplied SQL.
  @Public()
  @Get("identity")
  async identity(@Headers("x-mayday-test-key") key?: string) {
    const env = process.env;
    const secret = env.MAYDAY_TEST_BACKEND_KEY;
    if (
      env.MAYDAY_TEST_ENV !== "1" ||
      env.MAYDAY_TEST_DB !== "1" ||
      !env.MAYDAY_TEST_RUN_ID ||
      !secret ||
      !key
    )
      throw new NotFoundException();
    const digest = (value: string) =>
      createHash("sha256").update(value).digest();
    if (!timingSafeEqual(digest(key), digest(secret)))
      throw new NotFoundException();
    const [row] = await this.db.$queryRaw<
      { databaseName: string; marker: string | null }[]
    >`
      SELECT current_database() AS "databaseName", shobj_description(oid, 'pg_database') AS marker
      FROM pg_database WHERE datname = current_database()`;
    let marker: { owner?: string; runId?: string } = {};
    try {
      marker = JSON.parse(row?.marker ?? "{}");
    } catch {
      throw new NotFoundException();
    }
    if (
      !row ||
      !/^mayday_test_[a-z0-9_]+$/.test(row.databaseName) ||
      row.databaseName !== env.MAYDAY_TEST_DB_NAME ||
      marker.owner !== "mayday-upstream-contract" ||
      marker.runId !== env.MAYDAY_TEST_RUN_ID
    )
      throw new NotFoundException();
    return {
      isTestDatabase: true,
      databaseName: row.databaseName,
      runId: marker.runId,
    };
  }
}
