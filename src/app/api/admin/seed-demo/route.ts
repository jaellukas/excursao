import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb, getExcursionSettings, withTransaction } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { buildPixCopyPaste } from "@/lib/pix";

export async function POST() {
  try {
    const user = await getSessionUser();
    if (!user || user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Acesso restrito ao organizador." },
        { status: 403 }
      );
    }

    const db = await getDb();
    const existingDemo = await db.queryOne(
      "SELECT id FROM users WHERE email = $1",
      ["mariana.demo@excursao.com"]
    );
    if (existingDemo) {
      return NextResponse.json(
        { error: "Os dados de demonstração já foram carregados." },
        { status: 409 }
      );
    }

    const settings = await getExcursionSettings();
    const price = settings.price_per_person_cents;
    const deposit = settings.min_deposit_cents;
    const points = settings.boarding_points;
    const p1 = points[0] || "Terminal Rodoviário Central - 06:00";
    const p2 = points[1] || p1;
    const p3 = points[2] || p1;

    const now = Date.now();
    const isoDaysAgo = (days: number) =>
      new Date(now - days * 86400000).toISOString();

    await withTransaction(async (tx) => {
      const insertUserSql = `INSERT INTO users (role, name, cpf, email, phone, password_hash, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`;
      const insertTravelerSql = `INSERT INTO travelers (
          owner_user_id, is_titular, name, cpf, phone, age, age_group, boarding_point, notes, total_due_cents, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`;
      const insertPaymentSql = `INSERT INTO payments (
          receipt_code, payer_user_id, method, installments, total_amount_cents,
          status, provider, provider_ref, pix_copy_paste, card_last4, card_brand,
          notes, created_at, confirmed_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`;
      const insertItemSql = `INSERT INTO payment_items (payment_id, traveler_id, amount_cents, payment_kind)
         VALUES ($1, $2, $3, $4)`;

      // Family 1: Mariana + 2 companions (Lucas age 8)
      const u1Row = await tx.queryOne(insertUserSql, [
        "PASSENGER",
        "Mariana Souza Lima",
        "11144477735",
        "mariana.demo@excursao.com",
        "11987654321",
        hashPassword("123456"),
        isoDaysAgo(6),
      ]);
      const u1 = Number(u1Row?.id);
      const t1a = Number(
        (
          await tx.queryOne(insertTravelerSql, [
            u1,
            1,
            "Mariana Souza Lima",
            "11144477735",
            "11987654321",
            null,
            "ADULT",
            p1,
            "Poltrona janela se possível",
            price,
            isoDaysAgo(6),
          ])
        )?.id
      );
      const t1b = Number(
        (
          await tx.queryOne(insertTravelerSql, [
            u1,
            0,
            "Rafael Souza Lima",
            "22255588846",
            "11987650000",
            34,
            "ADULT",
            p1,
            null,
            price,
            isoDaysAgo(6),
          ])
        )?.id
      );
      const t1c = Number(
        (
          await tx.queryOne(insertTravelerSql, [
            u1,
            0,
            "Lucas Souza Lima",
            null,
            null,
            8,
            "CHILD",
            p1,
            "Criança 8 anos",
            price,
            isoDaysAgo(6),
          ])
        )?.id
      );

      const pay1 = Number(
        (
          await tx.queryOne(insertPaymentSql, [
            "EXC-DEMO-1001",
            u1,
            "PIX",
            1,
            price * 3,
            "CONFIRMED",
            "SIMULATION",
            "SIM-PIX-DEMO-1001",
            buildPixCopyPaste({
              pixKey: settings.pix_key,
              receiverName: settings.receiver_name,
              amountCents: price * 3,
              txId: "EXCDEMO1001",
            }),
            null,
            null,
            "Pagamento completo da família",
            isoDaysAgo(5),
            isoDaysAgo(5),
          ])
        )?.id
      );
      await tx.execute(insertItemSql, [pay1, t1a, price, "FULL"]);
      await tx.execute(insertItemSql, [pay1, t1b, price, "FULL"]);
      await tx.execute(insertItemSql, [pay1, t1c, price, "FULL"]);

      // Family 2: Carlos + 1 companion (Parcial)
      const u2 = Number(
        (
          await tx.queryOne(insertUserSql, [
            "PASSENGER",
            "Carlos Eduardo Mendes",
            "52998224725",
            "carlos.demo@excursao.com",
            "11977776666",
            hashPassword("123456"),
            isoDaysAgo(4),
          ])
        )?.id
      );
      const t2a = Number(
        (
          await tx.queryOne(insertTravelerSql, [
            u2,
            1,
            "Carlos Eduardo Mendes",
            "52998224725",
            "11977776666",
            null,
            "ADULT",
            p2,
            null,
            price,
            isoDaysAgo(4),
          ])
        )?.id
      );
      const t2b = Number(
        (
          await tx.queryOne(insertTravelerSql, [
            u2,
            0,
            "Fernanda Oliveira",
            "39053344705",
            "11966665555",
            29,
            "ADULT",
            p2,
            null,
            price,
            isoDaysAgo(4),
          ])
        )?.id
      );

      const pay2 = Number(
        (
          await tx.queryOne(insertPaymentSql, [
            "EXC-DEMO-1002",
            u2,
            "PIX",
            1,
            deposit * 2,
            "CONFIRMED",
            "SIMULATION",
            "SIM-PIX-DEMO-1002",
            buildPixCopyPaste({
              pixKey: settings.pix_key,
              receiverName: settings.receiver_name,
              amountCents: deposit * 2,
              txId: "EXCDEMO1002",
            }),
            null,
            null,
            "Sinal de reserva casal",
            isoDaysAgo(3),
            isoDaysAgo(3),
          ])
        )?.id
      );
      await tx.execute(insertItemSql, [pay2, t2a, deposit, "DEPOSIT"]);
      await tx.execute(insertItemSql, [pay2, t2b, deposit, "DEPOSIT"]);

      // Family 3: Juliana (Cartão 3x)
      const u3 = Number(
        (
          await tx.queryOne(insertUserSql, [
            "PASSENGER",
            "Juliana Ferreira Costa",
            "71428793860",
            "juliana.demo@excursao.com",
            "11955554444",
            hashPassword("123456"),
            isoDaysAgo(2),
          ])
        )?.id
      );
      const t3a = Number(
        (
          await tx.queryOne(insertTravelerSql, [
            u3,
            1,
            "Juliana Ferreira Costa",
            "71428793860",
            "11955554444",
            null,
            "ADULT",
            p3,
            "Vegetariana",
            price,
            isoDaysAgo(2),
          ])
        )?.id
      );
      const pay3 = Number(
        (
          await tx.queryOne(insertPaymentSql, [
            "EXC-DEMO-1003",
            u3,
            "CARD",
            3,
            price,
            "CONFIRMED",
            "SIMULATION",
            "SIM-CARD-DEMO-1003",
            null,
            "4821",
            "Visa",
            null,
            isoDaysAgo(2),
            isoDaysAgo(2),
          ])
        )?.id
      );
      await tx.execute(insertItemSql, [pay3, t3a, price, "FULL"]);

      // Family 4: Bruno + 1 companion (Pix pendente)
      const u4 = Number(
        (
          await tx.queryOne(insertUserSql, [
            "PASSENGER",
            "Bruno Henrique Rocha",
            "88649203009",
            "bruno.demo@excursao.com",
            "11944443333",
            hashPassword("123456"),
            isoDaysAgo(1),
          ])
        )?.id
      );
      const t4a = Number(
        (
          await tx.queryOne(insertTravelerSql, [
            u4,
            1,
            "Bruno Henrique Rocha",
            "88649203009",
            "11944443333",
            null,
            "ADULT",
            p1,
            null,
            price,
            isoDaysAgo(1),
          ])
        )?.id
      );
      const t4b = Number(
        (
          await tx.queryOne(insertTravelerSql, [
            u4,
            0,
            "Aline Rocha",
            null,
            "11933332222",
            31,
            "ADULT",
            p1,
            null,
            price,
            isoDaysAgo(1),
          ])
        )?.id
      );

      const pay4 = Number(
        (
          await tx.queryOne(insertPaymentSql, [
            "EXC-DEMO-1004",
            u4,
            "PIX",
            1,
            deposit * 2,
            "PENDING",
            "SIMULATION",
            "SIM-PIX-DEMO-1004",
            buildPixCopyPaste({
              pixKey: settings.pix_key,
              receiverName: settings.receiver_name,
              amountCents: deposit * 2,
              txId: "EXCDEMO1004",
            }),
            null,
            null,
            "Aguardando compensação Pix",
            isoDaysAgo(0),
            null,
          ])
        )?.id
      );
      await tx.execute(insertItemSql, [pay4, t4a, deposit, "DEPOSIT"]);
      await tx.execute(insertItemSql, [pay4, t4b, deposit, "DEPOSIT"]);
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("POST /api/admin/seed-demo error:", error);
    return NextResponse.json(
      { error: "Erro ao criar dados de demonstração." },
      { status: 500 }
    );
  }
}
