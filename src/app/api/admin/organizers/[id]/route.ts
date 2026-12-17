import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listOrganizers } from "@/lib/organizers";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Acesso restrito ao organizador." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const targetId = Number(id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return NextResponse.json({ error: "ID inválido." }, { status: 400 });
  }

  if (targetId === user.id) {
    return NextResponse.json(
      { error: "Você não pode remover o seu próprio acesso de organizador." },
      { status: 400 }
    );
  }

  const db = await getDb();
  const target = await db.queryOne(
    "SELECT id, role FROM users WHERE id = $1",
    [targetId]
  );

  if (!target || String(target.role) !== "ADMIN") {
    return NextResponse.json(
      { error: "Organizador não encontrado." },
      { status: 404 }
    );
  }

  await db.execute("DELETE FROM users WHERE id = $1", [targetId]);
  return NextResponse.json({ organizers: await listOrganizers() });
}
