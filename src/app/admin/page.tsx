import { Suspense } from "react";
import { connection } from "next/server";
import AdminDashboard from "@/components/AdminDashboard";
import { getSessionUser } from "@/lib/auth";
import { hasConfiguredOrganizer } from "@/lib/organizers";
import { buildAdminReport } from "@/lib/report";

async function AdminContent() {
  await connection();
  const user = await getSessionUser();

  if (!user || user.role !== "ADMIN") {
    return (
      <AdminDashboard
        key={`admin-guest-${user?.id ?? "none"}`}
        initialData={null}
        adminName={null}
        currentAdminId={null}
        hasConfiguredOrganizer={await hasConfiguredOrganizer()}
        isPassengerLoggedIn={user?.role === "PASSENGER"}
      />
    );
  }

  return (
    <AdminDashboard
      key={`admin-${user.id}`}
      adminName={user.name}
      currentAdminId={user.id}
      hasConfiguredOrganizer={true}
      initialData={await buildAdminReport()}
    />
  );
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Carregando painel do organizador...
        </div>
      }
    >
      <AdminContent />
    </Suspense>
  );
}
