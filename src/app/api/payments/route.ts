import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getExcursionSettings,
  getPaymentsWithDetails,
  getTravelersWithBalances,
  PaymentKind,
  PaymentMethod,
  withTransaction,
} from "@/lib/db";
import { formatBRL } from "@/lib/format";
import { createGatewayCharge } from "@/lib/payment-gateway";

interface CheckoutItemInput {
  travelerId: number;
  amountCents: number;
  paymentKind?: PaymentKind;
}

function generateReceiptCode(): string {
  const year = new Date().getFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `EXC-${year}-${suffix}`;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const payments =
    user.role === "ADMIN"
      ? await getPaymentsWithDetails()
      : await getPaymentsWithDetails({ payerUserId: user.id });

  return NextResponse.json({ payments });
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body = (await request.json()) as Record<string, unknown>;
    const method: PaymentMethod = body.method === "CARD" ? "CARD" : "PIX";
    const rawInstallments = Number(body.installments ?? 1);
    const installments =
      method === "CARD" &&
      Number.isInteger(rawInstallments) &&
      rawInstallments >= 1 &&
      rawInstallments <= 12
        ? rawInstallments
        : 1;
    const notes = String(body.notes ?? "").trim() || null;
    const cardLast4 = body.cardLast4
      ? String(body.cardLast4).replace(/\D/g, "").slice(-4)
      : undefined;
    const cardBrand = body.cardBrand ? String(body.cardBrand).trim() : undefined;

    const mpCardToken = body.mpCardToken
      ? String(body.mpCardToken).trim()
      : undefined;
    const mpPaymentMethodId = body.mpPaymentMethodId
      ? String(body.mpPaymentMethodId).trim()
      : undefined;
    const mpIssuerId = body.mpIssuerId
      ? String(body.mpIssuerId).trim()
      : undefined;

    const rawItems = Array.isArray(body.items) ? body.items : [];
    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: "Selecione pelo menos um viajante para efetuar o pagamento." },
        { status: 400 }
      );
    }

    const parsedItems: CheckoutItemInput[] = rawItems.map((entry) => {
      const obj = entry as Record<string, unknown>;
      const kind = obj.paymentKind;
      const validKind: PaymentKind =
        kind === "DEPOSIT" ||
        kind === "INSTALLMENT" ||
        kind === "FULL" ||
        kind === "CUSTOM"
          ? kind
          : "CUSTOM";
      return {
        travelerId: Number(obj.travelerId),
        amountCents: Math.round(Number(obj.amountCents)),
        paymentKind: validKind,
      };
    });

    const seenIds = new Set<number>();
    for (const item of parsedItems) {
      if (
        !Number.isInteger(item.travelerId) ||
        item.travelerId <= 0 ||
        seenIds.has(item.travelerId)
      ) {
        return NextResponse.json(
          { error: "Lista de viajantes inválida ou duplicada." },
          { status: 400 }
        );
      }
      seenIds.add(item.travelerId);
      if (!Number.isInteger(item.amountCents) || item.amountCents <= 0) {
        return NextResponse.json(
          { error: "Todos os valores de pagamento devem ser maiores que zero." },
          { status: 400 }
        );
      }
    }

    const [settings, travelers] = await Promise.all([
      getExcursionSettings(),
      getTravelersWithBalances({ ownerUserId: user.id }),
    ]);
    const receiptCode = generateReceiptCode();
    const byId = new Map(travelers.map((t) => [t.id, t]));

    let totalAmountCents = 0;
    const validatedRows: Array<{
      travelerId: number;
      amountCents: number;
      paymentKind: PaymentKind;
    }> = [];

    for (const item of parsedItems) {
      const traveler = byId.get(item.travelerId);
      if (!traveler) {
        return NextResponse.json(
          { error: "Viajante não encontrado na sua reserva." },
          { status: 403 }
        );
      }

      if (traveler.is_withdrawn) {
        return NextResponse.json(
          {
            error: `${traveler.name} está marcado(a) como desistente e está com o saldo congelado para novos pagamentos.`,
          },
          { status: 400 }
        );
      }

      const availableToPay = Math.max(
        0,
        traveler.total_due_cents -
          traveler.confirmed_paid_cents -
          traveler.pending_cents
      );

      if (availableToPay === 0) {
        if (traveler.pending_cents > 0) {
          return NextResponse.json(
            {
              error: `Já existe um pagamento aguardando confirmação para ${traveler.name}. Confirme ou cancele o pendente antes de gerar outro.`,
            },
            { status: 409 }
          );
        }
        return NextResponse.json(
          {
            error: `${traveler.name} já está com o valor totalmente quitado.`,
          },
          { status: 400 }
        );
      }

      if (item.amountCents > availableToPay) {
        return NextResponse.json(
          {
            error: `O valor informado para ${traveler.name} excede o saldo disponível (${formatBRL(availableToPay)}).`,
          },
          { status: 400 }
        );
      }

      const isFirstPayment =
        traveler.confirmed_paid_cents === 0 && traveler.pending_cents === 0;
      const minAllowed = isFirstPayment
        ? Math.min(settings.min_deposit_cents, availableToPay)
        : Math.min(1000, availableToPay);

      if (item.amountCents < minAllowed) {
        return NextResponse.json(
          {
            error: `Valor mínimo para ${traveler.name} nesta etapa é ${formatBRL(minAllowed)}.`,
          },
          { status: 400 }
        );
      }

      const inferredKind: PaymentKind =
        item.amountCents === traveler.remaining_cents
          ? "FULL"
          : isFirstPayment
            ? "DEPOSIT"
            : item.paymentKind || "INSTALLMENT";

      totalAmountCents += item.amountCents;
      validatedRows.push({
        travelerId: item.travelerId,
        amountCents: item.amountCents,
        paymentKind: inferredKind,
      });
    }

    const origin = new URL(request.url).origin;
    const notificationUrl = `${origin}/api/webhooks/mercadopago`;

    const charge = await createGatewayCharge({
      receiptCode,
      amountCents: totalAmountCents,
      method,
      installments,
      payerName: user.name,
      payerEmail: user.email,
      payerCpf: user.cpf,
      settings,
      notificationUrl,
      cardLast4,
      cardBrand,
      mpCardToken,
      mpPaymentMethodId,
      mpIssuerId,
    });

    const createdPaymentId = await withTransaction(async (tx) => {
      const now = new Date().toISOString();
      const confirmedAt = charge.status === "CONFIRMED" ? now : null;

      const payRes = await tx.queryOne(
        `INSERT INTO payments (
          receipt_code, payer_user_id, method, installments, total_amount_cents,
          status, provider, provider_ref, pix_copy_paste, card_last4, card_brand,
          notes, created_at, confirmed_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        RETURNING id`,
        [
          receiptCode,
          user.id,
          method,
          installments,
          totalAmountCents,
          charge.status,
          charge.provider,
          charge.providerRef,
          charge.pixCopyPaste,
          charge.cardLast4,
          charge.cardBrand,
          notes,
          now,
          confirmedAt,
        ]
      );

      const paymentId = Number(payRes?.id);
      for (const row of validatedRows) {
        await tx.execute(
          `INSERT INTO payment_items (payment_id, traveler_id, amount_cents, payment_kind)
           VALUES ($1, $2, $3, $4)`,
          [paymentId, row.travelerId, row.amountCents, row.paymentKind]
        );
      }

      return paymentId;
    });

    const payment = (
      await getPaymentsWithDetails({ payerUserId: user.id })
    ).find((p) => p.id === createdPaymentId);

    return NextResponse.json(
      { payment, qrDataUrl: charge.qrDataUrl },
      { status: 201 }
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg.startsWith("BAD_REQUEST:")) {
      return NextResponse.json({ error: msg.slice(12) }, { status: 400 });
    }
    console.error("POST /api/payments error:", error);
    return NextResponse.json(
      { error: "Erro ao processar pagamento." },
      { status: 500 }
    );
  }
}
