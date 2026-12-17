import { NextResponse } from "next/server";
import { getDb, getExcursionSettings, withTransaction } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { setSessionCookie } from "@/lib/auth";
import { isValidCpf, normalizeCpf, onlyDigits } from "@/lib/format";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const name = String(body.name ?? "")
      .replace(/\s+/g, " ")
      .trim();
    const rawCpf = String(body.cpf ?? "");
    const cpf = normalizeCpf(rawCpf);
    const email = String(body.email ?? "").trim().toLowerCase();
    const phone = onlyDigits(String(body.phone ?? ""));
    const password = String(body.password ?? "");
    const boardingPoint = String(body.boardingPoint ?? "").trim();
    const notes = String(body.notes ?? "").trim() || null;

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
        { error: "Informe um telefone/WhatsApp válido com DDD." },
        { status: 400 }
      );
    }

    const settings = await getExcursionSettings();
    const chosenBoarding =
      boardingPoint || settings.boarding_points[0] || "A combinar";

    const db = await getDb();
    const existingEmail = await db.queryOne(
      "SELECT id FROM users WHERE LOWER(email) = $1",
      [email]
    );
    if (existingEmail) {
      return NextResponse.json(
        { error: "Este e-mail já está cadastrado. Faça login para continuar." },
        { status: 409 }
      );
    }

    const existingCpf = await db.queryOne(
      "SELECT id FROM users WHERE cpf = $1",
      [cpf]
    );
    if (existingCpf) {
      return NextResponse.json(
        { error: "Este CPF já está cadastrado. Faça login para continuar." },
        { status: 409 }
      );
    }

    const seatRow = await db.queryOne(
      "SELECT COUNT(*) AS count FROM travelers WHERE is_withdrawn = 0"
    );
    if (Number(seatRow?.count ?? 0) >= settings.total_seats) {
      return NextResponse.json(
        {
          error:
            "As vagas desta excursão estão esgotadas no momento. Entre em contato com o organizador.",
        },
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    const passwordHash = password ? hashPassword(password) : "";

    const userId = await withTransaction(async (tx) => {
      const userRes = await tx.queryOne(
        `INSERT INTO users (role, name, cpf, email, phone, password_hash, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        ["PASSENGER", name, cpf, email, phone, passwordHash, now]
      );

      const newUserId = Number(userRes?.id);

      await tx.execute(
        `INSERT INTO travelers (
          owner_user_id, is_titular, name, cpf, phone, age_group, boarding_point, notes, total_due_cents, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          newUserId,
          1,
          name,
          cpf,
          phone,
          "ADULT",
          chosenBoarding,
          notes,
          settings.price_per_person_cents,
          now,
        ]
      );

      return newUserId;
    });

    await setSessionCookie(userId, "PASSENGER");

    return NextResponse.json(
      {
        user: {
          id: userId,
          role: "PASSENGER",
          name,
          cpf,
          email,
          phone,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/auth/register error:", error);
    return NextResponse.json(
      { error: "Não foi possível concluir o cadastro." },
      { status: 500 }
    );
  }
}
