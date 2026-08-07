-- Dummy seed for local/demo use only.
-- Wipes all application tables, then inserts sample rows that satisfy FK/check constraints.
-- Includes RBAC (roles, permissions, role_permissions, user_roles) per Coding Test §2.1.
--
-- Run (after migrate):
--   npm run db:seed
--   # or force reload: SEED_DUMMY=true npm run db:seed
--   psql "postgres://postgres:postgres@localhost:5432/disbursement" -f database/script/seed_dummy.sql
-- Or via Docker:
--   docker compose exec -T postgres psql -U postgres -d disbursement < database/script/seed_dummy.sql
--
-- Login credentials after seed (spec §2.1):
--   superadmin / superadmin123  → full access (delete + audit)
--   admin      / admin123       → create/read + update status
--   admin2     / admin123       → create/read + update status (same as admin)
--   operator   / operator123    → create/read only

BEGIN;

TRUNCATE
  refresh_tokens,
  idempotency_keys,
  audit_logs,
  disbursements,
  user_roles,
  role_permissions,
  permissions,
  roles,
  users
  RESTART IDENTITY CASCADE;

-- ---------------------------------------------------------------------------
-- users (fixed UUIDs for stable FKs)
-- password_hash = bcrypt(password, rounds=10)
-- ---------------------------------------------------------------------------
-- Spec seed users (Coding Test §2.1):
--   superadmin / superadmin123 / superadmin
--   admin      / admin123      / admin
--   admin2     / admin123      / admin
--   operator   / operator123   / operator
INSERT INTO users (id, username, password_hash, role, is_active, created_at, updated_at)
VALUES
  (
    '11111111-1111-1111-1111-111111111111',
    'superadmin',
    '$2a$10$rhavfQxOp8U5.GWaEtLlfeuDNEqAc../jBPz3.69A1XNrZLQxMtZm',
    'superadmin',
    true,
    now() - interval '30 days',
    now() - interval '1 day'
  ),
  (
    '22222222-2222-2222-2222-222222222222',
    'admin',
    '$2a$10$m3kwWGndvEwCJrXXv2z6AO8CrLeAzXr3l8kKwFjybnzLQI5dua4jq',
    'admin',
    true,
    now() - interval '30 days',
    now() - interval '1 day'
  ),
  (
    '22222222-2222-2222-2222-222222222223',
    'admin2',
    '$2a$10$m3kwWGndvEwCJrXXv2z6AO8CrLeAzXr3l8kKwFjybnzLQI5dua4jq',
    'admin',
    true,
    now() - interval '30 days',
    now() - interval '1 day'
  ),
  (
    '33333333-3333-3333-3333-333333333333',
    'operator',
    '$2a$10$ZzyM2KvHA10o7cXkNEgiKuyzjnO4cTM94EFMVDxc0vAodAbmF4YtS',
    'operator',
    true,
    now() - interval '30 days',
    now() - interval '1 day'
  );

-- ---------------------------------------------------------------------------
-- RBAC — permissions (Coding Test §2.1 role matrix as resource.action codes)
--   operator   : create + read disbursement
--   admin      : operator + update status
--   superadmin : admin + delete disbursement + read audit log
-- ---------------------------------------------------------------------------
INSERT INTO permissions (id, name, code, resource, action, description, created_at, updated_at)
VALUES
  (
    'a0000001-0000-0000-0000-000000000001',
    'Read disbursements',
    'disbursements.read',
    'disbursements',
    'read',
    'List and view disbursement records',
    now() - interval '30 days',
    now() - interval '30 days'
  ),
  (
    'a0000001-0000-0000-0000-000000000002',
    'Create disbursements',
    'disbursements.create',
    'disbursements',
    'create',
    'Create single or batch disbursements',
    now() - interval '30 days',
    now() - interval '30 days'
  ),
  (
    'a0000001-0000-0000-0000-000000000003',
    'Update disbursement status',
    'disbursements.update_status',
    'disbursements',
    'update_status',
    'Approve or reject pending disbursements',
    now() - interval '30 days',
    now() - interval '30 days'
  ),
  (
    'a0000001-0000-0000-0000-000000000004',
    'Delete disbursements',
    'disbursements.delete',
    'disbursements',
    'delete',
    'Soft-delete pending disbursements',
    now() - interval '30 days',
    now() - interval '30 days'
  ),
  (
    'a0000001-0000-0000-0000-000000000005',
    'Read audit logs',
    'audit_logs.read',
    'audit_logs',
    'read',
    'List audit trail entries',
    now() - interval '30 days',
    now() - interval '30 days'
  );

-- ---------------------------------------------------------------------------
-- RBAC — roles
-- ---------------------------------------------------------------------------
INSERT INTO roles (id, name, code, description, is_system_role, is_active, created_at, updated_at)
VALUES
  (
    'b0000001-0000-0000-0000-000000000001',
    'Operator',
    'operator',
    'Can create and view disbursements only',
    true,
    true,
    now() - interval '30 days',
    now() - interval '30 days'
  ),
  (
    'b0000001-0000-0000-0000-000000000002',
    'Admin',
    'admin',
    'Operator access plus change disbursement status',
    true,
    true,
    now() - interval '30 days',
    now() - interval '30 days'
  ),
  (
    'b0000001-0000-0000-0000-000000000003',
    'Superadmin',
    'superadmin',
    'Admin access plus soft-delete and read audit logs',
    true,
    true,
    now() - interval '30 days',
    now() - interval '30 days'
  );

-- ---------------------------------------------------------------------------
-- RBAC — role_permissions (matrix dari spec §2.1)
-- ---------------------------------------------------------------------------
INSERT INTO role_permissions (id, role_id, permission_id, created_at, updated_at)
VALUES
  -- operator: disbursements.read + disbursements.create
  ('c0000001-0000-0000-0000-000000000001', 'b0000001-0000-0000-0000-000000000001', 'a0000001-0000-0000-0000-000000000001', now() - interval '30 days', now() - interval '30 days'),
  ('c0000001-0000-0000-0000-000000000002', 'b0000001-0000-0000-0000-000000000001', 'a0000001-0000-0000-0000-000000000002', now() - interval '30 days', now() - interval '30 days'),
  -- admin: operator + disbursements.update_status
  ('c0000001-0000-0000-0000-000000000003', 'b0000001-0000-0000-0000-000000000002', 'a0000001-0000-0000-0000-000000000001', now() - interval '30 days', now() - interval '30 days'),
  ('c0000001-0000-0000-0000-000000000004', 'b0000001-0000-0000-0000-000000000002', 'a0000001-0000-0000-0000-000000000002', now() - interval '30 days', now() - interval '30 days'),
  ('c0000001-0000-0000-0000-000000000005', 'b0000001-0000-0000-0000-000000000002', 'a0000001-0000-0000-0000-000000000003', now() - interval '30 days', now() - interval '30 days'),
  -- superadmin: admin + disbursements.delete + audit_logs.read
  ('c0000001-0000-0000-0000-000000000006', 'b0000001-0000-0000-0000-000000000003', 'a0000001-0000-0000-0000-000000000001', now() - interval '30 days', now() - interval '30 days'),
  ('c0000001-0000-0000-0000-000000000007', 'b0000001-0000-0000-0000-000000000003', 'a0000001-0000-0000-0000-000000000002', now() - interval '30 days', now() - interval '30 days'),
  ('c0000001-0000-0000-0000-000000000008', 'b0000001-0000-0000-0000-000000000003', 'a0000001-0000-0000-0000-000000000003', now() - interval '30 days', now() - interval '30 days'),
  ('c0000001-0000-0000-0000-000000000009', 'b0000001-0000-0000-0000-000000000003', 'a0000001-0000-0000-0000-000000000004', now() - interval '30 days', now() - interval '30 days'),
  ('c0000001-0000-0000-0000-00000000000a', 'b0000001-0000-0000-0000-000000000003', 'a0000001-0000-0000-0000-000000000005', now() - interval '30 days', now() - interval '30 days');

-- ---------------------------------------------------------------------------
-- RBAC — user_roles (assign role ke 4 seed user)
-- ---------------------------------------------------------------------------
INSERT INTO user_roles (id, user_id, role_id, assigned_by, assigned_at, expires_at, is_active, created_at, updated_at)
VALUES
  (
    'd0000001-0000-0000-0000-000000000001',
    '11111111-1111-1111-1111-111111111111', -- superadmin
    'b0000001-0000-0000-0000-000000000003', -- role superadmin
    NULL,
    now() - interval '30 days',
    NULL,
    true,
    now() - interval '30 days',
    now() - interval '30 days'
  ),
  (
    'd0000001-0000-0000-0000-000000000002',
    '22222222-2222-2222-2222-222222222222', -- admin
    'b0000001-0000-0000-0000-000000000002', -- role admin
    '11111111-1111-1111-1111-111111111111',
    now() - interval '30 days',
    NULL,
    true,
    now() - interval '30 days',
    now() - interval '30 days'
  ),
  (
    'd0000001-0000-0000-0000-000000000004',
    '22222222-2222-2222-2222-222222222223', -- admin2
    'b0000001-0000-0000-0000-000000000002', -- role admin (sama dengan admin)
    '11111111-1111-1111-1111-111111111111',
    now() - interval '30 days',
    NULL,
    true,
    now() - interval '30 days',
    now() - interval '30 days'
  ),
  (
    'd0000001-0000-0000-0000-000000000003',
    '33333333-3333-3333-3333-333333333333', -- operator
    'b0000001-0000-0000-0000-000000000001', -- role operator
    '11111111-1111-1111-1111-111111111111',
    now() - interval '30 days',
    NULL,
    true,
    now() - interval '30 days',
    now() - interval '30 days'
  );

-- ---------------------------------------------------------------------------
-- refresh_tokens (SHA-256 hex digests — plaintext never stored)
-- ---------------------------------------------------------------------------
INSERT INTO refresh_tokens (
  id,
  user_id,
  token_hash,
  family_id,
  replaced_by,
  user_agent,
  ip,
  revoked_at,
  revoked_reason,
  expires_at,
  created_at
)
VALUES
  -- operator: rotated chain (old → new)
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
    '33333333-3333-3333-3333-333333333333',
    'a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff01',
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2',
    'Mozilla/5.0 (seed)',
    '127.0.0.1',
    now() - interval '2 hours',
    'rotated',
    now() + interval '7 days',
    now() - interval '1 day'
  ),
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2',
    '33333333-3333-3333-3333-333333333333',
    'a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff02',
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    NULL,
    'Mozilla/5.0 (seed)',
    '127.0.0.1',
    NULL,
    NULL,
    now() + interval '7 days',
    now() - interval '2 hours'
  ),
  -- admin: active session
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3',
    '22222222-2222-2222-2222-222222222222',
    'a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff03',
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2',
    NULL,
    'curl/8.0',
    '10.0.0.5',
    NULL,
    NULL,
    now() + interval '7 days',
    now() - interval '3 hours'
  ),
  -- superadmin: revoked (logout)
  (
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4',
    '11111111-1111-1111-1111-111111111111',
    'a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff04',
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3',
    NULL,
    'PostmanRuntime/7.0',
    '192.168.1.10',
    now() - interval '1 day',
    'logout',
    now() + interval '6 days',
    now() - interval '2 days'
  );

-- ---------------------------------------------------------------------------
-- disbursements
-- PENDING  => approved_by IS NULL
-- APPROVED/REJECTED => approved_by IS NOT NULL
-- amount >= 10000; admin_fee 2500 (<5jt) or 5000 (>=5jt)
-- ids are spelled out (instead of letting gen_random_uuid() pick them) so the
-- audit_logs and idempotency_keys rows below can point at the same records.
-- ---------------------------------------------------------------------------
INSERT INTO disbursements (
  id,
  recipient_name,
  account_number,
  bank_code,
  amount,
  admin_fee,
  note,
  status,
  status_note,
  created_by,
  approved_by,
  version,
  created_at,
  updated_at,
  deleted_at
)
VALUES
  -- PENDING (below threshold)
  (
    'd5b00001-0000-4000-8000-000000000001',
    'Budi Santoso',
    '1234567890',
    'BCA',
    150000,
    2500,
    'Gaji freelance Maret',
    'PENDING',
    NULL,
    '33333333-3333-3333-3333-333333333333',
    NULL,
    1,
    now() - interval '5 days',
    now() - interval '5 days',
    NULL
  ),
  -- PENDING (above threshold)
  (
    'd5b00002-0000-4000-8000-000000000002',
    'Siti Aminah',
    '9876543210',
    'BNI',
    7500000,
    5000,
    'Pembayaran vendor Q1',
    'PENDING',
    NULL,
    '33333333-3333-3333-3333-333333333333',
    NULL,
    1,
    now() - interval '4 days',
    now() - interval '4 days',
    NULL
  ),
  -- APPROVED by admin
  (
    'd5b00003-0000-4000-8000-000000000003',
    'Andi Wijaya',
    '1122334455',
    'MANDIRI',
    500000,
    2500,
    'Reimburse travel',
    'APPROVED',
    'Disetujui setelah verifikasi rekening',
    '33333333-3333-3333-3333-333333333333',
    '22222222-2222-2222-2222-222222222222',
    2,
    now() - interval '10 days',
    now() - interval '9 days',
    NULL
  ),
  -- APPROVED by superadmin (large amount)
  (
    'd5b00004-0000-4000-8000-000000000004',
    'PT Maju Jaya',
    '5566778899',
    'BCA',
    12000000,
    5000,
    'Invoice INV-2026-041',
    'APPROVED',
    'Batch settlement',
    '33333333-3333-3333-3333-333333333333',
    '11111111-1111-1111-1111-111111111111',
    2,
    now() - interval '8 days',
    now() - interval '7 days',
    NULL
  ),
  -- REJECTED by admin
  (
    'd5b00005-0000-4000-8000-000000000005',
    'Rina Kartika',
    '6677889900',
    'BNI',
    250000,
    2500,
    'Refund pelanggan',
    'REJECTED',
    'Nomor rekening tidak cocok dengan nama',
    '33333333-3333-3333-3333-333333333333',
    '22222222-2222-2222-2222-222222222222',
    2,
    now() - interval '6 days',
    now() - interval '5 days',
    NULL
  ),
  -- PENDING (min amount)
  (
    'd5b00006-0000-4000-8000-000000000006',
    'Dewi Lestari',
    '3344556677',
    'BRI',
    10000,
    2500,
    'Test transfer kecil',
    'PENDING',
    NULL,
    '22222222-2222-2222-2222-222222222222',
    NULL,
    1,
    now() - interval '2 days',
    now() - interval '2 days',
    NULL
  ),
  -- APPROVED
  (
    'd5b00007-0000-4000-8000-000000000007',
    'Hendra Gunawan',
    '7788990011',
    'BCA',
    1000000,
    2500,
    'Bonus tahunan',
    'APPROVED',
    NULL,
    '33333333-3333-3333-3333-333333333333',
    '22222222-2222-2222-2222-222222222222',
    2,
    now() - interval '12 days',
    now() - interval '11 days',
    NULL
  ),
  -- REJECTED by superadmin
  (
    'd5b00008-0000-4000-8000-000000000008',
    'CV Sejahtera',
    '4455667788',
    'MANDIRI',
    3500000,
    2500,
    'Down payment proyek',
    'REJECTED',
    'Dokumen pendukung tidak lengkap',
    '33333333-3333-3333-3333-333333333333',
    '11111111-1111-1111-1111-111111111111',
    2,
    now() - interval '3 days',
    now() - interval '2 days',
    NULL
  ),
  -- soft-deleted PENDING
  (
    'd5b00009-0000-4000-8000-000000000009',
    'Agus Pratama',
    '9988776655',
    'BCA',
    175000,
    2500,
    'Dibatalkan oleh operator',
    'PENDING',
    NULL,
    '33333333-3333-3333-3333-333333333333',
    NULL,
    1,
    now() - interval '15 days',
    now() - interval '14 days',
    now() - interval '14 days'
  ),
  -- PENDING recent
  (
    'd5b00010-0000-4000-8000-000000000010',
    'Maya Sari',
    '2211334455',
    'BNI',
    4250000,
    2500,
    'Pembayaran konsultan',
    'PENDING',
    NULL,
    '33333333-3333-3333-3333-333333333333',
    NULL,
    1,
    now() - interval '6 hours',
    now() - interval '6 hours',
    NULL
  );

-- ---------------------------------------------------------------------------
-- idempotency_keys
-- ---------------------------------------------------------------------------
INSERT INTO idempotency_keys (
  id,
  key,
  user_id,
  endpoint,
  request_hash,
  state,
  response_status,
  response_body,
  expires_at,
  created_at,
  completed_at
)
VALUES
  (
    'cccccccc-cccc-cccc-cccc-ccccccccccc1',
    'idem-op-create-001',
    '33333333-3333-3333-3333-333333333333',
    'POST /disbursements',
    '1111222233334444555566667777888899990000aaaabbbbccccddddeeeeffff',
    'completed',
    201,
    '{"id":"d5b00001-0000-4000-8000-000000000001","status":"PENDING"}'::jsonb,
    now() + interval '24 hours',
    now() - interval '5 days',
    now() - interval '5 days'
  ),
  (
    'cccccccc-cccc-cccc-cccc-ccccccccccc2',
    'idem-op-create-002',
    '33333333-3333-3333-3333-333333333333',
    'POST /disbursements',
    '2222333344445555666677778888999900001111aaaabbbbccccddddeeeeffff',
    'completed',
    201,
    '{"id":"d5b00003-0000-4000-8000-000000000003","status":"PENDING"}'::jsonb,
    now() + interval '20 hours',
    now() - interval '10 days',
    now() - interval '10 days'
  ),
  (
    'cccccccc-cccc-cccc-cccc-ccccccccccc3',
    'idem-op-inprogress-001',
    '33333333-3333-3333-3333-333333333333',
    'POST /disbursements',
    '3333444455556666777788889999000011112222aaaabbbbccccddddeeeeffff',
    'in_progress',
    NULL,
    NULL,
    now() + interval '23 hours',
    now() - interval '30 seconds',
    NULL
  ),
  (
    'cccccccc-cccc-cccc-cccc-ccccccccccc4',
    'idem-admin-create-001',
    '22222222-2222-2222-2222-222222222222',
    'POST /disbursements',
    '4444555566667777888899990000111122223333aaaabbbbccccddddeeeeffff',
    'completed',
    201,
    '{"id":"d5b00006-0000-4000-8000-000000000006","status":"PENDING"}'::jsonb,
    now() + interval '18 hours',
    now() - interval '2 days',
    now() - interval '2 days'
  );

-- ---------------------------------------------------------------------------
-- audit_logs (no FK to disbursements — trail must survive independently)
-- ---------------------------------------------------------------------------
INSERT INTO audit_logs (
  entity_type,
  entity_id,
  action,
  actor_id,
  actor,
  before,
  after,
  request_id,
  created_at
)
VALUES
  (
    'disbursement',
    'd5b00001-0000-4000-8000-000000000001',
    'created',
    '33333333-3333-3333-3333-333333333333',
    'operator',
    NULL,
    '{"id":"d5b00001-0000-4000-8000-000000000001","recipient_name":"Budi Santoso","amount":150000,"status":"PENDING"}'::jsonb,
    'req-seed-0001',
    now() - interval '5 days'
  ),
  (
    'disbursement',
    'd5b00003-0000-4000-8000-000000000003',
    'created',
    '33333333-3333-3333-3333-333333333333',
    'operator',
    NULL,
    '{"id":"d5b00003-0000-4000-8000-000000000003","recipient_name":"Andi Wijaya","amount":500000,"status":"PENDING"}'::jsonb,
    'req-seed-0002',
    now() - interval '10 days'
  ),
  (
    'disbursement',
    'd5b00003-0000-4000-8000-000000000003',
    'status_changed',
    '22222222-2222-2222-2222-222222222222',
    'admin',
    '{"id":"d5b00003-0000-4000-8000-000000000003","status":"PENDING"}'::jsonb,
    '{"id":"d5b00003-0000-4000-8000-000000000003","status":"APPROVED","status_note":"Disetujui setelah verifikasi rekening"}'::jsonb,
    'req-seed-0003',
    now() - interval '9 days'
  ),
  (
    'disbursement',
    'd5b00005-0000-4000-8000-000000000005',
    'created',
    '33333333-3333-3333-3333-333333333333',
    'operator',
    NULL,
    '{"id":"d5b00005-0000-4000-8000-000000000005","recipient_name":"Rina Kartika","amount":250000,"status":"PENDING"}'::jsonb,
    'req-seed-0004',
    now() - interval '6 days'
  ),
  (
    'disbursement',
    'd5b00005-0000-4000-8000-000000000005',
    'status_changed',
    '22222222-2222-2222-2222-222222222222',
    'admin',
    '{"id":"d5b00005-0000-4000-8000-000000000005","status":"PENDING"}'::jsonb,
    '{"id":"d5b00005-0000-4000-8000-000000000005","status":"REJECTED","status_note":"Nomor rekening tidak cocok dengan nama"}'::jsonb,
    'req-seed-0005',
    now() - interval '5 days'
  ),
  (
    'disbursement',
    'd5b00004-0000-4000-8000-000000000004',
    'created',
    '33333333-3333-3333-3333-333333333333',
    'operator',
    NULL,
    '{"id":"d5b00004-0000-4000-8000-000000000004","recipient_name":"PT Maju Jaya","amount":12000000,"status":"PENDING"}'::jsonb,
    'req-seed-0006',
    now() - interval '8 days'
  ),
  (
    'disbursement',
    'd5b00004-0000-4000-8000-000000000004',
    'status_changed',
    '11111111-1111-1111-1111-111111111111',
    'superadmin',
    '{"id":"d5b00004-0000-4000-8000-000000000004","status":"PENDING"}'::jsonb,
    '{"id":"d5b00004-0000-4000-8000-000000000004","status":"APPROVED","status_note":"Batch settlement"}'::jsonb,
    'req-seed-0007',
    now() - interval '7 days'
  ),
  (
    'disbursement',
    'd5b00009-0000-4000-8000-000000000009',
    'created',
    '33333333-3333-3333-3333-333333333333',
    'operator',
    NULL,
    '{"id":"d5b00009-0000-4000-8000-000000000009","recipient_name":"Agus Pratama","amount":175000,"status":"PENDING"}'::jsonb,
    'req-seed-0008',
    now() - interval '15 days'
  ),
  (
    'disbursement',
    'd5b00009-0000-4000-8000-000000000009',
    'deleted',
    '11111111-1111-1111-1111-111111111111',
    'superadmin',
    '{"id":"d5b00009-0000-4000-8000-000000000009","status":"PENDING","deleted_at":null}'::jsonb,
    '{"id":"d5b00009-0000-4000-8000-000000000009","status":"PENDING","deleted_at":"soft-deleted"}'::jsonb,
    'req-seed-0009',
    now() - interval '14 days'
  );

COMMIT;
