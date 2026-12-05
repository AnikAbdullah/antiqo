import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  getSchemaPath,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';
import { PUBLIC_EXTENSION } from './common/decorators/public.decorator';
import { ERROR_CODES } from './common/errors/error-codes';
import { ErrorResponse } from './common/errors/error-response.dto';

const CONVENTIONS = `
Marketplace for vintage products. Every route is under \`/v1\` except
\`GET /health\`. Realtime chat and notifications run over Socket.IO; see
\`docs/realtime.md\`.

**Success** bodies are \`{ success: true, message, data, meta }\`. Lists are
paged with \`page\`, \`limit\` (max 50) and \`sort\` (\`newest\` or \`oldest\`)
and put \`{ total, page, limit }\` in \`meta\`. Chat messages and product
questions are a feed instead: pass \`before\` (the \`meta.nextBefore\` of the
previous page) to scroll back.

**Errors** have a stable \`code\` from the table below, a \`message\` for
people, and, for \`VALIDATION_FAILED\`, the problems by field in \`errors\`.

Every response carries an \`X-Request-Id\` header (send your own to trace a
request); error bodies repeat it as \`requestId\` and the server logs it.
`;

function codeTable() {
  const rows = Object.entries(ERROR_CODES).map(
    ([code, meaning]) => `| \`${code}\` | ${meaning} |`,
  );
  return ['| Code | Meaning |', '| --- | --- |', ...rows].join('\n');
}

export function buildSwaggerDocument(app: INestApplication): OpenAPIObject {
  const errorBody = { $ref: getSchemaPath(ErrorResponse) };
  const config = new DocumentBuilder()
    .setTitle('Antiqo API')
    .setDescription(`${CONVENTIONS}\n### Error codes\n\n${codeTable()}`)
    .setVersion('1.0')
    .addBearerAuth()
    .addGlobalResponse(
      {
        status: '4XX',
        description: 'Client error; see `code`.',
        schema: errorBody,
      },
      {
        status: '5XX',
        description:
          'Server error (`INTERNAL_ERROR`, `SERVICE_UNAVAILABLE`, ...).',
        schema: errorBody,
      },
    )
    .build();
  const document = SwaggerModule.createDocument(app, config, {
    extraModels: [ErrorResponse],
  });
  // Bearer auth everywhere except @Public routes, which the global JWT
  // guard lets through.
  document.security = [{ bearer: [] }];
  for (const item of Object.values(document.paths)) {
    for (const operation of Object.values(item)) {
      if (
        operation &&
        typeof operation === 'object' &&
        PUBLIC_EXTENSION in operation
      ) {
        const op = operation as Record<string, unknown>;
        delete op[PUBLIC_EXTENSION];
        op.security = [];
      }
    }
  }
  return document;
}
