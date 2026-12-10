/**
 * Who may use the review page and Ask MIRA (owner, 2026-12-10): owner and
 * buy_admin only; sales never. The rule lives in three places — the app
 * (lib/importAccess), every route and screen that uses it, and the database
 * (can_import_documents()) — and this checks they say the same.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canImport, IMPORT_ROLES } from './importAccess.ts';
import { ASSIGNABLE_ROLES, ROLE_PERMISSIONS } from '../constants/roles.ts';
import { canOpenPath } from '../constants/navigation.ts';

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

test('owner and buy_admin may import; every other role may not', () => {
  const allowed = [...ASSIGNABLE_ROLES, 'data_entry', 'finance'].filter((r) => canImport(r));
  assert.deepEqual(allowed.sort(), ['buy_admin', 'owner']);
  for (const r of ['sales', 'sell_admin', 'engineer', 'warehouse', 'aftersales', 'viewer', 'finance', 'data_entry', '', null, undefined]) assert.equal(canImport(r), false, String(r));
});

test('sales cannot open the Inbox at all', () => {
  assert.equal(canOpenPath(ROLE_PERMISSIONS.sales, '/inbox'), false);
});

test('the database function names the same two roles', () => {
  const sql = src('migrations/inbox_mira_import.sql');
  const fn = sql.match(/FUNCTION public\.can_import_documents\(\)[\s\S]*?role IN \(([^)]*)\)/);
  assert.ok(fn, 'can_import_documents() is defined');
  const roles = fn[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
  assert.deepEqual(roles, [...IMPORT_ROLES].sort());
});

test('MIRA rows, their files and the audit log are gated by it in the database', () => {
  const sql = src('migrations/inbox_mira_import.sql');
  assert.match(sql, /"inbox read"[\s\S]*?reader <> 'mira' OR public\.can_import_documents\(\)/);
  assert.match(sql, /"inbox files read"[\s\S]*?name NOT LIKE 'mira\/%' OR public\.can_import_documents\(\)/);
  assert.match(sql, /"inbox audit read"[\s\S]*?USING \(public\.can_import_documents\(\)\)/);
  assert.doesNotMatch(sql, /ON public\."43\.1_inbox_audit"\s+FOR (UPDATE|DELETE)/, 'the audit log is append-only');
  assert.doesNotMatch(sql, /GRANT[^;]*(UPDATE|DELETE)[^;]*"43\.1_inbox_audit" TO authenticated/);
});

test('the chat, its files and its drafts are gated by it in the database', () => {
  const sql = src('migrations/inbox_payments_mira_chat.sql');
  assert.match(sql, /"mira chat read"[\s\S]*?public\.can_import_documents\(\) AND \(created_by = auth\.uid\(\) OR public\.lib_is_owner\(\)\)/);
  assert.match(sql, /"mira chat add"[\s\S]*?public\.can_import_documents\(\) AND created_by = auth\.uid\(\)/);
  assert.doesNotMatch(sql, /ON public\."43\.2_mira_chat"\s+FOR (UPDATE|DELETE)/, 'the chat log is append-only');
  assert.doesNotMatch(sql, /GRANT[^;]*(UPDATE|DELETE)[^;]*"43\.2_mira_chat" TO authenticated/);
  assert.match(sql, /'mira-chat', 'mira-chat', false/, 'the chat bucket is private');
  assert.match(sql, /"mira chat files add"[\s\S]*?can_import_documents\(\)[\s\S]*?foldername\(name\)\)\[1\] = auth\.uid\(\)::text/);
  // A chat draft lives under mira/ in the inbox bucket: the 43.0 rules above keep it from everyone else.
  assert.match(src('lib/miraChatProcess.ts'), /mira\/chat\//);
  assert.match(src('lib/miraChatProcess.ts'), /reader: 'mira'/);
});

test('every route and screen of the import checks canImport before it acts', () => {
  const chat = src('app/api/inbox/mira/chat/route.ts');
  assert.match(chat, /if \(!canImport\(caller\.role\)\) throw new ChatInputError\(403/);
  for (const verb of ['GET', 'POST']) assert.match(chat, new RegExp(`export async function ${verb}[\\s\\S]*?await who\\(request\\)`), `${verb} asks who first`);
  assert.match(src('app/inbox/mira/page.tsx'), /!canOpenPath\(ROLE_PERMISSIONS\[profile\.role\], '\/inbox'\) \|\| !canImport\(profile\.role\)\)\) router\.replace\('\/unauthorized'\)/);
  const save = src('app/api/inbox/[id]/save/route.ts');
  assert.match(save, /if \(!canImport\(caller\.role\)\) return fail\(403/);
  assert.match(src('app/api/inbox/[id]/read/route.ts'), /row\.reader === 'mira' && !canImport\(caller\.role\)/);
  assert.match(src('app/inbox/[id]/page.tsx'), /!canOpenPath\(ROLE_PERMISSIONS\[profile\.role\], '\/inbox'\) \|\| !canImport\(profile\.role\)\)\) router\.replace\('\/unauthorized'\)/);
  assert.match(src('app/inbox/page.tsx'), /\{mayImport && <Link href="\/inbox\/mira"/);
  assert.match(src('app/inbox/page.tsx'), /\{mayImport && it\.status === 'proposed'[^}]*\(\s*<Link href=\{`\/inbox\/\$\{it\.item_id\}`\}/);
});

test('MIRA is called only from the server, with server env vars', () => {
  const client = src('lib/miraClient.ts');
  assert.match(client, /env\.MIRA_API_URL/);
  assert.match(client, /env\.MIRA_API_KEY/);
  for (const f of ['app/inbox/mira/page.tsx', 'app/inbox/[id]/page.tsx', 'app/inbox/page.tsx', 'lib/inboxClient.ts', 'components/inbox/PaymentReview.tsx']) {
    const s = src(f);
    assert.doesNotMatch(s, /MIRA_API|miraClient|NEXT_PUBLIC_MIRA/, `${f} must not reach MIRA directly`);
  }
  assert.doesNotMatch(client, /console\.(log|error|warn)/, 'the client logs nothing (the key never reaches a log)');
});
