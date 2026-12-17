import { NextResponse } from "next/server";
import { getDb, UserRole } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { setSessionCookie } from "@/lib/auth";
import { isValidCpf, normalizeCpf } from "@/lib/format";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const rawIdentifier = String(body.identifier ?? "").trim();
    const password = String(body.password ?? "");
    const scope =
      body.scope === "ADMIN" || body.scope === "PASSENGER"
        ? body.scope
        : undefined;

    if (!rawIdentifier) {
      return NextResponse.json(
        { error: "Informe o seu CPF." },
        { status: 400 }
      );
    }

    const db = await getDb();

    if (scope === "PASSENGER") {
      const cpf = normalizeCpf(rawIdentifier);
      if (!isValidCpf(cpf)) {
        return NextResponse.json(
          { error: "CPF inválido. Informe os 11 dígitos corretamente." },
          { status: 400 }
        );
      }

      const row = await db.queryOne("SELECT * FROM users WHERE cpf = $1", [
        cpf,
      ]);

      if (!row) {
        return NextResponse.json(
          {
            error:
              "CPF não encontrado. Verifique os dígitos ou faça seu cadastro.",
          },
          { status: 401 }
        );
      }

      const role = String(row.role) as UserRole;
      if (role === "ADMIN") {
        return NextResponse.json(
          {
            error:
              "Este CPF está cadastrado como organizador. Acesse pela Área do Organizador.",
          },
          { status: 403 }
        );
      }

      const userId = Number(row.id);
      await setSessionCookie(userId, role);

      return NextResponse.json({
        user: {
          id: userId,
          role,
          name: String(row.name),
          cpf: row.cpf ? String(row.cpf) : null,
          email: String(row.email),
          phone: String(row.phone),
        },
      });
    }

    const isEmail = rawIdentifier.includes("@");
    const cpf = isEmail ? "" : normalizeCpf(rawIdentifier);

    if (!isEmail && !isValidCpf(cpf)) {
      return NextResponse.json(
        { error: "CPF inválido. Informe os 11 dígitos corretamente." },
        { status: 400 }
      );
    }

    const row = isEmail
      ? await db.queryOne("SELECT * FROM users WHERE LOWER(email) = $1", [
          rawIdentifier.toLowerCase(),
        ])
      : await db.queryOne("SELECT * FROM users WHERE cpf = $1", [cpf]);

    if (!row) {
      return NextResponse.json(
        {
          error:
            scope === "ADMIN"
              ? "Organizador não encontrado. Confira o CPF ou crie seu acesso."
              : "Cadastro não encontrado.",
        },
        { status: 401 }
      );
    }

    const role = String(row.role) as UserRole;
    if (scope === "ADMIN" && role !== "ADMIN") {
      return NextResponse.json(
        {
          error:
            "Este CPF pertence a um passageiro. Entre pela página inicial.",
        },
        { status: 403 }
      );
    }

    const storedHash = String(row.password_hash ?? "");
    if (role === "ADMIN" && storedHash.length > 0) {
      if (!password) {
        return NextResponse.json(
          { error: "Informe a senha cadastrada para este organizador." },
          { status: 401 }
        );
      }
      if (!verifyPassword(password, storedHash)) {
        return NextResponse.json(
          { error: "Senha incorreta. Tente novamente." },
          { status: 401 }
        );
      }
    }

    const userId = Number(row.id);
    await setSessionCookie(userId, role);

    return NextResponse.json({
      user: {
        id: userId,
        role,
        name: String(row.name),
        cpf: row.cpf ? String(row.cpf) : null,
        email: String(row.email),
        phone: String(row.phone),
      },
    });
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json(
      { error: "Erro ao realizar login." },
      { status: 500 }
    );
  }
}
