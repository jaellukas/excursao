import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getExcursionSettings,
  getPaymentsWithDetails,
  withTransaction,
} from "@/lib/db";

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

    const [settings, existingList] = await Promise.all([
      getExcursionSettings(),
      getPaymentsWithDetails(),
    ]);
    const payment = existingList.find((p) => p.id === paymentId);
    if (!payment) {
      return NextResponse.json(
        { error: "Pagamento não encontrado." },
        { status: 404 }
      );
    }

    const isAdmin = user.role === "ADMIN";
    const isOwner = payment.payer_user_id === user.id;

    if (!isAdmin && !isOwner) {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }

    if (
      !isAdmin &&
      (settings.payment_mode !== "SIMULATION" ||
        payment.provider !== "SIMULATION")
    ) {
      return NextResponse.json(
        { error: "Apenas um organizador pode dar baixa neste pagamento." },
        { status: 403 }
      );
    }

    if (payment.status === "CONFIRMED") {
      return NextResponse.json({ payment });
    }
    if (payment.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Não é possível confirmar um pagamento cancelado." },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const confirmedBy = isAdmin ? user.name : "Simulação Local";

    await withTransaction(async (tx) => {
      await tx.execute(
        "UPDATE payments SET status = 'CONFIRMED', confirmed_at = $1, confirmed_by_name = $2 WHERE id = $3",
        [now, confirmedBy, paymentId]
      );
    });

    const updatedPayment = (await getPaymentsWithDetails()).find(
      (p) => p.id === paymentId
    );
    return NextResponse.json({ payment: updatedPayment });
  } catch (error) {
    console.error("POST /api/payments/[id]/confirm error:", error);
    return NextResponse.json(
      { error: "Erro ao confirmar pagamento." },
      { status: 500 }
    );
  }
}
