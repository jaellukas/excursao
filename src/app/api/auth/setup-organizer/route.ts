import { NextResponse } from "next/server";
import { getDb, withTransaction } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { setSessionCookie } from "@/lib/auth";
import { isValidCpf, normalizeCpf, onlyDigits } from "@/lib/format";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const name = String(body.name ?? "")
      .replace(/\s+/g, " ")
      .trim();
    const cpf = normalizeCpf(String(body.cpf ?? ""));
    const email = String(body.email ?? "").trim().toLowerCase();
    const phone = onlyDigits(String(body.phone ?? ""));
    const password = String(body.password ?? "");

    if (name.length < 3) {
      return NextResponse.json(
        { error: "Informe seu nome completo." },
        { status: 400 }
      );
    }
    if (!isValidCpf(cpf)) {
      return NextResponse.json(
        { error: "CPF inválido. Verifique os 11 dígitos." },
        { status: 400 }
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Informe um e-mail válido." },
        { status: 400 }
      );
    }
    if (phone.length < 10 || phone.length > 11) {
      return NextResponse.json(
        { error: "Informe um WhatsApp/telefone válido com DDD." },
        { status: 400 }
      );
    }
    if (password && password.length < 6) {
      return NextResponse.json(
        { error: "Se optar por senha, ela deve ter pelo menos 6 caracteres." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const configuredAdmins = await db.queryOne(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'ADMIN' AND cpf IS NOT NULL"
    );

    if (Number(configuredAdmins?.count ?? 0) > 0) {
      return NextResponse.json(
        {
          error:
            "O organizador principal já foi criado. Entre com seu CPF ou peça a um organizador para adicionar você.",
        },
        { status: 409 }
      );
    }

    const dupCpf = await db.queryOne("SELECT id FROM users WHERE cpf = $1", [
      cpf,
    ]);
    if (dupCpf) {
      return NextResponse.json(
        { error: "Este CPF já está cadastrado." },
        { status: 409 }
      );
    }

    const dupEmail = await db.queryOne(
      "SELECT id FROM users WHERE LOWER(email) = $1 AND cpf IS NOT NULL",
      [email]
    );
    if (dupEmail) {
      return NextResponse.json(
        { error: "Este e-mail já está em uso." },
        { status: 409 }
      );
    }

    const passwordHash = password ? hashPassword(password) : "";
    const now = new Date().toISOString();

    const adminId = await withTransaction(async (tx) => {
      const placeholder = await tx.queryOne(
        "SELECT id FROM users WHERE role = 'ADMIN' AND cpf IS NULL ORDER BY id ASC LIMIT 1"
      );

      if (placeholder?.id) {
        await tx.execute(
          `UPDATE users
           SET name = $1, cpf = $2, email = $3, phone = $4, password_hash = $5
           WHERE id = $6`,
          [name, cpf, email, phone, passwordHash, Number(placeholder.id)]
        );
        return Number(placeholder.id);
      }

      const res = await tx.queryOne(
        `INSERT INTO users (role, name, cpf, email, phone, password_hash, created_at)
         VALUES ('ADMIN', $1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [name, cpf, email, phone, passwordHash, now]
      );
      return Number(res?.id);
    });

    await setSessionCookie(adminId, "ADMIN");

    return NextResponse.json(
      {
        user: {
          id: adminId,
          role: "ADMIN",
          name,
          cpf,
          email,
          phone,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/auth/setup-organizer error:", error);
    return NextResponse.json(
      { error: "Não foi possível criar o login de organizador." },
      { status: 500 }
    );
  }
}
