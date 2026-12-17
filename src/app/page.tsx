import { Suspense } from "react";
import { connection } from "next/server";
import HomeClient from "@/components/HomeClient";
import { getSessionUser } from "@/lib/auth";
import { getDb, getExcursionSettings } from "@/lib/db";

async function HomeContent({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await connection();
  const [user, settings, db, sp] = await Promise.all([
    getSessionUser(),
    getExcursionSettings(),
    getDb(),
    searchParams,
  ]);

  const initialTab = sp?.tab === "login" ? "login" : "register";

  const countRow = await db.queryOne(
    "SELECT COUNT(*) AS count FROM travelers WHERE is_withdrawn = 0"
  );
  const occupiedSeats = Number(countRow?.count ?? 0);

  return (
    <HomeClient
      key={user ? `user-${user.id}` : `guest-${initialTab}`}
      initialTab={initialTab}
      excursion={{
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
        payment_mode: settings.payment_mode,
      }}
      currentUser={
        user ? { id: user.id, name: user.name, role: user.role } : null
      }
    />
  );
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Carregando excursão...
        </div>
      }
    >
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}
