import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  AgeGroup,
  getDb,
  getExcursionSettings,
  getTravelersWithBalances,
} from "@/lib/db";
import { isValidCpf, normalizeCpf, onlyDigits } from "@/lib/format";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const travelers = await getTravelersWithBalances({ ownerUserId: user.id });
  return NextResponse.json({ travelers });
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const name = String(body.name ?? "").trim();
    const rawCpf = String(body.cpf ?? "").trim();
    const cpf = rawCpf ? normalizeCpf(rawCpf) : null;
    const rawPhone = String(body.phone ?? "").trim();
    const phone = rawPhone ? onlyDigits(rawPhone) : null;
    const rawAge = body.age;
    const age =
      rawAge !== undefined && rawAge !== null && String(rawAge).trim() !== ""
        ? Number(rawAge)
        : NaN;

    if (!Number.isInteger(age) || age < 0 || age > 120) {
      return NextResponse.json(
        { error: "Informe uma idade válida (em anos) para o acompanhante." },
        { status: 400 }
      );
    }

    const ageGroup: AgeGroup = age < 12 ? "CHILD" : "ADULT";
    const boardingPoint = String(body.boardingPoint ?? "").trim();
    const notes = String(body.notes ?? "").trim() || null;

    if (name.length < 2) {
      return NextResponse.json(
        { error: "Informe o nome do acompanhante." },
        { status: 400 }
      );
    }
    if (cpf && !isValidCpf(cpf)) {
      return NextResponse.json(
        { error: "CPF do acompanhante inválido." },
        { status: 400 }
      );
    }

    const [settings, db] = await Promise.all([
      getExcursionSettings(),
      getDb(),
    ]);
    const totalDueCents = age < 6 ? 0 : settings.price_per_person_cents;

    const seatRow = await db.queryOne(
      "SELECT COUNT(*) AS count FROM travelers WHERE is_withdrawn = 0"
    );
    if (Number(seatRow?.count ?? 0) >= settings.total_seats) {
      return NextResponse.json(
        { error: "Não há mais vagas disponíveis nesta excursão." },
        { status: 409 }
      );
    }

    const chosenBoarding =
      boardingPoint || settings.boarding_points[0] || "A combinar";
    const now = new Date().toISOString();

    const res = await db.queryOne(
      `INSERT INTO travelers (
        owner_user_id, is_titular, name, cpf, phone, age, age_group, boarding_point, notes, total_due_cents, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING id`,
      [
        user.id,
        0,
        name,
        cpf,
        phone,
        age,
        ageGroup,
        chosenBoarding,
        notes,
        totalDueCents,
        now,
      ]
    );

    const newId = Number(res?.id);
    const created = (
      await getTravelersWithBalances({ ownerUserId: user.id })
    ).find((t) => t.id === newId);

    return NextResponse.json({ traveler: created }, { status: 201 });
  } catch (error) {
    console.error("POST /api/travelers error:", error);
    return NextResponse.json(
      { error: "Erro ao adicionar acompanhante." },
      { status: 500 }
    );
  }
}
