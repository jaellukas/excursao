import { createHmac, timingSafeEqual } from "node:crypto";

export interface MercadoPagoPaymentResult {
  id: string;
  status: string;
  statusDetail: string;
  mappedStatus: "PENDING" | "CONFIRMED" | "CANCELLED";
  externalReference: string | null;
  pixCopyPaste: string | null;
  pixQrBase64: string | null;
  cardLast4: string | null;
  cardBrand: string | null;
}

function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  const firstName = parts[0] || "Passageiro";
  const lastName = parts.slice(1).join(" ") || "Excursao";
  return { firstName, lastName };
}

export function mapMercadoPagoStatus(
  mpStatus: string
): "PENDING" | "CONFIRMED" | "CANCELLED" {
  switch (mpStatus) {
    case "approved":
    case "authorized":
      return "CONFIRMED";
    case "rejected":
    case "cancelled":
    case "refunded":
    case "charged_back":
      return "CANCELLED";
    default:
      return "PENDING";
  }
}

export function translateMercadoPagoRejection(detail?: string): string {
  switch (detail) {
    case "cc_rejected_insufficient_amount":
      return "Cartão recusado por saldo insuficiente.";
    case "cc_rejected_bad_filled_card_number":
    case "cc_rejected_bad_filled_date":
    case "cc_rejected_bad_filled_security_code":
    case "cc_rejected_bad_filled_other":
      return "Dados do cartão inválidos. Confira número, validade e CVV.";
    case "cc_rejected_call_for_authorize":
      return "Pagamento não autorizado pelo banco emissor. Ligue para a operadora do cartão.";
    case "cc_rejected_high_risk":
      return "Pagamento recusado por segurança pelo Mercado Pago.";
    case "cc_rejected_max_attempts":
      return "Limite de tentativas excedido para este cartão.";
    default:
      return "Pagamento recusado pelo Mercado Pago. Tente outro cartão ou pague via Pix.";
  }
}

function parseMpResponse(data: Record<string, unknown>): MercadoPagoPaymentResult {
  const status = String(data.status || "pending");
  const statusDetail = String(data.status_detail || "");
  const poi = data.point_of_interaction as
    | { transaction_data?: { qr_code?: string; qr_code_base64?: string } }
    | undefined;
  const card = data.card as { last_four_digits?: string } | undefined;

  return {
    id: String(data.id),
    status,
    statusDetail,
    mappedStatus: mapMercadoPagoStatus(status),
    externalReference: data.external_reference
      ? String(data.external_reference)
      : null,
    pixCopyPaste: poi?.transaction_data?.qr_code || null,
    pixQrBase64: poi?.transaction_data?.qr_code_base64 || null,
    cardLast4: card?.last_four_digits || null,
    cardBrand: data.payment_method_id ? String(data.payment_method_id) : null,
  };
}

export async function createMercadoPagoPix(input: {
  accessToken: string;
  receiptCode: string;
  amountCents: number;
  description: string;
  payerName: string;
  payerEmail: string;
  payerCpf: string | null;
  notificationUrl?: string;
}): Promise<MercadoPagoPaymentResult> {
  const { firstName, lastName } = splitName(input.payerName);
  const body: Record<string, unknown> = {
    transaction_amount: Number((input.amountCents / 100).toFixed(2)),
    description: input.description.slice(0, 200),
    payment_method_id: "pix",
    external_reference: input.receiptCode,
    payer: {
      email: input.payerEmail,
      first_name: firstName,
      last_name: lastName,
      ...(input.payerCpf
        ? { identification: { type: "CPF", number: input.payerCpf } }
        : {}),
    },
  };

  if (input.notificationUrl?.startsWith("https://")) {
    body.notification_url = input.notificationUrl;
  }

  const res = await fetch("https://api.mercadopago.com/v1/payments", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${input.accessToken}`,
      "X-Idempotency-Key": input.receiptCode,
    },
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    const errMsg =
      typeof data.message === "string"
        ? data.message
        : "Erro ao criar Pix no Mercado Pago.";
    throw new Error(`BAD_REQUEST:${errMsg}`);
  }

  return parseMpResponse(data);
}

export async function createMercadoPagoCard(input: {
  accessToken: string;
  receiptCode: string;
  amountCents: number;
  description: string;
  token: string;
  paymentMethodId: string;
  issuerId?: string;
  installments: number;
  payerName: string;
  payerEmail: string;
  payerCpf: string | null;
  notificationUrl?: string;
}): Promise<MercadoPagoPaymentResult> {
  const { firstName, lastName } = splitName(input.payerName);
  const body: Record<string, unknown> = {
    transaction_amount: Number((input.amountCents / 100).toFixed(2)),
    token: input.token,
    description: input.description.slice(0, 200),
    installments: input.installments,
    payment_method_id: input.paymentMethodId,
    ...(input.issuerId ? { issuer_id: Number(input.issuerId) } : {}),
    external_reference: input.receiptCode,
    payer: {
      email: input.payerEmail,
      first_name: firstName,
      last_name: lastName,
      ...(input.payerCpf
        ? { identification: { type: "CPF", number: input.payerCpf } }
        : {}),
    },
  };

  if (input.notificationUrl?.startsWith("https://")) {
    body.notification_url = input.notificationUrl;
  }

  const res = await fetch("https://api.mercadopago.com/v1/payments", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${input.accessToken}`,
      "X-Idempotency-Key": input.receiptCode,
    },
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    const errMsg =
      typeof data.message === "string"
        ? data.message
        : "Erro ao processar cartão no Mercado Pago.";
    throw new Error(`BAD_REQUEST:${errMsg}`);
  }

  const parsed = parseMpResponse(data);
  if (parsed.mappedStatus === "CANCELLED") {
    throw new Error(
      `BAD_REQUEST:${translateMercadoPagoRejection(parsed.statusDetail)}`
    );
  }
  return parsed;
}

export async function fetchMercadoPagoPayment(
  mpPaymentId: string,
  accessToken: string
): Promise<MercadoPagoPaymentResult> {
  const res = await fetch(
    `https://api.mercadopago.com/v1/payments/${encodeURIComponent(mpPaymentId)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    }
  );

  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error("Não foi possível consultar o pagamento no Mercado Pago.");
  }

  return parseMpResponse(data);
}

export function verifyMercadoPagoWebhookSignature(input: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string;
  secret: string;
}): boolean {
  if (!input.xSignature || !input.xRequestId || !input.secret) return false;
  let ts = "";
  let v1 = "";
  for (const part of input.xSignature.split(",")) {
    const [k, v] = part.split("=");
    if (k?.trim() === "ts") ts = (v || "").trim();
    if (k?.trim() === "v1") v1 = (v || "").trim();
  }
  if (!ts || !v1) return false;

  const manifest = `id:${input.dataId};request-id:${input.xRequestId};ts:${ts};`;
  const computed = createHmac("sha256", input.secret)
    .update(manifest)
    .digest("hex");

  const a = Buffer.from(computed);
  const b = Buffer.from(v1);
  return a.length === b.length && timingSafeEqual(a, b);
}
