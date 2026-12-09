import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const local = 'http://127.0.0.1:54321';
const container = 'supabase_db_coaching';
const email = 'musa.teacher@example.com';
const name = 'Musa Sir Local Teacher';
const admin = process.env.MUSA_LOCAL_ADMIN_KEY;
const anon = process.env.MUSA_LOCAL_ANON_KEY;
const jwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

if (process.env.MUSA_LOCAL_API_URL !== local || !jwt.test(admin ?? '') || !anon || anon.length > 4096) {
  console.error('[STOP] Local-only CLI credentials are absent or invalid. No DB action.');
  process.exit(1);
}

function db(sql) {
  // Fixed, exact LOCAL container and DB. No shell expansion, no remote DB URL.
  return execFileSync('docker', ['exec', container, 'psql', '-X', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-A', '-t', '-c', sql],
    { encoding: 'utf8', windowsHide: true, timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

async function api(endpoint, key, body, bearer = key, method = 'POST') {
  const response = await fetch(`${local}${endpoint}`, {
    method, headers: { 'apikey': key, 'Authorization': `Bearer ${bearer}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', cache: 'no-store',
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => null);
  return { status: response.status, data };
}

function ensureLocalSchema() {
  const check = db(`SELECT CASE WHEN to_regclass('public.profiles') IS NOT NULL
    AND to_regclass('public.audit_logs') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='profiles' AND column_name='account_status')
    AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='auth_user_student_profile' AND NOT tgisinternal)
    THEN 'READY' ELSE 'NOT_READY' END;`);
  if (check !== 'READY') throw new Error('Local schema missing required profiles/audit/trigger migration. No Auth user created.');
  const count = db(`SELECT count(*) FROM auth.users WHERE email='${email}';`);
  if (count !== '0') throw new Error(`Local Auth user ${email} already exists. Stopping without changing its credentials or role.`);
}

function promoteWithAudit(id) {
  if (!uuid.test(id)) throw new Error('Invalid Auth user UUID.');
  const sql = String.raw`BEGIN;
DO $musa$
DECLARE updated_count integer;
BEGIN
  UPDATE public.profiles
  SET role='teacher'::public.app_role,
      account_status='active'::public.account_status,
      full_name='Musa Sir Local Teacher',
      updated_at=now()
  WHERE id='{{UUID}}'::uuid
    AND role='student'::public.app_role
    AND account_status='pending'::public.account_status;
  GET DIAGNOSTICS updated_count = ROW_COUNT;
  IF updated_count <> 1 THEN RAISE EXCEPTION 'Exact pending profile not found for bootstrap'; END IF;
  INSERT INTO public.audit_logs (actor_id, action, entity_id, details)
  VALUES ('{{UUID}}'::uuid, 'LOCAL_TEACHER_BOOTSTRAP', '{{UUID}}'::uuid,
          jsonb_build_object('purpose','local development', 'source','CREATE_MUSA_LOCAL_TEACHER'));
END;
$musa$;
COMMIT;`.replaceAll('{{UUID}}', id);
  db(sql);
  const result = db(`SELECT role::text || ':' || account_status::text FROM public.profiles WHERE id='${id}'::uuid;`);
  if (result !== 'teacher:active') throw new Error('Profile did not verify as teacher:active.');
}

async function main() {
  ensureLocalSchema();
  const health = await fetch(`${local}/auth/v1/health`, { redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!health.ok) throw new Error('Local Auth health check failed. No account created.');

  // Cryptographic random password with required character classes. Never stored in a file or committed.
  const password = `Musa!7a_${randomBytes(24).toString('hex')}`;
  let createdId = null;
  let committed = false;
  try {
    const response = await api('/auth/v1/admin/users', admin,
      { email, password, email_confirm: true, user_metadata: { display_name: name } });
    if (![200, 201].includes(response.status) || !uuid.test(response.data?.id ?? '')) {
      throw new Error(`Local Auth admin user creation failed (HTTP ${response.status}).`);
    }
    createdId = response.data.id;
    promoteWithAudit(createdId);
    committed = true;

    const auth = await api('/auth/v1/token?grant_type=password', anon, { email, password });
    if (auth.status !== 200 || !jwt.test(auth.data?.access_token ?? '')) {
      throw new Error(`Local password sign-in verification failed (HTTP ${auth.status}).`);
    }
    const readback = await fetch(`${local}/auth/v1/user`, {
      headers: { apikey: anon, Authorization: `Bearer ${auth.data.access_token}` },
      redirect: 'error', signal: AbortSignal.timeout(8000), cache: 'no-store',
    });
    const me = await readback.json().catch(() => null);
    if (readback.status !== 200 || me?.id !== createdId) {
      throw new Error('Local signed-in Auth identity verification failed.');
    }
    console.log('\n[PASS] Local Auth account created and verified.');
    console.log('[PASS] DB profile teacher:active, audit log inserted.');
    console.log('[PASS] Password-based Supabase Auth login verified.');
    console.log(`\nEMAIL: ${email}\nPASSWORD: ${password}`);
    console.log('\n[SECURITY] Save your password privately. REDACT it before sharing terminal output.');
    console.log('[NEXT] Stop any running Next.js dev server, then run RUN_MUSA_LOCAL_PORTAL.ps1.');
  } catch (error) {
    if (createdId && !committed) {
      try {
        const cleanup = await api(`/auth/v1/admin/users/${createdId}`, admin, undefined, admin, 'DELETE');
        console.error([200, 204, 404].includes(cleanup.status) ? '[ROLLBACK] Incomplete local Auth user deleted.' : '[WARNING] Local Auth user cleanup could not be confirmed; inspect before retrying.');
      } catch { console.error('[WARNING] Local Auth user cleanup failed; inspect before retrying.'); }
    }
    if (committed) {
      console.error('[PARTIAL] Teacher account/profile is already provisioned. Do NOT rerun blindly.');
      console.error(`EMAIL: ${email}\nPASSWORD: ${password}`);
      console.error('[SECURITY] Do not share the password in logs.');
    }
    throw error;
  }
}

main().catch(e => {
  console.error(`[STOP] ${e?.message ?? 'Unknown local bootstrap failure'}`);
  process.exitCode = 1;
});
