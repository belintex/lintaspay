import { config } from '../config';

// Matches the rows created by database/script/seed_dummy.sql, so the examples below
// can be pasted straight into a request against a freshly seeded database.
const DISBURSEMENT_ID_EXAMPLE = 'd5b00001-0000-4000-8000-000000000001';
const DISBURSEMENT_ID_EXAMPLE_2 = 'd5b00002-0000-4000-8000-000000000002';

const errorResponse = {
  type: 'object',
  required: ['success', 'error', 'code', 'request_id'],
  properties: {
    success: { type: 'boolean', example: false },
    error: {
      type: 'string',
      example: 'This disbursement is already APPROVED and can no longer be changed',
    },
    code: { type: 'string', example: 'DISBURSEMENT_ALREADY_FINALIZED' },
    request_id: {
      type: 'string',
      format: 'uuid',
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
    details: {
      type: 'object',
      additionalProperties: true,
      nullable: true,
      example: { current_status: 'APPROVED', requested_status: 'REJECTED' },
    },
  },
};

const disbursementExample = {
  id: DISBURSEMENT_ID_EXAMPLE,
  recipient_name: 'Budi Santoso',
  account_number: '1234567890',
  bank_code: 'BCA',
  amount: 1250000,
  admin_fee: 2500,
  total_amount: 1252500,
  note: 'Pembayaran supplier',
  status: 'PENDING',
  status_note: null,
  created_by: 'operator',
  approved_by: null,
  created_at: '2026-08-08T03:15:22.000Z',
  updated_at: '2026-08-08T03:15:22.000Z',
  deleted_at: null,
};

const disbursementApprovedExample = {
  ...disbursementExample,
  status: 'APPROVED',
  status_note: 'Sudah diverifikasi',
  approved_by: 'admin',
  updated_at: '2026-08-08T04:02:11.000Z',
};

const disbursement = {
  type: 'object',
  required: [
    'id',
    'recipient_name',
    'account_number',
    'bank_code',
    'amount',
    'admin_fee',
    'total_amount',
    'note',
    'status',
    'status_note',
    'created_by',
    'approved_by',
    'created_at',
    'updated_at',
    'deleted_at',
  ],
  properties: {
    id: { type: 'string', format: 'uuid', example: DISBURSEMENT_ID_EXAMPLE },
    recipient_name: { type: 'string', example: 'Budi Santoso' },
    account_number: { type: 'string', example: '1234567890' },
    bank_code: { type: 'string', example: 'BCA' },
    amount: { type: 'integer', example: 1250000 },
    admin_fee: { type: 'integer', example: 2500 },
    total_amount: { type: 'integer', example: 1252500 },
    note: { type: 'string', nullable: true, example: 'Pembayaran supplier' },
    status: { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED'] },
    status_note: { type: 'string', nullable: true },
    created_by: { type: 'string', nullable: true, example: 'operator' },
    approved_by: { type: 'string', nullable: true, example: 'admin' },
    created_at: { type: 'string', format: 'date-time' },
    updated_at: { type: 'string', format: 'date-time' },
    deleted_at: { type: 'string', format: 'date-time', nullable: true },
  },
  example: disbursementExample,
};

const paginationMeta = {
  type: 'object',
  required: ['page', 'limit', 'total', 'total_pages'],
  properties: {
    page: { type: 'integer', example: 1 },
    limit: { type: 'integer', example: 20 },
    total: { type: 'integer', example: 284 },
    total_pages: { type: 'integer', example: 15 },
  },
};

const user = {
  type: 'object',
  required: ['id', 'username', 'role', 'isActive', 'createdAt', 'updatedAt'],
  properties: {
    id: { type: 'string', format: 'uuid', example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' },
    username: { type: 'string', example: 'admin' },
    role: { type: 'string', enum: ['superadmin', 'admin', 'operator'], example: 'admin' },
    isActive: { type: 'boolean', example: true },
    createdAt: { type: 'string', format: 'date-time', example: '2026-01-10T08:00:00.000Z' },
    updatedAt: { type: 'string', format: 'date-time', example: '2026-01-10T08:00:00.000Z' },
  },
};

const tokenPair = {
  type: 'object',
  required: [
    'access_token',
    'refresh_token',
    'token_type',
    'expires_in',
    'refresh_expires_in',
  ],
  properties: {
    access_token: {
      type: 'string',
      example:
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhMWIyYzNkNC1lNWY2LTc4OTAtYWJjZC1lZjEyMzQ1Njc4OTAiLCJ1c2VybmFtZSI6ImFkbWluIiwicm9sZSI6ImFkbWluIiwidHlwIjoiYWNjZXNzIn0.signature',
    },
    refresh_token: {
      type: 'string',
      example: '7f3c9e2a1b4d5e6f7890abcd1234567890abcdef1234567890abcdef12345678',
    },
    token_type: { type: 'string', enum: ['Bearer'], example: 'Bearer' },
    expires_in: {
      type: 'integer',
      description: 'Access token lifetime in seconds',
      example: 900,
    },
    refresh_expires_in: {
      type: 'integer',
      description: 'Refresh token lifetime in seconds',
      example: 604800,
    },
  },
};

const loginResponse = {
  allOf: [
    { $ref: '#/components/schemas/TokenPair' },
    {
      type: 'object',
      required: ['user'],
      properties: { user: { $ref: '#/components/schemas/User' } },
    },
  ],
};

const auditLogExample = {
  id: 'LOG-000042',
  entity_type: 'disbursement',
  entity_id: DISBURSEMENT_ID_EXAMPLE,
  action: 'status_changed',
  actor: 'admin',
  actor_id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
  before: {
    status: 'PENDING',
    approved_by: null,
    status_note: null,
    deleted_at: null,
  },
  after: {
    status: 'APPROVED',
    approved_by: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    status_note: 'Sudah diverifikasi',
    deleted_at: null,
  },
  request_id: '550e8400-e29b-41d4-a716-446655440000',
  created_at: '2026-08-08T04:02:11.000Z',
};

const auditLog = {
  type: 'object',
  required: [
    'id',
    'entity_type',
    'entity_id',
    'action',
    'actor',
    'actor_id',
    'before',
    'after',
    'request_id',
    'created_at',
  ],
  properties: {
    id: { type: 'string', example: 'LOG-000042' },
    entity_type: { type: 'string', example: 'disbursement' },
    entity_id: { type: 'string', format: 'uuid', example: DISBURSEMENT_ID_EXAMPLE },
    action: {
      type: 'string',
      enum: ['created', 'status_changed', 'deleted'],
      example: 'status_changed',
    },
    actor: { type: 'string', example: 'admin' },
    actor_id: {
      type: 'string',
      format: 'uuid',
      nullable: true,
      example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
    },
    before: { type: 'object', additionalProperties: true, nullable: true },
    after: { type: 'object', additionalProperties: true, nullable: true },
    request_id: {
      type: 'string',
      nullable: true,
      example: '550e8400-e29b-41d4-a716-446655440000',
    },
    created_at: { type: 'string', format: 'date-time' },
  },
  example: auditLogExample,
};

const healthReport = {
  type: 'object',
  required: ['status', 'service', 'uptime_seconds', 'database', 'redis'],
  properties: {
    status: { type: 'string', enum: ['ok', 'degraded'], example: 'ok' },
    service: { type: 'string', example: 'disbursement-api' },
    uptime_seconds: { type: 'integer', example: 3842 },
    database: {
      type: 'object',
      required: ['status', 'latency_ms'],
      properties: {
        status: { type: 'string', enum: ['up', 'down'], example: 'up' },
        latency_ms: { type: 'integer', nullable: true, example: 3 },
        error: { type: 'string', example: 'connection refused' },
      },
    },
    redis: {
      type: 'object',
      required: ['status', 'latency_ms'],
      properties: {
        status: { type: 'string', enum: ['up', 'down'], example: 'up' },
        latency_ms: { type: 'integer', nullable: true, example: 1 },
        error: { type: 'string', example: 'Redis client not initialized' },
      },
    },
  },
};

const createDisbursementBody = {
  type: 'object',
  required: ['recipient_name', 'account_number', 'bank_code', 'amount'],
  properties: {
    recipient_name: { type: 'string', minLength: 1, maxLength: 150, example: 'Budi Santoso' },
    account_number: {
      type: 'string',
      minLength: 1,
      maxLength: 34,
      pattern: '^[0-9A-Za-z-]+$',
      example: '1234567890',
      description: 'Letters, digits and dashes only',
    },
    bank_code: {
      type: 'string',
      minLength: 1,
      maxLength: 20,
      example: 'BCA',
      description: 'Normalized to uppercase',
    },
    amount: {
      type: 'integer',
      minimum: config.DISBURSEMENT_MIN_AMOUNT,
      example: 1250000,
      description:
        `Must be an integer >= ${config.DISBURSEMENT_MIN_AMOUNT}. ` +
        `Admin fee is ${config.ADMIN_FEE_BELOW_THRESHOLD} below ` +
        `${config.ADMIN_FEE_THRESHOLD_AMOUNT}, otherwise ${config.ADMIN_FEE_ABOVE_THRESHOLD}.`,
    },
    note: { type: 'string', maxLength: 500, nullable: true, example: 'Pembayaran supplier' },
  },
};

const batchItemSuccess = {
  type: 'object',
  required: ['index', 'success', 'data'],
  properties: {
    index: { type: 'integer', example: 0 },
    success: { type: 'boolean', enum: [true], example: true },
    data: { $ref: '#/components/schemas/Disbursement' },
  },
};

const batchItemFailure = {
  type: 'object',
  required: ['index', 'success', 'error', 'code'],
  properties: {
    index: { type: 'integer', example: 1 },
    success: { type: 'boolean', enum: [false], example: false },
    error: { type: 'string', example: 'amount must be at least 10000' },
    code: { type: 'string', example: 'VALIDATION_ERROR' },
  },
};

const batchResponse = {
  type: 'object',
  required: ['success', 'data'],
  properties: {
    success: {
      type: 'boolean',
      description: 'true only when every item succeeded',
      example: false,
    },
    data: {
      type: 'object',
      required: ['summary', 'results'],
      properties: {
        summary: {
          type: 'object',
          required: ['total', 'succeeded', 'failed'],
          properties: {
            total: { type: 'integer', example: 2 },
            succeeded: { type: 'integer', example: 1 },
            failed: { type: 'integer', example: 1 },
          },
        },
        results: {
          type: 'array',
          items: {
            oneOf: [
              { $ref: '#/components/schemas/BatchItemSuccess' },
              { $ref: '#/components/schemas/BatchItemFailure' },
            ],
          },
        },
      },
    },
  },
};

function successData(schema: Record<string, unknown>, example?: unknown) {
  return {
    type: 'object',
    required: ['success', 'data'],
    properties: {
      success: { type: 'boolean', example: true },
      data: schema,
    },
    ...(example !== undefined ? { example } : {}),
  };
}

function successDataWithMeta(itemSchema: Record<string, unknown>, example?: unknown) {
  return {
    type: 'object',
    required: ['success', 'data', 'meta'],
    properties: {
      success: { type: 'boolean', example: true },
      data: { type: 'array', items: itemSchema },
      meta: { $ref: '#/components/schemas/PaginationMeta' },
    },
    ...(example !== undefined ? { example } : {}),
  };
}

function errorFor(description: string, example?: Record<string, unknown>) {
  return {
    description,
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/Error' },
        ...(example ? { example } : {}),
      },
    },
  };
}

function jsonResponse(description: string, schema: Record<string, unknown>, example?: unknown) {
  return {
    description,
    headers: {
      'X-Request-ID': { $ref: '#/components/headers/XRequestId' },
    },
    content: {
      'application/json': {
        schema,
        ...(example !== undefined ? { example } : {}),
      },
    },
  };
}

const paginationParams = [
  {
    name: 'page',
    in: 'query',
    schema: { type: 'integer', minimum: 1, default: 1 },
    description: '1-based page number',
  },
  {
    name: 'limit',
    in: 'query',
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    description: 'Page size (max 100)',
  },
];

const commonHeaders = [
  { $ref: '#/components/parameters/AcceptLanguage' },
  { $ref: '#/components/parameters/XRequestId' },
];

const loginExample = {
  success: true,
  data: {
    access_token:
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhMWIyYzNkNC1lNWY2LTc4OTAtYWJjZC1lZjEyMzQ1Njc4OTAiLCJ1c2VybmFtZSI6ImFkbWluIiwicm9sZSI6ImFkbWluIiwidHlwIjoiYWNjZXNzIn0.signature',
    refresh_token: '7f3c9e2a1b4d5e6f7890abcd1234567890abcdef1234567890abcdef12345678',
    token_type: 'Bearer',
    expires_in: 900,
    refresh_expires_in: 604800,
    user: {
      id: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
      username: 'admin',
      role: 'admin',
      isActive: true,
      createdAt: '2026-01-10T08:00:00.000Z',
      updatedAt: '2026-01-10T08:00:00.000Z',
    },
  },
};

const refreshExample = {
  success: true,
  data: {
    access_token:
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhMWIyYzNkNC1lNWY2LTc4OTAtYWJjZC1lZjEyMzQ1Njc4OTAiLCJ1c2VybmFtZSI6Im9wZXJhdG9yIiwicm9sZSI6Im9wZXJhdG9yIiwidHlwIjoiYWNjZXNzIn0.signature',
    refresh_token: 'aa11bb22cc33dd44ee55ff6677889900aabbccddeeff00112233445566778899',
    token_type: 'Bearer',
    expires_in: 900,
    refresh_expires_in: 604800,
  },
};

const logoutExample = {
  success: true,
  message: 'Logged out successfully',
  data: null,
};

const deleteDisbursementExample = {
  success: true,
  message: 'Disbursement soft-deleted successfully',
  data: { id: DISBURSEMENT_ID_EXAMPLE },
};

const listDisbursementsExample = {
  success: true,
  data: [disbursementExample, disbursementApprovedExample],
  meta: { page: 1, limit: 20, total: 2, total_pages: 1 },
};

const getDisbursementExample = {
  success: true,
  data: disbursementExample,
};

const createDisbursementExample = {
  success: true,
  data: disbursementExample,
};

const updateStatusExample = {
  success: true,
  data: disbursementApprovedExample,
};

const batchAllSuccessExample = {
  success: true,
  data: {
    summary: { total: 2, succeeded: 2, failed: 0 },
    results: [
      { index: 0, success: true, data: disbursementExample },
      {
        index: 1,
        success: true,
        data: {
          ...disbursementExample,
          id: DISBURSEMENT_ID_EXAMPLE_2,
          recipient_name: 'Siti Aminah',
          account_number: '9876543210',
          bank_code: 'BNI',
          amount: 5000000,
          admin_fee: 5000,
          total_amount: 5005000,
          note: null,
        },
      },
    ],
  },
};

const batchPartialExample = {
  success: false,
  data: {
    summary: { total: 2, succeeded: 1, failed: 1 },
    results: [
      { index: 0, success: true, data: disbursementExample },
      {
        index: 1,
        success: false,
        error: 'amount must be at least 10000',
        code: 'VALIDATION_ERROR',
      },
    ],
  },
};

const batchAllFailedExample = {
  success: false,
  data: {
    summary: { total: 1, succeeded: 0, failed: 1 },
    results: [
      {
        index: 0,
        success: false,
        error: 'amount must be at least 10000',
        code: 'VALIDATION_ERROR',
      },
    ],
  },
};

const listAuditLogsExample = {
  success: true,
  data: [
    auditLogExample,
    {
      id: 'LOG-000041',
      entity_type: 'disbursement',
      entity_id: DISBURSEMENT_ID_EXAMPLE,
      action: 'created',
      actor: 'operator',
      actor_id: 'b2c3d4e5-f6a7-8901-bcde-f12345678901',
      before: null,
      after: {
        status: 'PENDING',
        approved_by: null,
        status_note: null,
        deleted_at: null,
      },
      request_id: '660e8400-e29b-41d4-a716-446655440001',
      created_at: '2026-08-08T03:15:22.000Z',
    },
  ],
  meta: { page: 1, limit: 20, total: 2, total_pages: 1 },
};

const healthOkExample = {
  success: true,
  data: {
    status: 'ok',
    service: 'disbursement-api',
    uptime_seconds: 3842,
    database: { status: 'up', latency_ms: 3 },
    redis: { status: 'up', latency_ms: 1 },
  },
};

const healthDownExample = {
  success: false,
  data: {
    status: 'degraded',
    service: 'disbursement-api',
    uptime_seconds: 3842,
    database: {
      status: 'down',
      latency_ms: null,
      error: 'connection refused',
    },
    redis: { status: 'up', latency_ms: 1 },
  },
};

export const openApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Disbursement API',
    version: '1.0.0',
    description:
      'Disbursement platform API with idempotent creation, concurrency-safe approval, ' +
      'soft delete and an independent audit trail.\n\n' +
      '**Common headers**\n' +
      '- `Accept-Language: id|en` — localizes error/success messages (default `en`)\n' +
      '- `X-Request-ID` — optional client-supplied id; echoed on every response\n' +
      '- `Authorization: Bearer <access_token>` — required on protected routes\n' +
      '- `Idempotency-Key` — optional UUID on create endpoints (24h replay window)',
  },
  servers: [{ url: `http://localhost:${config.PORT}` }],
  tags: [
    { name: 'Auth', description: 'Login, refresh token rotation and logout' },
    {
      name: 'Disbursements',
      description: 'Create, list, approve/reject and soft-delete disbursements',
    },
    { name: 'Audit Logs', description: 'Independent audit trail (requires audit_logs.read)' },
    { name: 'System', description: 'Liveness / readiness probes' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    headers: {
      XRequestId: {
        description: 'Echo of the request id (client-supplied or generated)',
        schema: { type: 'string', format: 'uuid' },
      },
      XIdempotentReplayed: {
        description: 'Present and set to `true` when an Idempotency-Key replayed a stored response',
        schema: { type: 'string', enum: ['true'] },
      },
    },
    parameters: {
      AcceptLanguage: {
        name: 'Accept-Language',
        in: 'header',
        required: false,
        schema: { type: 'string', enum: ['en', 'id'], default: 'en' },
        description: 'Localizes `error` / `message` strings. Falls back to `en`.',
        example: 'en',
      },
      XRequestId: {
        name: 'X-Request-ID',
        in: 'header',
        required: false,
        schema: { type: 'string', format: 'uuid' },
        description:
          'Optional client request id. If omitted a UUID is generated. Echoed in the ' +
          'response header and in error bodies as `request_id`.',
        example: '550e8400-e29b-41d4-a716-446655440000',
      },
      IdempotencyKey: {
        name: 'Idempotency-Key',
        in: 'header',
        required: false,
        schema: { type: 'string', format: 'uuid' },
        description:
          'Replaying the same key within 24 hours returns the original response ' +
          'with `X-Idempotent-Replayed: true` instead of creating a duplicate. ' +
          'Reusing the key with a different payload returns 422.',
        example: '550e8400-e29b-41d4-a716-446655440000',
      },
    },
    schemas: {
      Error: errorResponse,
      Disbursement: disbursement,
      PaginationMeta: paginationMeta,
      User: user,
      TokenPair: tokenPair,
      LoginResponse: loginResponse,
      AuditLog: auditLog,
      HealthReport: healthReport,
      CreateDisbursementBody: createDisbursementBody,
      BatchItemSuccess: batchItemSuccess,
      BatchItemFailure: batchItemFailure,
      BatchResponse: batchResponse,
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Exchange credentials for an access and refresh token',
        description:
          'Returns a 15-minute access token and a 7-day refresh token. ' +
          'Usernames are normalized to lowercase.',
        security: [],
        parameters: commonHeaders,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'password'],
                properties: {
                  username: { type: 'string', minLength: 1, maxLength: 50, example: 'admin' },
                  password: { type: 'string', minLength: 1, maxLength: 200, example: 'admin123' },
                },
              },
              example: { username: 'admin', password: 'admin123' },
            },
          },
        },
        responses: {
          200: jsonResponse(
            'Token pair issued',
            successData({ $ref: '#/components/schemas/LoginResponse' }, loginExample),
            loginExample,
          ),
          401: errorFor('Invalid credentials', {
            success: false,
            error: 'Invalid username or password',
            code: 'UNAUTHORIZED',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
          }),
          403: errorFor('Account deactivated', {
            success: false,
            error: 'This account has been deactivated',
            code: 'FORBIDDEN',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
          }),
          422: errorFor('Validation failed', {
            success: false,
            error: 'Request validation failed',
            code: 'VALIDATION_ERROR',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { username: ['Required'] },
          }),
        },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate a refresh token into a new token pair',
        description:
          'Consumes the presented refresh token and issues a new pair in the same family. ' +
          'Reusing a rotated token revokes the entire family.',
        security: [],
        parameters: commonHeaders,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refresh_token'],
                properties: {
                  refresh_token: {
                    type: 'string',
                    minLength: 1,
                    maxLength: 500,
                    example: '7f3c9e2a1b4d5e6f7890abcd1234567890abcdef1234567890abcdef12345678',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse(
            'New token pair issued',
            successData({ $ref: '#/components/schemas/TokenPair' }, refreshExample),
            refreshExample,
          ),
          401: errorFor('Invalid, expired or already used refresh token', {
            success: false,
            error: 'Refresh token is invalid, expired or already used',
            code: 'UNAUTHORIZED',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
          }),
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke a refresh token',
        description:
          'Idempotent: an unknown or already-revoked token still returns success so clients can safely retry.',
        security: [],
        parameters: commonHeaders,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['refresh_token'],
                properties: {
                  refresh_token: {
                    type: 'string',
                    minLength: 1,
                    maxLength: 500,
                    example: 'aa11bb22cc33dd44ee55ff6677889900aabbccddeeff00112233445566778899',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: jsonResponse(
            'Refresh token revoked',
            {
              type: 'object',
              required: ['success', 'message', 'data'],
              properties: {
                success: { type: 'boolean', example: true },
                message: { type: 'string', example: 'Logged out successfully' },
                data: { nullable: true, example: null },
              },
              example: logoutExample,
            },
            logoutExample,
          ),
        },
      },
    },
    '/disbursements': {
      get: {
        tags: ['Disbursements'],
        summary: 'List disbursements',
        description: 'Requires `disbursements.read`. Soft-deleted rows are excluded.',
        parameters: [
          ...commonHeaders,
          ...paginationParams,
          {
            name: 'search',
            in: 'query',
            schema: { type: 'string', minLength: 1, maxLength: 150 },
            description: 'Case-insensitive substring match on `recipient_name`',
            example: 'Budi',
          },
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['PENDING', 'APPROVED', 'REJECTED'] },
            example: 'PENDING',
          },
          {
            name: 'date_from',
            in: 'query',
            schema: { type: 'string', format: 'date' },
            description: 'Inclusive lower bound on `created_at` (UTC, `YYYY-MM-DD`)',
            example: '2026-08-01',
          },
          {
            name: 'date_to',
            in: 'query',
            schema: { type: 'string', format: 'date' },
            description: 'Inclusive upper bound on `created_at` (UTC, `YYYY-MM-DD`)',
            example: '2026-08-08',
          },
          {
            name: 'sort_by',
            in: 'query',
            schema: { type: 'string', enum: ['created_at', 'amount'], default: 'created_at' },
          },
          {
            name: 'sort_order',
            in: 'query',
            schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' },
          },
        ],
        responses: {
          200: jsonResponse(
            'Paginated list',
            successDataWithMeta(
              { $ref: '#/components/schemas/Disbursement' },
              listDisbursementsExample,
            ),
            listDisbursementsExample,
          ),
          401: errorFor('Missing or invalid access token', {
            success: false,
            error: 'Authorization header with a Bearer token is required',
            code: 'UNAUTHORIZED',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
          }),
          403: errorFor('Caller lacks disbursements.read', {
            success: false,
            error: 'You do not have permission to view disbursements',
            code: 'FORBIDDEN',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { required_permissions: ['disbursements.read'] },
          }),
          422: errorFor('Invalid query parameters', {
            success: false,
            error: 'Request validation failed',
            code: 'VALIDATION_ERROR',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { date_from: ['date_from must not be after date_to'] },
          }),
        },
      },
      post: {
        tags: ['Disbursements'],
        summary: 'Create a disbursement',
        description:
          'Requires `disbursements.create`. Rate limited (default 30 req/min per user). ' +
          'Honours `Idempotency-Key`.',
        parameters: [...commonHeaders, { $ref: '#/components/parameters/IdempotencyKey' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateDisbursementBody' },
              example: {
                recipient_name: 'Budi Santoso',
                account_number: '1234567890',
                bank_code: 'BCA',
                amount: 1250000,
                note: 'Pembayaran supplier',
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Created',
            headers: {
              'X-Request-ID': { $ref: '#/components/headers/XRequestId' },
              'X-Idempotent-Replayed': { $ref: '#/components/headers/XIdempotentReplayed' },
            },
            content: {
              'application/json': {
                schema: successData(
                  { $ref: '#/components/schemas/Disbursement' },
                  createDisbursementExample,
                ),
                example: createDisbursementExample,
              },
            },
          },
          400: errorFor('Amount violates the business rules', {
            success: false,
            error: 'amount must be at least 10000',
            code: 'VALIDATION_ERROR',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { min_amount: 10000 },
          }),
          401: errorFor('Missing or invalid access token'),
          403: errorFor('Caller lacks disbursements.create'),
          409: errorFor('An identical key is still being processed', {
            success: false,
            error: 'A request with this Idempotency-Key is still being processed, retry shortly',
            code: 'IDEMPOTENCY_REQUEST_IN_PROGRESS',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
          }),
          422: errorFor('Validation failed, or the key was reused with another payload', {
            success: false,
            error: 'This Idempotency-Key was already used with a different request body',
            code: 'IDEMPOTENCY_KEY_REUSED',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
          }),
          429: errorFor('Rate limit exceeded', {
            success: false,
            error: 'Too many requests, please slow down',
            code: 'RATE_LIMITED',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
          }),
        },
      },
    },
    '/disbursements/batch': {
      post: {
        tags: ['Disbursements'],
        summary: 'Create several disbursements, allowing partial success',
        description:
          `Requires \`disbursements.create\`. Max ${config.BATCH_MAX_ITEMS} items per request. ` +
          'HTTP status is 201 (all ok), 207 (mixed) or 422 (all failed).',
        parameters: [...commonHeaders, { $ref: '#/components/parameters/IdempotencyKey' }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['items'],
                properties: {
                  items: {
                    type: 'array',
                    minItems: 1,
                    maxItems: config.BATCH_MAX_ITEMS,
                    items: { $ref: '#/components/schemas/CreateDisbursementBody' },
                  },
                },
              },
              example: {
                items: [
                  {
                    recipient_name: 'Budi Santoso',
                    account_number: '1234567890',
                    bank_code: 'BCA',
                    amount: 1250000,
                    note: 'Pembayaran supplier',
                  },
                  {
                    recipient_name: 'Siti Aminah',
                    account_number: '9876543210',
                    bank_code: 'BNI',
                    amount: 5000000,
                  },
                ],
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Every item succeeded',
            headers: {
              'X-Request-ID': { $ref: '#/components/headers/XRequestId' },
              'X-Idempotent-Replayed': { $ref: '#/components/headers/XIdempotentReplayed' },
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BatchResponse' },
                example: batchAllSuccessExample,
              },
            },
          },
          207: {
            description: 'Some items succeeded and some failed',
            headers: {
              'X-Request-ID': { $ref: '#/components/headers/XRequestId' },
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BatchResponse' },
                example: batchPartialExample,
              },
            },
          },
          400: errorFor(`Batch exceeds max of ${config.BATCH_MAX_ITEMS} items`, {
            success: false,
            error: `A batch may contain at most ${config.BATCH_MAX_ITEMS} items`,
            code: 'VALIDATION_ERROR',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { max_items: config.BATCH_MAX_ITEMS },
          }),
          401: errorFor('Missing or invalid access token'),
          403: errorFor('Caller lacks disbursements.create'),
          422: {
            description: 'Every item failed, or request body validation failed',
            headers: {
              'X-Request-ID': { $ref: '#/components/headers/XRequestId' },
            },
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BatchResponse' },
                example: batchAllFailedExample,
              },
            },
          },
          429: errorFor('Rate limit exceeded'),
        },
      },
    },
    '/disbursements/{id}': {
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid', example: DISBURSEMENT_ID_EXAMPLE },
        },
      ],
      get: {
        tags: ['Disbursements'],
        summary: 'Fetch a single disbursement',
        description: 'Requires `disbursements.read`. Soft-deleted rows return 404.',
        parameters: commonHeaders,
        responses: {
          200: jsonResponse(
            'Found',
            successData({ $ref: '#/components/schemas/Disbursement' }, getDisbursementExample),
            getDisbursementExample,
          ),
          401: errorFor('Missing or invalid access token'),
          403: errorFor('Caller lacks disbursements.read'),
          404: errorFor('Not found or soft deleted', {
            success: false,
            error: `Disbursement ${DISBURSEMENT_ID_EXAMPLE} was not found`,
            code: 'NOT_FOUND',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { id: DISBURSEMENT_ID_EXAMPLE },
          }),
          422: errorFor('Invalid id format', {
            success: false,
            error: 'Request validation failed',
            code: 'VALIDATION_ERROR',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { id: ['must be a valid UUID'] },
          }),
        },
      },
      delete: {
        tags: ['Disbursements'],
        summary: 'Soft delete a PENDING disbursement',
        description: 'Requires `disbursements.delete`. Only `PENDING` rows can be deleted.',
        parameters: commonHeaders,
        responses: {
          200: jsonResponse(
            'Disbursement soft-deleted',
            {
              type: 'object',
              required: ['success', 'message', 'data'],
              properties: {
                success: { type: 'boolean', example: true },
                message: {
                  type: 'string',
                  example: 'Disbursement soft-deleted successfully',
                },
                data: {
                  type: 'object',
                  required: ['id'],
                  properties: {
                    id: { type: 'string', format: 'uuid', example: DISBURSEMENT_ID_EXAMPLE },
                  },
                },
              },
              example: deleteDisbursementExample,
            },
            deleteDisbursementExample,
          ),
          401: errorFor('Missing or invalid access token'),
          403: errorFor('Caller lacks disbursements.delete', {
            success: false,
            error: 'You do not have permission to delete disbursements',
            code: 'FORBIDDEN',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { required_permissions: ['disbursements.delete'] },
          }),
          404: errorFor('Not found', {
            success: false,
            error: `Disbursement ${DISBURSEMENT_ID_EXAMPLE} was not found`,
            code: 'NOT_FOUND',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { id: DISBURSEMENT_ID_EXAMPLE },
          }),
          409: errorFor('Only PENDING disbursements can be deleted', {
            success: false,
            error: 'Only a PENDING disbursement can be deleted, this one is APPROVED',
            code: 'DISBURSEMENT_NOT_PENDING',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { id: DISBURSEMENT_ID_EXAMPLE, current_status: 'APPROVED' },
          }),
        },
      },
    },
    '/disbursements/{id}/status': {
      parameters: [
        {
          name: 'id',
          in: 'path',
          required: true,
          schema: { type: 'string', format: 'uuid', example: DISBURSEMENT_ID_EXAMPLE },
        },
      ],
      patch: {
        tags: ['Disbursements'],
        summary: 'Approve or reject a disbursement',
        description:
          'Requires `disbursements.update_status`. Concurrency-safe: a concurrent ' +
          'finalization returns 409 with `DISBURSEMENT_ALREADY_FINALIZED`.',
        parameters: commonHeaders,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: { type: 'string', enum: ['APPROVED', 'REJECTED'], example: 'APPROVED' },
                  note: {
                    type: 'string',
                    maxLength: 500,
                    nullable: true,
                    example: 'Sudah diverifikasi',
                  },
                },
              },
              example: { status: 'APPROVED', note: 'Sudah diverifikasi' },
            },
          },
        },
        responses: {
          200: jsonResponse(
            'Status changed',
            successData({ $ref: '#/components/schemas/Disbursement' }, updateStatusExample),
            updateStatusExample,
          ),
          401: errorFor('Missing or invalid access token'),
          403: errorFor('Caller lacks disbursements.update_status', {
            success: false,
            error: 'You do not have permission to update disbursement status',
            code: 'FORBIDDEN',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { required_permissions: ['disbursements.update_status'] },
          }),
          404: errorFor('Not found', {
            success: false,
            error: `Disbursement ${DISBURSEMENT_ID_EXAMPLE} was not found`,
            code: 'NOT_FOUND',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { id: DISBURSEMENT_ID_EXAMPLE },
          }),
          409: errorFor('Already APPROVED or REJECTED, including by a concurrent request', {
            success: false,
            error: 'This disbursement is already APPROVED and can no longer be changed',
            code: 'DISBURSEMENT_ALREADY_FINALIZED',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { current_status: 'APPROVED', requested_status: 'REJECTED' },
          }),
          422: errorFor('Validation failed', {
            success: false,
            error: 'Request validation failed',
            code: 'VALIDATION_ERROR',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { status: ['Invalid enum value. Expected APPROVED | REJECTED'] },
          }),
        },
      },
    },
    '/audit-logs': {
      get: {
        tags: ['Audit Logs'],
        summary: 'Read the audit trail',
        description: 'Requires `audit_logs.read`.',
        parameters: [
          ...commonHeaders,
          ...paginationParams,
          {
            name: 'entity_id',
            in: 'query',
            schema: { type: 'string', format: 'uuid', example: DISBURSEMENT_ID_EXAMPLE },
            description: 'Filter by disbursement id (or other entity id)',
          },
          {
            name: 'action',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['created', 'status_changed', 'deleted'],
            },
            example: 'status_changed',
          },
          {
            name: 'date_from',
            in: 'query',
            schema: { type: 'string', format: 'date' },
            description: 'Inclusive lower bound on `created_at` (UTC, `YYYY-MM-DD`)',
            example: '2026-08-01',
          },
          {
            name: 'date_to',
            in: 'query',
            schema: { type: 'string', format: 'date' },
            description: 'Inclusive upper bound on `created_at` (UTC, `YYYY-MM-DD`)',
            example: '2026-08-08',
          },
        ],
        responses: {
          200: jsonResponse(
            'Paginated audit log',
            successDataWithMeta({ $ref: '#/components/schemas/AuditLog' }, listAuditLogsExample),
            listAuditLogsExample,
          ),
          401: errorFor('Missing or invalid access token'),
          403: errorFor('Caller lacks audit_logs.read', {
            success: false,
            error: 'You do not have permission to view audit logs',
            code: 'FORBIDDEN',
            request_id: '550e8400-e29b-41d4-a716-446655440000',
            details: { required_permissions: ['audit_logs.read'] },
          }),
          422: errorFor('Invalid query parameters'),
        },
      },
    },
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Liveness and dependency connectivity',
        description:
          'Public probe. Returns 200 when Postgres and Redis are reachable, otherwise 503 so ' +
          'orchestrators can pull the instance out of rotation.',
        security: [],
        parameters: commonHeaders,
        responses: {
          200: jsonResponse(
            'Dependencies reachable',
            successData({ $ref: '#/components/schemas/HealthReport' }, healthOkExample),
            healthOkExample,
          ),
          503: jsonResponse(
            'Database or Redis unreachable',
            {
              type: 'object',
              required: ['success', 'data'],
              properties: {
                success: { type: 'boolean', example: false },
                data: { $ref: '#/components/schemas/HealthReport' },
              },
              example: healthDownExample,
            },
            healthDownExample,
          ),
        },
      },
    },
  },
};
