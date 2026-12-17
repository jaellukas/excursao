import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getExcursionSettings, withTransaction } from "@/lib/db";

export async function PATCH(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user || user.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Acesso restrito ao organizador." },
        { status: 403 }
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const current = await getExcursionSettings();

    const title = String(body.title ?? current.title).trim();
    const destination = String(body.destination ?? current.destination).trim();
    const departureDate = String(
      body.departureDate ?? current.departure_date
    ).trim();
    const returnDate = String(body.returnDate ?? current.return_date).trim();
    const departureInfo = String(
      body.departureInfo ?? current.departure_info
    ).trim();
    const pricePerPersonCents = Math.round(
      Number(body.pricePerPersonCents ?? current.price_per_person_cents)
    );
    const minDepositCents = Math.round(
      Number(body.minDepositCents ?? current.min_deposit_cents)
    );
    const totalSeats = Math.round(
      Number(body.totalSeats ?? current.total_seats)
    );
    const boardingPoints = Array.isArray(body.boardingPoints)
      ? body.boardingPoints.map((s) => String(s).trim()).filter(Boolean)
      : current.boarding_points;

    const pixKey = String(body.pixKey ?? current.pix_key).trim();
    const pixKeyType = String(body.pixKeyType ?? current.pix_key_type).trim();
    const receiverName = String(
      body.receiverName ?? current.receiver_name
    ).trim();
    const receiverBank = String(
      body.receiverBank ?? current.receiver_bank
    ).trim();
    const paymentMode =
      body.paymentMode === "MERCADOPAGO"
        ? "MERCADOPAGO"
        : body.paymentMode === "DIRECT_PIX"
          ? "DIRECT_PIX"
          : "SIMULATION";
    const mpPublicKey =
      body.mpPublicKey !== undefined
        ? String(body.mpPublicKey).trim()
        : current.mp_public_key;
    const mpAccessTokenInput = String(body.mpAccessToken ?? "").trim();
    const mpWebhookSecretInput = String(body.mpWebhookSecret ?? "").trim();
    const updateUnpaidTravelers = Boolean(body.updateUnpaidTravelers);

    if (!title || !destination || !pixKey || !receiverName) {
      return NextResponse.json(
        { error: "Preencha todos os campos obrigatórios da excursão e Pix." },
        { status: 400 }
      );
    }
    if (pricePerPersonCents < 100 || minDepositCents < 100) {
      return NextResponse.json(
        { error: "Os valores da excursão devem ser positivos." },
        { status: 400 }
      );
    }
    if (minDepositCents > pricePerPersonCents) {
      return NextResponse.json(
        {
          error:
            "O valor mínimo de entrada não pode ser maior que o valor total por pessoa.",
        },
        { status: 400 }
      );
    }
    if (totalSeats < 1) {
      return NextResponse.json(
        { error: "Quantidade de vagas deve ser pelo menos 1." },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();

    await withTransaction(async (tx) => {
      await tx.execute(
        `UPDATE excursion_settings SET
          title = $1, destination = $2, departure_date = $3, return_date = $4,
          departure_info = $5, price_per_person_cents = $6, min_deposit_cents = $7,
          total_seats = $8, boarding_points_json = $9, pix_key = $10, pix_key_type = $11,
          receiver_name = $12, receiver_bank = $13, payment_mode = $14, mp_public_key = $15,
          updated_at = $16
         WHERE id = 1`,
        [
          title,
          destination,
          departureDate,
          returnDate,
          departureInfo,
          pricePerPersonCents,
          minDepositCents,
          totalSeats,
          JSON.stringify(
            boardingPoints.length > 0 ? boardingPoints : current.boarding_points
          ),
          pixKey,
          pixKeyType,
          receiverName,
          receiverBank,
          paymentMode,
          mpPublicKey,
          now,
        ]
      );

      if (mpAccessTokenInput) {
        await tx.execute(
          "UPDATE excursion_settings SET mp_access_token = $1 WHERE id = 1",
          [mpAccessTokenInput]
        );
      }
      if (mpWebhookSecretInput) {
        await tx.execute(
          "UPDATE excursion_settings SET mp_webhook_secret = $1 WHERE id = 1",
          [mpWebhookSecretInput]
        );
      }

      if (updateUnpaidTravelers) {
        await tx.execute(
          `UPDATE travelers
           SET total_due_cents = $1
           WHERE (age IS NULL OR age >= 6)
             AND id NOT IN (
               SELECT DISTINCT pi.traveler_id
               FROM payment_items pi
               JOIN payments p ON p.id = pi.payment_id
               WHERE p.status != 'CANCELLED'
             )`,
          [pricePerPersonCents]
        );
      }
    });

    return NextResponse.json({ settings: await getExcursionSettings() });
  } catch (error) {
    console.error("PATCH /api/admin/settings error:", error);
    const detail = error instanceof Error ? error.message : "";
    return NextResponse.json(
      {
        error: detail
          ? `Erro ao salvar configurações: ${detail}`
          : "Erro ao salvar configurações.",
      },
      { status: 500 }
    );
  }
}
