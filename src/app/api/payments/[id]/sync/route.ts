import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getMercadoPagoSecrets,
  getPaymentsWithDetails,
  withTransaction,
} from "@/lib/db";
import { fetchMercadoPagoPayment } from "@/lib/mercadopago";

export async function POST(
  _request: Request,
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

    if (
      payment.provider !== "MERCADOPAGO" ||
      !payment.provider_ref ||
      payment.status !== "PENDING"
    ) {
      return NextResponse.json({ payment });
    }

    const mp = await getMercadoPagoSecrets();
    if (!mp.accessToken) {
      return NextResponse.json(
        { error: "Access Token do Mercado Pago não configurado." },
        { status: 400 }
      );
    }

    const mpStatus = await fetchMercadoPagoPayment(
      payment.provider_ref,
      mp.accessToken
    );

    if (mpStatus.mappedStatus !== "PENDING") {
      await withTransaction(async (tx) => {
        if (mpStatus.mappedStatus === "CONFIRMED") {
          await tx.execute(
            "UPDATE payments SET status = 'CONFIRMED', confirmed_at = $1 WHERE id = $2 AND status = 'PENDING'",
            [new Date().toISOString(), paymentId]
          );
        } else if (mpStatus.mappedStatus === "CANCELLED") {
          await tx.execute(
            "UPDATE payments SET status = 'CANCELLED' WHERE id = $1 AND status = 'PENDING'",
            [paymentId]
          );
        }
      });
    }

    const updated = (await getPaymentsWithDetails()).find(
      (p) => p.id === paymentId
    );
    return NextResponse.json({
      payment: updated,
      mpStatus: mpStatus.status,
      mpStatusDetail: mpStatus.statusDetail,
    });
  } catch (error) {
    console.error("POST /api/payments/[id]/sync error:", error);
    return NextResponse.json(
      { error: "Erro ao consultar status no Mercado Pago." },
      { status: 500 }
    );
  }
}
