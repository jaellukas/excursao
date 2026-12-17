import fs from "node:fs";
import path from "node:path";
import { neonConfig, Pool, PoolClient } from "@neondatabase/serverless";
import { hashPassword } from "./password";

export type UserRole = "PASSENGER" | "ADMIN";
export type AgeGroup = "ADULT" | "CHILD";
export type PaymentMethod = "PIX" | "CARD";
export type PaymentStatus = "PENDING" | "CONFIRMED" | "CANCELLED";
export type PaymentKind = "DEPOSIT" | "INSTALLMENT" | "FULL" | "CUSTOM";
export type TravelerPaymentStatus = "QUITADO" | "PARCIAL" | "PENDENTE";

export interface ExcursionSettings {
  id: number;
  title: string;
  destination: string;
  departure_date: string;
  return_date: string;
  departure_info: string;
  price_per_person_cents: number;
  min_deposit_cents: number;
  total_seats: number;
  boarding_points: string[];
  pix_key: string;
  pix_key_type: string;
  receiver_name: string;
  receiver_bank: string;
  payment_mode: "SIMULATION" | "DIRECT_PIX" | "MERCADOPAGO" | "ASAAS";
  mp_public_key: string;
  has_mp_access_token: boolean;
  mp_access_token_preview: string;
  has_mp_webhook_secret: boolean;
  updated_at: string;
}

export interface UserRecord {
  id: number;
  role: UserRole;
  name: string;
  cpf: string | null;
  email: string;
  phone: string;
  created_at: string;
}

export interface TravelerWithBalance {
  id: number;
  owner_user_id: number;
  owner_name: string;
  owner_email: string;
  owner_phone: string;
  is_titular: boolean;
  name: string;
  cpf: string | null;
  phone: string | null;
  age: number | null;
  age_group: AgeGroup;
  boarding_point: string;
  notes: string | null;
  total_due_cents: number;
  confirmed_paid_cents: number;
  pending_cents: number;
  remaining_cents: number;
  payment_status: TravelerPaymentStatus;
  is_withdrawn: boolean;
  withdrawn_at: string | null;
  created_at: string;
}

export interface PaymentItemDetail {
  id: number;
  payment_id: number;
  traveler_id: number;
  traveler_name: string;
  is_titular: boolean;
  amount_cents: number;
  payment_kind: PaymentKind;
}

export interface PaymentWithDetails {
  id: number;
  receipt_code: string;
  payer_user_id: number;
  payer_name: string;
  payer_email: string;
  payer_cpf: string | null;
  payer_phone: string;
  method: PaymentMethod;
  installments: number;
  total_amount_cents: number;
  status: PaymentStatus;
  provider: string;
  provider_ref: string | null;
  pix_copy_paste: string | null;
  card_last4: string | null;
  card_brand: string | null;
  notes: string | null;
  proof_data_url: string | null;
  proof_filename: string | null;
  passenger_marked_paid_at: string | null;
  confirmed_by_name: string | null;
  created_at: string;
  confirmed_at: string | null;
  items: PaymentItemDetail[];
}

export type SqlParam = null | number | string | boolean;

export interface DbClient {
  queryAll(
    sql: string,
    params?: SqlParam[]
  ): Promise<Record<string, unknown>[]>;
  queryOne(
    sql: string,
    params?: SqlParam[]
  ): Promise<Record<string, unknown> | undefined>;
  execute(sql: string, params?: SqlParam[]): Promise<void>;
}

const DATA_DIR =
  process.env.EXCURSAO_DATA_DIR || path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "excursao.db");

type SqliteDb = import("node:sqlite").DatabaseSync;

declare global {
  var __excursaoNeonPool: Pool | undefined;
  var __excursaoSqliteDb: SqliteDb | undefined;
  var __excursaoInitPromise: Promise<void> | undefined;
}

export function isNeonEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());
}

function getNeonPool(): Pool {
  if (!globalThis.__excursaoNeonPool) {
    neonConfig.poolQueryViaFetch = true;
    globalThis.__excursaoNeonPool = new Pool({
      connectionString: process.env.DATABASE_URL,
    });
  }
  return globalThis.__excursaoNeonPool;
}

function createPgClientAdapter(runner: {
  query: (
    text: string,
    values?: unknown[]
  ) => Promise<{ rows: Record<string, unknown>[] }>;
}): DbClient {
  return {
    async queryAll(sql: string, params: SqlParam[] = []) {
      const res = await runner.query(sql, params);
      return res.rows;
    },
    async queryOne(sql: string, params: SqlParam[] = []) {
      const res = await runner.query(sql, params);
      return res.rows[0];
    },
    async execute(sql: string, params: SqlParam[] = []) {
      await runner.query(sql, params);
    },
  };
}

function convertPgPlaceholdersToSqlite(sql: string): string {
  return sql.replace(/\$(\d+)/g, "?$1");
}

function createSqliteAdapter(sqliteDb: SqliteDb): DbClient {
  return {
    async queryAll(sql: string, params: SqlParam[] = []) {
      const mapped = convertPgPlaceholdersToSqlite(sql);
      const converted = params.map((p) =>
        typeof p === "boolean" ? (p ? 1 : 0) : p
      );
      return sqliteDb.prepare(mapped).all(...converted);
    },
    async queryOne(sql: string, params: SqlParam[] = []) {
      const mapped = convertPgPlaceholdersToSqlite(sql);
      const converted = params.map((p) =>
        typeof p === "boolean" ? (p ? 1 : 0) : p
      );
      return sqliteDb.prepare(mapped).get(...converted);
    },
    async execute(sql: string, params: SqlParam[] = []) {
      const mapped = convertPgPlaceholdersToSqlite(sql);
      const converted = params.map((p) =>
        typeof p === "boolean" ? (p ? 1 : 0) : p
      );
      sqliteDb.prepare(mapped).run(...converted);
    },
  };
}

async function getSqliteDb(): Promise<SqliteDb> {
  if (!globalThis.__excursaoSqliteDb) {
    if (!fs.existsSync(/*turbopackIgnore: true*/ DATA_DIR)) {
      fs.mkdirSync(/*turbopackIgnore: true*/ DATA_DIR, { recursive: true });
    }
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(DB_PATH);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
    `);
    globalThis.__excursaoSqliteDb = db;
  }
  return globalThis.__excursaoSqliteDb;
}

async function seedDefaults(client: DbClient): Promise<void> {
  const existingSettings = await client.queryOne(
    "SELECT id FROM excursion_settings WHERE id = 1"
  );
  if (!existingSettings) {
    const now = new Date().toISOString();
    const defaultPoints = JSON.stringify([
      "Terminal Rodoviário Central - 06:00",
      "Estação Metrô Sul - 06:30",
      "Posto Trevo da Rodovia - 07:00",
    ]);
    await client.execute(
      `INSERT INTO excursion_settings (
        id, title, destination, departure_date, return_date, departure_info,
        price_per_person_cents, min_deposit_cents, total_seats, boarding_points_json,
        pix_key, pix_key_type, receiver_name, receiver_bank, payment_mode, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      ON CONFLICT (id) DO NOTHING`,
      [
        1,
        "Excursão Praia & Sol 2027",
        "Arraial do Cabo - RJ",
        "2027-01-22",
        "2027-01-25",
        "Ônibus Executivo Leito Turismo, hospedagem com café da manhã e passeio de barco incluso.",
        48000,
        15000,
        46,
        defaultPoints,
        "pagamentos@suaexcursao.com.br",
        "Email",
        "Organizador ExcursãoPay",
        "Banco do Organizador",
        "SIMULATION",
        now,
      ]
    );
  }

  const existingAdmin = await client.queryOne(
    "SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1"
  );
  if (!existingAdmin) {
    const now = new Date().toISOString();
    await client.execute(
      `INSERT INTO users (role, name, cpf, email, phone, password_hash, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (email) DO NOTHING`,
      [
        "ADMIN",
        "Organizador (Admin)",
        null,
        "admin@excursao.com",
        "11999990000",
        hashPassword("admin123"),
        now,
      ]
    );
  }
}

async function initializePostgresSchema(pool: Pool): Promise<void> {
  const client = createPgClientAdapter(pool);
  const statements = [
    `CREATE TABLE IF NOT EXISTS excursion_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      title TEXT NOT NULL,
      destination TEXT NOT NULL,
      departure_date TEXT NOT NULL,
      return_date TEXT NOT NULL,
      departure_info TEXT NOT NULL,
      price_per_person_cents INTEGER NOT NULL,
      min_deposit_cents INTEGER NOT NULL,
      total_seats INTEGER NOT NULL,
      boarding_points_json TEXT NOT NULL,
      pix_key TEXT NOT NULL,
      pix_key_type TEXT NOT NULL,
      receiver_name TEXT NOT NULL,
      receiver_bank TEXT NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'SIMULATION',
      mp_public_key TEXT NOT NULL DEFAULT '',
      mp_access_token TEXT NOT NULL DEFAULT '',
      mp_webhook_secret TEXT NOT NULL DEFAULT '',
      session_secret TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    )`,
    `ALTER TABLE excursion_settings ADD COLUMN IF NOT EXISTS mp_public_key TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE excursion_settings ADD COLUMN IF NOT EXISTS mp_access_token TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE excursion_settings ADD COLUMN IF NOT EXISTS mp_webhook_secret TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE excursion_settings ADD COLUMN IF NOT EXISTS session_secret TEXT NOT NULL DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      role TEXT NOT NULL CHECK (role IN ('PASSENGER', 'ADMIN')),
      name TEXT NOT NULL,
      cpf TEXT UNIQUE,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS travelers (
      id SERIAL PRIMARY KEY,
      owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_titular INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL,
      cpf TEXT,
      phone TEXT,
      age INTEGER,
      age_group TEXT NOT NULL DEFAULT 'ADULT' CHECK (age_group IN ('ADULT', 'CHILD')),
      boarding_point TEXT NOT NULL,
      notes TEXT,
      total_due_cents INTEGER NOT NULL,
      is_withdrawn INTEGER NOT NULL DEFAULT 0,
      withdrawn_at TEXT,
      created_at TEXT NOT NULL
    )`,
    `ALTER TABLE travelers ADD COLUMN IF NOT EXISTS age INTEGER`,
    `ALTER TABLE travelers ADD COLUMN IF NOT EXISTS is_withdrawn INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE travelers ADD COLUMN IF NOT EXISTS withdrawn_at TEXT`,
    `CREATE TABLE IF NOT EXISTS payments (
      id SERIAL PRIMARY KEY,
      receipt_code TEXT NOT NULL UNIQUE,
      payer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      method TEXT NOT NULL CHECK (method IN ('PIX', 'CARD')),
      installments INTEGER NOT NULL DEFAULT 1,
      total_amount_cents INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'CANCELLED')),
      provider TEXT NOT NULL DEFAULT 'SIMULATION',
      provider_ref TEXT,
      pix_copy_paste TEXT,
      card_last4 TEXT,
      card_brand TEXT,
      notes TEXT,
      proof_data_url TEXT,
      proof_filename TEXT,
      passenger_marked_paid_at TEXT,
      confirmed_by_name TEXT,
      created_at TEXT NOT NULL,
      confirmed_at TEXT
    )`,
    `ALTER TABLE payments ADD COLUMN IF NOT EXISTS proof_data_url TEXT`,
    `ALTER TABLE payments ADD COLUMN IF NOT EXISTS proof_filename TEXT`,
    `ALTER TABLE payments ADD COLUMN IF NOT EXISTS passenger_marked_paid_at TEXT`,
    `ALTER TABLE payments ADD COLUMN IF NOT EXISTS confirmed_by_name TEXT`,
    `CREATE TABLE IF NOT EXISTS payment_items (
      id SERIAL PRIMARY KEY,
      payment_id INTEGER NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
      traveler_id INTEGER NOT NULL REFERENCES travelers(id) ON DELETE CASCADE,
      amount_cents INTEGER NOT NULL,
      payment_kind TEXT NOT NULL CHECK (payment_kind IN ('DEPOSIT', 'INSTALLMENT', 'FULL', 'CUSTOM'))
    )`,
    `CREATE INDEX IF NOT EXISTS idx_travelers_owner ON travelers(owner_user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_payments_payer ON payments(payer_user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status)`,
    `CREATE INDEX IF NOT EXISTS idx_payment_items_payment ON payment_items(payment_id)`,
    `CREATE INDEX IF NOT EXISTS idx_payment_items_traveler ON payment_items(traveler_id)`,
  ];

  for (const sql of statements) {
    await client.execute(sql);
  }
  await seedDefaults(client);
}

async function initializeSqliteSchema(sqliteDb: SqliteDb): Promise<void> {
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS excursion_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      title TEXT NOT NULL,
      destination TEXT NOT NULL,
      departure_date TEXT NOT NULL,
      return_date TEXT NOT NULL,
      departure_info TEXT NOT NULL,
      price_per_person_cents INTEGER NOT NULL,
      min_deposit_cents INTEGER NOT NULL,
      total_seats INTEGER NOT NULL,
      boarding_points_json TEXT NOT NULL,
      pix_key TEXT NOT NULL,
      pix_key_type TEXT NOT NULL,
      receiver_name TEXT NOT NULL,
      receiver_bank TEXT NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'SIMULATION',
      mp_public_key TEXT NOT NULL DEFAULT '',
      mp_access_token TEXT NOT NULL DEFAULT '',
      mp_webhook_secret TEXT NOT NULL DEFAULT '',
      session_secret TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL CHECK (role IN ('PASSENGER', 'ADMIN')),
      name TEXT NOT NULL,
      cpf TEXT UNIQUE,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS travelers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_titular INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL,
      cpf TEXT,
      phone TEXT,
      age INTEGER,
      age_group TEXT NOT NULL DEFAULT 'ADULT' CHECK (age_group IN ('ADULT', 'CHILD')),
      boarding_point TEXT NOT NULL,
      notes TEXT,
      total_due_cents INTEGER NOT NULL,
      is_withdrawn INTEGER NOT NULL DEFAULT 0,
      withdrawn_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_code TEXT NOT NULL UNIQUE,
      payer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      method TEXT NOT NULL CHECK (method IN ('PIX', 'CARD')),
      installments INTEGER NOT NULL DEFAULT 1,
      total_amount_cents INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'CANCELLED')),
      provider TEXT NOT NULL DEFAULT 'SIMULATION',
      provider_ref TEXT,
      pix_copy_paste TEXT,
      card_last4 TEXT,
      card_brand TEXT,
      notes TEXT,
      proof_data_url TEXT,
      proof_filename TEXT,
      passenger_marked_paid_at TEXT,
      confirmed_by_name TEXT,
      created_at TEXT NOT NULL,
      confirmed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS payment_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payment_id INTEGER NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
      traveler_id INTEGER NOT NULL REFERENCES travelers(id) ON DELETE CASCADE,
      amount_cents INTEGER NOT NULL,
      payment_kind TEXT NOT NULL CHECK (payment_kind IN ('DEPOSIT', 'INSTALLMENT', 'FULL', 'CUSTOM'))
    );

    CREATE INDEX IF NOT EXISTS idx_travelers_owner ON travelers(owner_user_id);
    CREATE INDEX IF NOT EXISTS idx_payments_payer ON payments(payer_user_id);
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
    CREATE INDEX IF NOT EXISTS idx_payment_items_payment ON payment_items(payment_id);
    CREATE INDEX IF NOT EXISTS idx_payment_items_traveler ON payment_items(traveler_id);
  `);

  const addMissing = (table: string, col: string, ddl: string) => {
    const cols = sqliteDb
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .map((c) => String(c.name));
    if (!cols.includes(col)) {
      sqliteDb.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
    }
  };
  addMissing(
    "excursion_settings",
    "mp_public_key",
    "mp_public_key TEXT NOT NULL DEFAULT ''"
  );
  addMissing(
    "excursion_settings",
    "mp_access_token",
    "mp_access_token TEXT NOT NULL DEFAULT ''"
  );
  addMissing(
    "excursion_settings",
    "mp_webhook_secret",
    "mp_webhook_secret TEXT NOT NULL DEFAULT ''"
  );
  addMissing(
    "excursion_settings",
    "session_secret",
    "session_secret TEXT NOT NULL DEFAULT ''"
  );
  addMissing("travelers", "age", "age INTEGER");
  addMissing(
    "travelers",
    "is_withdrawn",
    "is_withdrawn INTEGER NOT NULL DEFAULT 0"
  );
  addMissing("travelers", "withdrawn_at", "withdrawn_at TEXT");
  addMissing("payments", "proof_data_url", "proof_data_url TEXT");
  addMissing("payments", "proof_filename", "proof_filename TEXT");
  addMissing(
    "payments",
    "passenger_marked_paid_at",
    "passenger_marked_paid_at TEXT"
  );
  addMissing("payments", "confirmed_by_name", "confirmed_by_name TEXT");

  await seedDefaults(createSqliteAdapter(sqliteDb));
}

async function ensureInitialized(): Promise<void> {
  if (!globalThis.__excursaoInitPromise) {
    globalThis.__excursaoInitPromise = (async () => {
      if (isNeonEnabled()) {
        await initializePostgresSchema(getNeonPool());
      } else {
        const sqliteDb = await getSqliteDb();
        await initializeSqliteSchema(sqliteDb);
      }
    })().catch((err) => {
      globalThis.__excursaoInitPromise = undefined;
      throw err;
    });
  }
  await globalThis.__excursaoInitPromise;
}

export async function getDb(): Promise<DbClient> {
  await ensureInitialized();
  if (isNeonEnabled()) {
    return createPgClientAdapter(getNeonPool());
  }
  const sqliteDb = await getSqliteDb();
  return createSqliteAdapter(sqliteDb);
}

export async function withTransaction<T>(
  fn: (tx: DbClient) => Promise<T>
): Promise<T> {
  await ensureInitialized();

  if (isNeonEnabled()) {
    const client: PoolClient = await getNeonPool().connect();
    try {
      await client.query("BEGIN");
      const result = await fn(createPgClientAdapter(client));
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  const sqliteDb = await getSqliteDb();
  sqliteDb.exec("BEGIN IMMEDIATE");
  try {
    const result = await fn(createSqliteAdapter(sqliteDb));
    sqliteDb.exec("COMMIT");
    return result;
  } catch (err) {
    sqliteDb.exec("ROLLBACK");
    throw err;
  }
}

export async function getExcursionSettings(): Promise<ExcursionSettings> {
  const db = await getDb();
  const row = (await db.queryOne(
    "SELECT * FROM excursion_settings WHERE id = 1"
  )) as Record<string, unknown>;

  let boardingPoints: string[] = [];
  try {
    const parsed = JSON.parse(String(row.boarding_points_json || "[]"));
    if (Array.isArray(parsed)) {
      boardingPoints = parsed.map(String).filter(Boolean);
    }
  } catch {
    boardingPoints = [];
  }

  const effectiveAccessToken =
    process.env.MP_ACCESS_TOKEN || String(row.mp_access_token || "");
  const effectivePublicKey =
    process.env.NEXT_PUBLIC_MP_PUBLIC_KEY || String(row.mp_public_key || "");
  const effectiveWebhookSecret =
    process.env.MP_WEBHOOK_SECRET || String(row.mp_webhook_secret || "");

  const tokenPreview =
    effectiveAccessToken.length >= 10
      ? `${effectiveAccessToken.slice(0, 8)}••••${effectiveAccessToken.slice(-4)}`
      : effectiveAccessToken
        ? "Configurado"
        : "";

  return {
    id: Number(row.id),
    title: String(row.title),
    destination: String(row.destination),
    departure_date: String(row.departure_date),
    return_date: String(row.return_date),
    departure_info: String(row.departure_info),
    price_per_person_cents: Number(row.price_per_person_cents),
    min_deposit_cents: Number(row.min_deposit_cents),
    total_seats: Number(row.total_seats),
    boarding_points: boardingPoints,
    pix_key: String(row.pix_key),
    pix_key_type: String(row.pix_key_type),
    receiver_name: String(row.receiver_name),
    receiver_bank: String(row.receiver_bank),
    payment_mode: (process.env.PAYMENT_PROVIDER ||
      String(row.payment_mode)) as ExcursionSettings["payment_mode"],
    mp_public_key: effectivePublicKey,
    has_mp_access_token: effectiveAccessToken.length > 0,
    mp_access_token_preview: tokenPreview,
    has_mp_webhook_secret: effectiveWebhookSecret.length > 0,
    updated_at: String(row.updated_at),
  };
}

export async function getMercadoPagoSecrets(): Promise<{
  mode: ExcursionSettings["payment_mode"];
  publicKey: string;
  accessToken: string;
  webhookSecret: string;
}> {
  const db = await getDb();
  const row = (await db.queryOne(
    "SELECT payment_mode, mp_public_key, mp_access_token, mp_webhook_secret FROM excursion_settings WHERE id = 1"
  )) as Record<string, unknown>;

  return {
    mode: (process.env.PAYMENT_PROVIDER ||
      String(row.payment_mode)) as ExcursionSettings["payment_mode"],
    publicKey:
      process.env.NEXT_PUBLIC_MP_PUBLIC_KEY || String(row.mp_public_key || ""),
    accessToken:
      process.env.MP_ACCESS_TOKEN || String(row.mp_access_token || ""),
    webhookSecret:
      process.env.MP_WEBHOOK_SECRET || String(row.mp_webhook_secret || ""),
  };
}

export async function getTravelersWithBalances(filter?: {
  ownerUserId?: number;
}): Promise<TravelerWithBalance[]> {
  const db = await getDb();
  const whereClause =
    filter?.ownerUserId !== undefined ? "WHERE t.owner_user_id = $1" : "";
  const params: SqlParam[] =
    filter?.ownerUserId !== undefined ? [filter.ownerUserId] : [];

  const rows = await db.queryAll(
    `SELECT
      t.*,
      u.name AS owner_name,
      u.email AS owner_email,
      u.phone AS owner_phone,
      COALESCE(SUM(CASE WHEN p.status = 'CONFIRMED' THEN pi.amount_cents ELSE 0 END), 0) AS confirmed_paid_cents,
      COALESCE(SUM(CASE WHEN p.status = 'PENDING' THEN pi.amount_cents ELSE 0 END), 0) AS pending_cents
    FROM travelers t
    JOIN users u ON u.id = t.owner_user_id
    LEFT JOIN payment_items pi ON pi.traveler_id = t.id
    LEFT JOIN payments p ON p.id = pi.payment_id
    ${whereClause}
    GROUP BY t.id, u.id, u.name, u.email, u.phone
    ORDER BY t.owner_user_id ASC, t.is_titular DESC, t.id ASC`,
    params
  );

  return rows.map((row) => {
    const totalDue = Number(row.total_due_cents);
    const confirmedPaid = Number(row.confirmed_paid_cents);
    const pending = Number(row.pending_cents);
    const isWithdrawn = Number(row.is_withdrawn ?? 0) === 1;
    const remaining = isWithdrawn ? 0 : Math.max(0, totalDue - confirmedPaid);
    const paymentStatus: TravelerPaymentStatus =
      remaining === 0
        ? "QUITADO"
        : confirmedPaid > 0
          ? "PARCIAL"
          : "PENDENTE";

    return {
      id: Number(row.id),
      owner_user_id: Number(row.owner_user_id),
      owner_name: String(row.owner_name),
      owner_email: String(row.owner_email),
      owner_phone: String(row.owner_phone),
      is_titular: Number(row.is_titular) === 1,
      name: String(row.name),
      cpf: row.cpf ? String(row.cpf) : null,
      phone: row.phone ? String(row.phone) : null,
      age:
        row.age !== null && row.age !== undefined ? Number(row.age) : null,
      age_group: String(row.age_group) as AgeGroup,
      boarding_point: String(row.boarding_point),
      notes: row.notes ? String(row.notes) : null,
      total_due_cents: totalDue,
      confirmed_paid_cents: confirmedPaid,
      pending_cents: pending,
      remaining_cents: remaining,
      payment_status: paymentStatus,
      is_withdrawn: isWithdrawn,
      withdrawn_at: row.withdrawn_at ? String(row.withdrawn_at) : null,
      created_at: String(row.created_at),
    };
  });
}

export async function getPaymentsWithDetails(filter?: {
  payerUserId?: number;
}): Promise<PaymentWithDetails[]> {
  const db = await getDb();
  const whereClause =
    filter?.payerUserId !== undefined ? "WHERE p.payer_user_id = $1" : "";
  const params: SqlParam[] =
    filter?.payerUserId !== undefined ? [filter.payerUserId] : [];

  const paymentRows = await db.queryAll(
    `SELECT
      p.*,
      u.name AS payer_name,
      u.email AS payer_email,
      u.cpf AS payer_cpf,
      u.phone AS payer_phone
    FROM payments p
    JOIN users u ON u.id = p.payer_user_id
    ${whereClause}
    ORDER BY p.created_at DESC, p.id DESC`,
    params
  );

  if (paymentRows.length === 0) return [];

  const itemWhere =
    filter?.payerUserId !== undefined ? "WHERE p.payer_user_id = $1" : "";
  const itemRows = await db.queryAll(
    `SELECT
      pi.*,
      t.name AS traveler_name,
      t.is_titular AS is_titular
    FROM payment_items pi
    JOIN payments p ON p.id = pi.payment_id
    JOIN travelers t ON t.id = pi.traveler_id
    ${itemWhere}
    ORDER BY pi.id ASC`,
    params
  );

  const itemsByPayment = new Map<number, PaymentItemDetail[]>();
  for (const r of itemRows) {
    const pid = Number(r.payment_id);
    const list = itemsByPayment.get(pid) ?? [];
    list.push({
      id: Number(r.id),
      payment_id: pid,
      traveler_id: Number(r.traveler_id),
      traveler_name: String(r.traveler_name),
      is_titular: Number(r.is_titular) === 1,
      amount_cents: Number(r.amount_cents),
      payment_kind: String(r.payment_kind) as PaymentKind,
    });
    itemsByPayment.set(pid, list);
  }

  return paymentRows.map((row) => ({
    id: Number(row.id),
    receipt_code: String(row.receipt_code),
    payer_user_id: Number(row.payer_user_id),
    payer_name: String(row.payer_name),
    payer_email: String(row.payer_email),
    payer_cpf: row.payer_cpf ? String(row.payer_cpf) : null,
    payer_phone: String(row.payer_phone),
    method: String(row.method) as PaymentMethod,
    installments: Number(row.installments),
    total_amount_cents: Number(row.total_amount_cents),
    status: String(row.status) as PaymentStatus,
    provider: String(row.provider),
    provider_ref: row.provider_ref ? String(row.provider_ref) : null,
    pix_copy_paste: row.pix_copy_paste ? String(row.pix_copy_paste) : null,
    card_last4: row.card_last4 ? String(row.card_last4) : null,
    card_brand: row.card_brand ? String(row.card_brand) : null,
    notes: row.notes ? String(row.notes) : null,
    proof_data_url: row.proof_data_url ? String(row.proof_data_url) : null,
    proof_filename: row.proof_filename ? String(row.proof_filename) : null,
    passenger_marked_paid_at: row.passenger_marked_paid_at
      ? String(row.passenger_marked_paid_at)
      : null,
    confirmed_by_name: row.confirmed_by_name
      ? String(row.confirmed_by_name)
      : null,
    created_at: String(row.created_at),
    confirmed_at: row.confirmed_at ? String(row.confirmed_at) : null,
    items: itemsByPayment.get(Number(row.id)) ?? [],
  }));
}
