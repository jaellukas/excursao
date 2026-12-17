import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPaymentsWithDetails, withTransaction } from "@/lib/db";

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

    const isAdmin = user.role === "ADMIN";
    const isOwner = payment.payer_user_id === user.id;
    if (!isAdmin && !isOwner) {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }

    if (!isAdmin && payment.status !== "PENDING") {
      return NextResponse.json(
        {
          error:
            "Apenas pagamentos pendentes podem ser cancelados pelo passageiro.",
        },
        { status: 400 }
      );
    }

    if (payment.status === "CANCELLED") {
      return NextResponse.json({ payment });
    }

    await withTransaction(async (tx) => {
      await tx.execute(
        "UPDATE payments SET status = 'CANCELLED' WHERE id = $1",
        [paymentId]
      );
    });

    const updatedPayment = (await getPaymentsWithDetails()).find(
      (p) => p.id === paymentId
    );
    return NextResponse.json({ payment: updatedPayment });
  } catch (error) {
    console.error("POST /api/payments/[id]/cancel error:", error);
    return NextResponse.json(
      { error: "Erro ao cancelar pagamento." },
      { status: 500 }
    );
  }
}
