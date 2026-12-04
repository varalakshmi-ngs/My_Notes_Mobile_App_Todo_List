import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileErrors, validate, type OpenAPIDocument } from '@readme/openapi-parser';
import YAML from 'yaml';

export function getOpenApiSpecPath(): string {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  return resolve(currentDir, '../../openapi/openapi.yaml');
}

export async function loadOpenApiSpec(): Promise<OpenAPIDocument> {
  const raw = await readFile(getOpenApiSpecPath(), 'utf8');
  return YAML.parse(raw) as OpenAPIDocument;
}

export async function validateOpenApiSpec(): Promise<{
  title: string;
  version: string;
  openapi: string;
}> {
  const specPath = getOpenApiSpecPath();
  const spec = await loadOpenApiSpec();
  const result = await validate(specPath);

  if (!result.valid) {
    throw new Error(compileErrors(result));
  }

  const openapiVersion =
    'openapi' in spec && typeof spec.openapi === 'string' ? spec.openapi : 'unknown';

  return {
    title: spec.info?.title ?? 'unknown',
    version: spec.info?.version ?? 'unknown',
    openapi: openapiVersion,
  };
}

const isMainModule =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  validateOpenApiSpec()
    .then((info) => {
      process.stdout.write(`OpenAPI ${info.openapi} spec valid: ${info.title} (${info.version})\n`);
    })
    .catch((err: unknown) => {
      const message = err instanceof Error ? err.message : String(err);
      process.stderr.write(`OpenAPI validation failed: ${message}\n`);
      process.exit(1);
    });
}
