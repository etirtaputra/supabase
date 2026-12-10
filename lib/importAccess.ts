/**
 * Who may send documents to MIRA and review her drafts (owner, 2026-12-10:
 * "Only buy_admin and admin can use the import page. Sales must never see
 * supplier names. Do not show import drafts or source files to the sales role.").
 *
 * ICAPROC has no role named "admin": the owner role is the admin. The same two
 * roles are written into the database function can_import_documents()
 * (migrations/inbox_mira_import.sql) — lib/importAccess.test.ts checks the two agree.
 */
import type { UserRole } from '../constants/roles.ts';

export const IMPORT_ROLES: readonly UserRole[] = ['owner', 'buy_admin'];

export function canImport(role: string | null | undefined): boolean {
  return !!role && (IMPORT_ROLES as readonly string[]).includes(role);
}
