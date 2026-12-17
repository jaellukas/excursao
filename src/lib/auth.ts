import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getDb, UserRecord, UserRole } from "./db";

const SESSION_COOKIE = "excursaopay_session";

declare global {
  var __excursaoSessionSecret: string | undefined;
}

async function getSessionSecret(): Promise<string> {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (globalThis.__excursaoSessionSecret) {
    return globalThis.__excursaoSessionSecret;
  }

  const db = await getDb();
  const row = await db.queryOne(
    "SELECT session_secret FROM excursion_settings WHERE id = 1"
  );
  const existing = row?.session_secret ? String(row.session_secret) : "";
  if (existing.length >= 32) {
    globalThis.__excursaoSessionSecret = existing;
    return existing;
  }

  const generated = randomBytes(32).toString("hex");
  await db.execute(
    "UPDATE excursion_settings SET session_secret = $1 WHERE id = 1 AND session_secret = ''",
    [generated]
  );
  const after = await db.queryOne(
    "SELECT session_secret FROM excursion_settings WHERE id = 1"
  );
  const finalSecret =
    after?.session_secret && String(after.session_secret).length >= 32
      ? String(after.session_secret)
      : generated;
  globalThis.__excursaoSessionSecret = finalSecret;
  return finalSecret;
}

interface TokenPayload {
  userId: number;
  role: UserRole;
  exp: number;
}

export async function createSessionToken(
  userId: number,
  role: UserRole
): Promise<string> {
  const secret = await getSessionSecret();
  const payload: TokenPayload = {
    userId,
    role,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = createHmac("sha256", secret).update(data).digest("base64url");
  return `${data}.${sig}`;
}

export async function verifySessionToken(
  token: string
): Promise<TokenPayload | null> {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  if (!data || !sig) return null;

  const secret = await getSessionSecret();
  const expectedSig = createHmac("sha256", secret)
    .update(data)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8")
    ) as TokenPayload;
    if (
      typeof parsed.userId !== "number" ||
      (parsed.role !== "PASSENGER" && parsed.role !== "ADMIN") ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<UserRecord | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE)?.value;
  if (!raw) return null;

  const payload = await verifySessionToken(raw);
  if (!payload) return null;

  const db = await getDb();
  const row = await db.queryOne(
    "SELECT id, role, name, cpf, email, phone, created_at FROM users WHERE id = $1",
    [payload.userId]
  );
  if (!row) return null;

  return {
    id: Number(row.id),
    role: String(row.role) as UserRole,
    name: String(row.name),
    cpf: row.cpf ? String(row.cpf) : null,
    email: String(row.email),
    phone: String(row.phone),
    created_at: String(row.created_at),
  };
}

export async function setSessionCookie(
  userId: number,
  role: UserRole
): Promise<void> {
  const token = await createSessionToken(userId, role);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}
