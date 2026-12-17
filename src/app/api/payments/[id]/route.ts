import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPaymentsWithDetails } from "@/lib/db";
import { generatePixQrDataUrl } from "@/lib/pix";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { id } = await context.params;
  const paymentId = Number(id);
  if (!Number.isInteger(paymentId) || paymentId <= 0) {
    return NextResponse.json({ error: "ID inválido." }, { status: 400 });
  }

  const payment = (await getPaymentsWithDetails()).find(
    (p) => p.id === paymentId
  );
  if (!payment) {
    return NextResponse.json(
      { error: "Pagamento não encontrado." },
      { status: 404 }
    );
  }

  if (user.role !== "ADMIN" && payment.payer_user_id !== user.id) {
    return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
  }

  const qrDataUrl =
    payment.pix_copy_paste && payment.status === "PENDING"
      ? await generatePixQrDataUrl(payment.pix_copy_paste)
      : null;

  return NextResponse.json({ payment, qrDataUrl });
}
