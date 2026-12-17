import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getDb, getPaymentsWithDetails } from "@/lib/db";

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "application/pdf",
]);
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { id } = await context.params;
    const paymentId = Number(id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      return NextResponse.json({ error: "ID inválido." }, { status: 400 });
    }

    const existing = (await getPaymentsWithDetails()).find(
      (p) => p.id === paymentId
    );
    if (!existing) {
      return NextResponse.json(
        { error: "Pagamento não encontrado." },
        { status: 404 }
      );
    }

    if (user.role !== "ADMIN" && existing.payer_user_id !== user.id) {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }

    if (existing.status !== "PENDING") {
      return NextResponse.json(
        { error: "Apenas pagamentos pendentes podem receber comprovante." },
        { status: 400 }
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const note = String(formData.get("note") ?? "").trim();

    let dataUrl: string | null = existing.proof_data_url;
    let filename: string | null = existing.proof_filename;

    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_BYTES) {
        return NextResponse.json(
          { error: "O comprovante deve ter no máximo 2 MB." },
          { status: 400 }
        );
      }

      if (file.type && !ALLOWED_MIME.has(file.type)) {
        return NextResponse.json(
          {
            error:
              "Formato não suportado. Envie uma imagem (JPG, PNG, WEBP) ou PDF.",
          },
          { status: 400 }
        );
      }

      const buf = Buffer.from(await file.arrayBuffer());
      const mime = file.type || "image/jpeg";
      dataUrl = `data:${mime};base64,${buf.toString("base64")}`;
      filename = file.name || "comprovante";
    }

    const now = new Date().toISOString();

    const db = await getDb();
    await db.execute(
      `UPDATE payments
       SET proof_data_url = $1, proof_filename = $2, passenger_marked_paid_at = $3,
           notes = COALESCE(NULLIF($4, ''), notes)
       WHERE id = $5`,
      [dataUrl, filename, now, note, paymentId]
    );

    const updated = (await getPaymentsWithDetails()).find(
      (p) => p.id === paymentId
    );
    return NextResponse.json({ payment: updated });
  } catch (error) {
    console.error("POST /api/payments/[id]/submit-proof error:", error);
    return NextResponse.json(
      { error: "Erro ao enviar comprovante." },
      { status: 500 }
    );
  }
}
