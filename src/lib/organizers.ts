import { getDb } from "./db";

export interface OrganizerSummary {
  id: number;
  name: string;
  cpf: string | null;
  email: string;
  phone: string;
  hasPassword: boolean;
  created_at: string;
}

export async function listOrganizers(): Promise<OrganizerSummary[]> {
  const db = await getDb();
  const rows = await db.queryAll(
    `SELECT id, name, cpf, email, phone, password_hash, created_at
     FROM users
     WHERE role = 'ADMIN'
     ORDER BY id ASC`
  );

  return rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    cpf: r.cpf ? String(r.cpf) : null,
    email: String(r.email),
    phone: String(r.phone),
    hasPassword: String(r.password_hash ?? "").length > 0,
    created_at: String(r.created_at),
  }));
}

export async function hasConfiguredOrganizer(): Promise<boolean> {
  const db = await getDb();
  const row = await db.queryOne(
    "SELECT COUNT(*) AS count FROM users WHERE role = 'ADMIN' AND cpf IS NOT NULL"
  );
  return Number(row?.count ?? 0) > 0;
}
