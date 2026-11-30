import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { PrismaService } from "./common/prisma.service";
import { NativeController, NativeGuard } from "./native/native.controller";
import { NativeService } from "./native/native.service";
import { HealthController } from "./health.controller";
import { AiController } from "./ai/ai.controller";
import { SpecController, MediaContentController } from './spec/controller';
import { SpecService } from './spec/service';
import { TestIdentityController } from './testing/test-identity.controller';
@Module({
  controllers: [SpecController, MediaContentController, NativeController, HealthController, AiController, TestIdentityController],
  providers: [
    PrismaService,
    NativeService,
    SpecService,
    { provide: APP_GUARD, useClass: NativeGuard },
  ],
})
export class AppModule {}
