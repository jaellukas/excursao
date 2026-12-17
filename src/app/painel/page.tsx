import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import PassengerDashboard from "@/components/PassengerDashboard";
import { getSessionUser } from "@/lib/auth";
import {
  getDb,
  getExcursionSettings,
  getPaymentsWithDetails,
  getTravelersWithBalances,
} from "@/lib/db";

async function PainelContent() {
  await connection();
  const user = await getSessionUser();
  if (!user) {
    redirect("/?tab=login");
  }
  if (user.role === "ADMIN") {
    redirect("/admin");
  }

  const [settings, db, travelers, payments] = await Promise.all([
    getExcursionSettings(),
    getDb(),
    getTravelersWithBalances({ ownerUserId: user.id }),
    getPaymentsWithDetails({ payerUserId: user.id }),
  ]);

  const countRow = await db.queryOne(
    "SELECT COUNT(*) AS count FROM travelers WHERE is_withdrawn = 0"
  );
  const occupiedSeats = Number(countRow?.count ?? 0);

  return (
    <PassengerDashboard
      key={`pax-${user.id}`}
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        cpf: user.cpf,
        role: user.role,
      }}
      excursion={{
        title: settings.title,
        destination: settings.destination,
        departure_date: settings.departure_date,
        return_date: settings.return_date,
        price_per_person_cents: settings.price_per_person_cents,
        min_deposit_cents: settings.min_deposit_cents,
        available_seats: Math.max(0, settings.total_seats - occupiedSeats),
        boarding_points: settings.boarding_points,
        receiver_name: settings.receiver_name,
        receiver_bank: settings.receiver_bank,
        pix_key: settings.pix_key,
        payment_mode: settings.payment_mode,
        mp_public_key: settings.mp_public_key,
      }}
      initialTravelers={travelers}
      initialPayments={payments}
    />
  );
}

export default function PainelPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Carregando sua reserva...
        </div>
      }
    >
      <PainelContent />
    </Suspense>
  );
}
