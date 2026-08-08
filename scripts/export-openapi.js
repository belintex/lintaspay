/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * One-shot export of openApiDocument → static/ for reviewers.
 * Run: npx dotenv -e .env.local -- npx ts-node -e "require('./scripts/export-openapi.js')"
 * Or:  node -r ts-node/register/transpile-only scripts/export-openapi.js (with dotenv loaded)
 */
const fs = require('fs');
const path = require('path');

// Load env the same way the app does (config reads process.env).
require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });
require('dotenv').config({
  path: path.resolve(process.cwd(), '.env.local'),
  override: true,
});

require('ts-node').register({
  transpileOnly: true,
  compilerOptions: { module: 'commonjs' },
});

const { openApiDocument } = require('../src/infrastructure/openapi/index.ts');

const staticDir = path.resolve(process.cwd(), 'static');
fs.mkdirSync(staticDir, { recursive: true });

const jsonPath = path.join(staticDir, 'openapi.json');
const yamlPath = path.join(staticDir, 'openapi.yaml');
const htmlPath = path.join(staticDir, 'swagger.html');

fs.writeFileSync(jsonPath, JSON.stringify(openApiDocument, null, 2) + '\n');

function dumpYaml(value, indent) {
  const pad = '  '.repeat(indent);
  if (value === null) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'string') {
    if (value.includes('\n')) {
      return (
        '|\n' +
        value
          .split('\n')
          .map((line) => pad + '  ' + line)
          .join('\n')
      );
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return value
      .map((item) => {
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          const keys = Object.keys(item);
          if (keys.length === 0) return pad + '- {}';
          const lines = [];
          keys.forEach((key, index) => {
            const child = item[key];
            const prefix = index === 0 ? pad + '- ' : pad + '  ';
            if (child !== null && typeof child === 'object') {
              if (Array.isArray(child) && child.length === 0) {
                lines.push(prefix + key + ': []');
              } else if (!Array.isArray(child) && Object.keys(child).length === 0) {
                lines.push(prefix + key + ': {}');
              } else if (Array.isArray(child)) {
                lines.push(prefix + key + ':');
                lines.push(dumpYaml(child, indent + (index === 0 ? 2 : 2)));
              } else {
                lines.push(prefix + key + ':');
                lines.push(dumpYaml(child, indent + 2));
              }
            } else {
              lines.push(prefix + key + ': ' + dumpYaml(child, indent + 2));
            }
          });
          return lines.join('\n');
        }
        if (item !== null && typeof item === 'object') {
          return pad + '-\n' + dumpYaml(item, indent + 1);
        }
        return pad + '- ' + dumpYaml(item, indent + 1);
      })
      .join('\n');
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value);
    if (keys.length === 0) return '{}';
    return keys
      .map((key) => {
        const child = value[key];
        if (child !== null && typeof child === 'object') {
          if (Array.isArray(child) && child.length === 0) return pad + key + ': []';
          if (!Array.isArray(child) && Object.keys(child).length === 0) {
            return pad + key + ': {}';
          }
          return pad + key + ':\n' + dumpYaml(child, indent + 1);
        }
        return pad + key + ': ' + dumpYaml(child, indent + 1);
      })
      .join('\n');
  }
  return JSON.stringify(String(value));
}

fs.writeFileSync(yamlPath, dumpYaml(openApiDocument, 0) + '\n');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Disbursement API — Swagger UI</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css" />
  <style>
    body { margin: 0; background: #fafafa; }
    .topbar { display: none; }
  </style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
  <script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-standalone-preset.js"></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: './openapi.json',
      dom_id: '#swagger-ui',
      deepLinking: true,
      presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
      layout: 'StandaloneLayout',
      persistAuthorization: true,
    });
  </script>
</body>
</html>
`;

fs.writeFileSync(htmlPath, html);

const paths = Object.keys(openApiDocument.paths || {});
console.log('Exported OpenAPI for reviewers:');
console.log(' -', jsonPath, `(${fs.statSync(jsonPath).size} bytes)`);
console.log(' -', yamlPath, `(${fs.statSync(yamlPath).size} bytes)`);
console.log(' -', htmlPath);
console.log('openapi:', openApiDocument.openapi);
console.log('title:', openApiDocument.info && openApiDocument.info.title);
console.log('paths (' + paths.length + '):', paths.join(', '));
