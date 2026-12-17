import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  AgeGroup,
  getDb,
  getExcursionSettings,
  getTravelersWithBalances,
} from "@/lib/db";
import { isValidCpf, normalizeCpf, onlyDigits } from "@/lib/format";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { id } = await context.params;
    const travelerId = Number(id);
    if (!Number.isInteger(travelerId) || travelerId <= 0) {
      return NextResponse.json({ error: "ID inválido." }, { status: 400 });
    }

    const existing = (await getTravelersWithBalances()).find(
      (t) => t.id === travelerId
    );
    if (!existing) {
      return NextResponse.json(
        { error: "Viajante não encontrado." },
        { status: 404 }
      );
    }

    if (user.role !== "ADMIN" && existing.owner_user_id !== user.id) {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }

    if (user.role !== "ADMIN" && existing.is_withdrawn) {
      return NextResponse.json(
        {
          error:
            "Este viajante está marcado como desistente e não pode ser alterado.",
        },
        { status: 400 }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const name =
      body.name !== undefined ? String(body.name).trim() : existing.name;
    const rawCpf =
      body.cpf !== undefined ? String(body.cpf).trim() : existing.cpf || "";
    const cpf = rawCpf ? normalizeCpf(rawCpf) : null;
    const rawPhone =
      body.phone !== undefined
        ? String(body.phone).trim()
        : existing.phone || "";
    const phone = rawPhone ? onlyDigits(rawPhone) : null;
    let age: number | null = existing.age;
    if (body.age !== undefined) {
      if (body.age === null || String(body.age).trim() === "") {
        age = null;
      } else {
        const parsedAge = Number(body.age);
        if (!Number.isInteger(parsedAge) || parsedAge < 0 || parsedAge > 120) {
          return NextResponse.json(
            {
              error: "Idade inválida. Informe um número inteiro entre 0 e 120.",
            },
            { status: 400 }
          );
        }
        age = parsedAge;
      }
    }
    const ageGroup: AgeGroup =
      age !== null
        ? age < 12
          ? "CHILD"
          : "ADULT"
        : body.ageGroup === "CHILD" || body.ageGroup === "ADULT"
          ? body.ageGroup
          : existing.age_group;
    const boardingPoint =
      body.boardingPoint !== undefined
        ? String(body.boardingPoint).trim()
        : existing.boarding_point;
    const notes =
      body.notes !== undefined
        ? String(body.notes).trim() || null
        : existing.notes;

    if (name.length < 2) {
      return NextResponse.json(
        { error: "Nome deve ter pelo menos 2 caracteres." },
        { status: 400 }
      );
    }
    if (cpf && !isValidCpf(cpf)) {
      return NextResponse.json({ error: "CPF inválido." }, { status: 400 });
    }

    let totalDueCents = existing.total_due_cents;
    if (
      !existing.is_titular &&
      body.age !== undefined &&
      age !== null &&
      body.totalDueCents === undefined
    ) {
      const settings = await getExcursionSettings();
      const targetDue = age < 6 ? 0 : settings.price_per_person_cents;
      if (targetDue < existing.confirmed_paid_cents + existing.pending_cents) {
        return NextResponse.json(
          {
            error:
              "Não é possível alterar para isento pois já existem pagamentos registrados para este acompanhante.",
          },
          { status: 400 }
        );
      }
      totalDueCents = targetDue;
    }

    if (user.role === "ADMIN" && body.totalDueCents !== undefined) {
      const parsedDue = Number(body.totalDueCents);
      if (
        !Number.isInteger(parsedDue) ||
        parsedDue < existing.confirmed_paid_cents
      ) {
        return NextResponse.json(
          {
            error:
              "O valor total não pode ser menor que o valor já pago confirmado.",
          },
          { status: 400 }
        );
      }
      totalDueCents = parsedDue;
    }

    let isWithdrawn = existing.is_withdrawn;
    let withdrawnAt = existing.withdrawn_at;
    if (user.role === "ADMIN" && typeof body.isWithdrawn === "boolean") {
      isWithdrawn = body.isWithdrawn;
      withdrawnAt = body.isWithdrawn
        ? existing.withdrawn_at || new Date().toISOString()
        : null;
    }

    const db = await getDb();
    await db.execute(
      `UPDATE travelers
       SET name = $1, cpf = $2, phone = $3, age = $4, age_group = $5, boarding_point = $6, notes = $7, total_due_cents = $8, is_withdrawn = $9, withdrawn_at = $10
       WHERE id = $11`,
      [
        name,
        cpf,
        phone,
        age,
        ageGroup,
        boardingPoint || existing.boarding_point,
        notes,
        totalDueCents,
        isWithdrawn ? 1 : 0,
        withdrawnAt,
        travelerId,
      ]
    );

    const updated = (await getTravelersWithBalances()).find(
      (t) => t.id === travelerId
    );
    return NextResponse.json({ traveler: updated });
  } catch (error) {
    console.error("PATCH /api/travelers/[id] error:", error);
    return NextResponse.json(
      { error: "Erro ao atualizar viajante." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { id } = await context.params;
    const travelerId = Number(id);
    if (!Number.isInteger(travelerId) || travelerId <= 0) {
      return NextResponse.json({ error: "ID inválido." }, { status: 400 });
    }

    const existing = (await getTravelersWithBalances()).find(
      (t) => t.id === travelerId
    );
    if (!existing) {
      return NextResponse.json(
        { error: "Viajante não encontrado." },
        { status: 404 }
      );
    }

    const isAdmin = user.role === "ADMIN";
    if (!isAdmin && existing.owner_user_id !== user.id) {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }

    if (!isAdmin) {
      if (existing.is_titular) {
        return NextResponse.json(
          { error: "Não é possível remover o passageiro titular da conta." },
          { status: 400 }
        );
      }
      if (existing.confirmed_paid_cents > 0 || existing.pending_cents > 0) {
        return NextResponse.json(
          {
            error:
              "Este acompanhante possui pagamentos vinculados e não pode ser removido.",
          },
          { status: 400 }
        );
      }
    }

    const db = await getDb();
    if (isAdmin && existing.is_titular) {
      // Deletes the entire user profile (and cascades travelers + payments), requiring re-registration
      await db.execute("DELETE FROM users WHERE id = $1", [
        existing.owner_user_id,
      ]);
    } else {
      await db.execute("DELETE FROM travelers WHERE id = $1", [travelerId]);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/travelers/[id] error:", error);
    return NextResponse.json(
      { error: "Erro ao apagar viajante." },
      { status: 500 }
    );
  }
}
