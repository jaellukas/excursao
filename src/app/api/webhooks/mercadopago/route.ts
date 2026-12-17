import { NextResponse } from "next/server";
import { getDb, getMercadoPagoSecrets, withTransaction } from "@/lib/db";
import {
  fetchMercadoPagoPayment,
  verifyMercadoPagoWebhookSignature,
} from "@/lib/mercadopago";

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const body = (await request.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;

    const dataObj = body.data as { id?: string | number } | undefined;
    const mpPaymentId = String(
      dataObj?.id ??
        url.searchParams.get("data.id") ??
        url.searchParams.get("id") ??
        ""
    ).trim();

    const eventType = String(
      body.type ?? body.topic ?? url.searchParams.get("topic") ?? ""
    );

    if (!mpPaymentId) {
      return NextResponse.json({ received: true });
    }

    if (eventType && !eventType.includes("payment")) {
      return NextResponse.json({ received: true });
    }

    const mp = await getMercadoPagoSecrets();
    if (!mp.accessToken) {
      return NextResponse.json(
        { error: "Mercado Pago Access Token not configured" },
        { status: 500 }
      );
    }

    if (mp.webhookSecret) {
      const valid = verifyMercadoPagoWebhookSignature({
        xSignature: request.headers.get("x-signature"),
        xRequestId: request.headers.get("x-request-id"),
        dataId: mpPaymentId,
        secret: mp.webhookSecret,
      });
      if (!valid) {
        return NextResponse.json(
          { error: "Assinatura do webhook inválida." },
          { status: 401 }
        );
      }
    }

    const mpDetails = await fetchMercadoPagoPayment(mpPaymentId, mp.accessToken);
    const db = await getDb();

    const existing = await db.queryOne(
      `SELECT id, status FROM payments
       WHERE provider_ref = $1 OR receipt_code = $2
       LIMIT 1`,
      [mpDetails.id, mpDetails.externalReference ?? ""]
    );

    if (existing?.id) {
      await withTransaction(async (tx) => {
        if (mpDetails.mappedStatus === "CONFIRMED") {
          await tx.execute(
            "UPDATE payments SET status = 'CONFIRMED', confirmed_at = COALESCE(confirmed_at, $1) WHERE id = $2",
            [new Date().toISOString(), Number(existing.id)]
          );
        } else if (mpDetails.mappedStatus === "CANCELLED") {
          await tx.execute(
            "UPDATE payments SET status = 'CANCELLED' WHERE id = $1",
            [Number(existing.id)]
          );
        }
      });
    }

    return NextResponse.json({ received: true, status: mpDetails.status });
  } catch (error) {
    console.error("POST /api/webhooks/mercadopago error:", error);
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 }
    );
  }
}
