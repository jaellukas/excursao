import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { isValidCpf, normalizeCpf, onlyDigits } from "@/lib/format";
import { listOrganizers } from "@/lib/organizers";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Acesso restrito ao organizador." },
      { status: 403 }
    );
  }

  return NextResponse.json({ organizers: await listOrganizers() });
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user || user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Acesso restrito ao organizador." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const name = String(body.name ?? "")
      .replace(/\s+/g, " ")
      .trim();
    const cpf = normalizeCpf(String(body.cpf ?? ""));
    const rawEmail = String(body.email ?? "").trim().toLowerCase();
    const phone = onlyDigits(String(body.phone ?? "")) || "00000000000";
    const password = String(body.password ?? "");

    if (name.length < 3) {
      return NextResponse.json(
        { error: "Informe o nome completo do organizador." },
        { status: 400 }
      );
    }
    if (!isValidCpf(cpf)) {
      return NextResponse.json(
        { error: "CPF inválido. Verifique os 11 dígitos." },
        { status: 400 }
      );
    }
    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return NextResponse.json(
        { error: "Informe um e-mail válido." },
        { status: 400 }
      );
    }
    if (password && password.length < 6) {
      return NextResponse.json(
        { error: "Se definir uma senha, ela deve ter pelo menos 6 caracteres." },
        { status: 400 }
      );
    }

    const currentOrganizers = await listOrganizers();
    if (currentOrganizers.length >= 3) {
      return NextResponse.json(
        { error: "Limite máximo de 3 organizadores atingido." },
        { status: 409 }
      );
    }

    const db = await getDb();
    const existingCpf = await db.queryOne(
      "SELECT id FROM users WHERE cpf = $1",
      [cpf]
    );
    if (existingCpf) {
      return NextResponse.json(
        { error: "Este CPF já está cadastrado no sistema." },
        { status: 409 }
      );
    }

    const email = rawEmail || `org.${cpf}@excursao.local`;
    const existingEmail = await db.queryOne(
      "SELECT id FROM users WHERE LOWER(email) = $1",
      [email]
    );
    if (existingEmail) {
      return NextResponse.json(
        { error: "Este e-mail já está em uso." },
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    const passwordHash = password ? hashPassword(password) : "";

    await db.execute(
      `INSERT INTO users (role, name, cpf, email, phone, password_hash, created_at)
       VALUES ('ADMIN', $1, $2, $3, $4, $5, $6)`,
      [name, cpf, email, phone, passwordHash, now]
    );

    return NextResponse.json(
      { organizers: await listOrganizers() },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/admin/organizers error:", error);
    return NextResponse.json(
      { error: "Erro ao adicionar organizador." },
      { status: 500 }
    );
  }
}
