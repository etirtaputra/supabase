/**
 * POST a PVsyst report (multipart `file`, PDF) → { report } for the BOM
 * calculator's cross-check (lib/bomCalc/pvsyst). Nothing is stored here: the
 * calculation keeps what the report says when the engineer saves it, and the
 * PDF stays on Drive. Owners and engineers only — the roles that open the BOM
 * calculator (canEditQuotes).
 */
import { NextResponse } from 'next/server';
import { callerFromRequest, AgentAuthError } from '@/lib/agentApi';
import { ReadFailure } from '@/lib/inboxRead';
import { readPvsyst } from '@/lib/pvsystRead';
import { ROLE_PERMISSIONS, type UserRole } from '@/constants/roles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX_BYTES = 25 * 1024 * 1024;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  let caller;
  try { caller = await callerFromRequest(request); }
  catch (e) { return e instanceof AgentAuthError ? fail(e.status, e.message) : fail(500, 'Sign-in check failed'); }
  if (!ROLE_PERMISSIONS[caller.role as UserRole]?.canEditQuotes) return fail(403, 'Only owners and engineers can read PVsyst reports into a calculation.');

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return fail(400, 'Send the report as `file` (multipart form).');
  if ((file.type || '').toLowerCase() !== 'application/pdf') return fail(415, 'A PVsyst report PDF only.');
  if (file.size > MAX_BYTES) return fail(413, 'That file is over 25 MB.');

  try {
    const { report } = await readPvsyst(new Uint8Array(await file.arrayBuffer()));
    return NextResponse.json({ report, fileName: file.name || 'PVsyst report.pdf' });
  } catch (e) {
    if (e instanceof ReadFailure) return fail(422, e.message);
    return fail(500, 'The report could not be read.');
  }
}
