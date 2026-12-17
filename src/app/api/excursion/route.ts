import { NextResponse, connection } from "next/server";
import { getDb, getExcursionSettings } from "@/lib/db";

export async function GET() {
  await connection();
  try {
    const [settings, db] = await Promise.all([
      getExcursionSettings(),
      getDb(),
    ]);
    const countRow = await db.queryOne(
      "SELECT COUNT(*) AS count FROM travelers WHERE is_withdrawn = 0"
    );
    const occupiedSeats = Number(countRow?.count ?? 0);

    return NextResponse.json({
      excursion: {
        title: settings.title,
        destination: settings.destination,
        departure_date: settings.departure_date,
        return_date: settings.return_date,
        departure_info: settings.departure_info,
        price_per_person_cents: settings.price_per_person_cents,
        min_deposit_cents: settings.min_deposit_cents,
        total_seats: settings.total_seats,
        occupied_seats: occupiedSeats,
        available_seats: Math.max(0, settings.total_seats - occupiedSeats),
        boarding_points: settings.boarding_points,
        receiver_name: settings.receiver_name,
        receiver_bank: settings.receiver_bank,
        pix_key: settings.pix_key,
        pix_key_type: settings.pix_key_type,
        payment_mode: settings.payment_mode,
      },
    });
  } catch (error) {
    console.error("GET /api/excursion error:", error);
    return NextResponse.json(
      { error: "Erro ao carregar dados da excursão." },
      { status: 500 }
    );
  }
}
