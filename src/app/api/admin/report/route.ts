import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { buildAdminReport } from "@/lib/report";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Acesso restrito ao organizador." },
      { status: 403 }
    );
  }

  return NextResponse.json(await buildAdminReport());
}
