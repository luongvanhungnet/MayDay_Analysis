import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";

export function swaggerEnabled(env: NodeJS.ProcessEnv = process.env) {
  const setting = env.ENABLE_SWAGGER?.trim().toLowerCase();
  if (setting === "false") return false;
  if (setting === "true") return true;
  return env.NODE_ENV !== "production" || env.VERCEL === "1";
}

export function setupSwagger(
  app: INestApplication,
  env: NodeJS.ProcessEnv = process.env,
) {
  if (!swaggerEnabled(env)) return;
  const config = new DocumentBuilder()
    .setTitle("MayDay API")
    .setDescription(
      "API hồ sơ khám, nhật ký UAS, tổn thương da và quản trị. API riêng tư yêu cầu Bearer token. Execute tác động dữ liệu thật; chức năng chưa hỗ trợ trả 501.",
    )
    .setVersion("1.0")
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    "api/docs",
    app,
    SwaggerModule.createDocument(app, config),
    {
      jsonDocumentUrl: "/api/docs-json",
      customCssUrl: "https://unpkg.com/swagger-ui-dist@5/swagger-ui.css",
      customJs: [
        "https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js",
        "https://unpkg.com/swagger-ui-dist@5/swagger-ui-standalone-preset.js",
      ],
      swaggerOptions: { validatorUrl: null },
    },
  );
}
