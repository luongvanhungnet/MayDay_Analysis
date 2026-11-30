import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import helmet from "helmet";
import request from "supertest";
import { expect, it } from "vitest";
import { SpecController } from "./controller";
import { SpecService } from "./service";
import { endpoints } from "./catalog";
import { NativeController } from "../native/native.controller";
import { NativeService } from "../native/native.service";
import { AiController } from "../ai/ai.controller";
import { setupSwagger, swaggerEnabled } from "./swagger";

@Module({
  controllers: [SpecController, NativeController, AiController],
  providers: [
    { provide: SpecService, useValue: {} },
    { provide: NativeService, useValue: {} },
  ],
})
class DocumentationModule {}

it("enables Vercel production docs by default while honoring explicit enable/disable settings", () => {
  expect(swaggerEnabled({ NODE_ENV: "production", VERCEL: "1" })).toBe(true);
  expect(swaggerEnabled({ NODE_ENV: "production" })).toBe(false);
  expect(swaggerEnabled({ NODE_ENV: "development" })).toBe(true);
  expect(
    swaggerEnabled({ NODE_ENV: "production", ENABLE_SWAGGER: "true" }),
  ).toBe(true);
  expect(
    swaggerEnabled({
      NODE_ENV: "production",
      VERCEL: "1",
      ENABLE_SWAGGER: "false",
    }),
  ).toBe(false);
});

it("serves Swagger HTML, JS, CSS and all 92 OpenAPI operations under production Vercel settings", async () => {
  const app = await NestFactory.create(DocumentationModule, { logger: false });
  app.use(helmet());
  app.setGlobalPrefix("api/v1");
  setupSwagger(app, { NODE_ENV: "production", VERCEL: "1" });
  try {
    await app.init();
    const http = request(app.getHttpServer());
    const html = await http
      .get("/api/docs")
      .expect(200)
      .expect("Content-Type", /html/);
    expect(html.text).toContain("swagger-ui");
    await http.get("/api/docs/").expect(200);
    for (const asset of [
      "swagger-ui-init.js",
      "swagger-ui-bundle.js",
      "swagger-ui-standalone-preset.js",
      "swagger-ui.css",
    ]) {
      const response = await http.get(`/api/docs/${asset}`).expect(200);
      expect(response.text.length).toBeGreaterThan(50);
    }
    const doc = await http
      .get("/api/docs-json")
      .expect(200)
      .expect("Content-Type", /json/);
    expect(doc.body.openapi).toMatch(/^3\./);
    for (const endpoint of endpoints) {
      const path = `/api/v1/${endpoint.path.replace(/:([a-z_]+)/g, "{$1}")}`;
      expect(
        doc.body.paths[path]?.[endpoint.method.toLowerCase()],
        `${endpoint.method} ${path}`,
      ).toBeTruthy();
    }
    expect(doc.body.components.securitySchemes.bearer.scheme).toBe("bearer");
  } finally {
    await app.close();
  }
});

it("does not mount either docs endpoint when explicitly disabled", async () => {
  const app = await NestFactory.create(DocumentationModule, { logger: false });
  setupSwagger(app, {
    NODE_ENV: "production",
    VERCEL: "1",
    ENABLE_SWAGGER: "false",
  });
  try {
    await app.init();
    await request(app.getHttpServer()).get("/api/docs").expect(404);
    await request(app.getHttpServer()).get("/api/docs-json").expect(404);
  } finally {
    await app.close();
  }
});
