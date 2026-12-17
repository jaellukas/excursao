import {
  ExcursionSettings,
  getMercadoPagoSecrets,
  PaymentMethod,
} from "./db";
import {
  createMercadoPagoCard,
  createMercadoPagoPix,
} from "./mercadopago";
import { buildPixCopyPaste, generatePixQrDataUrl } from "./pix";

export interface GatewayChargeInput {
  receiptCode: string;
  amountCents: number;
  method: PaymentMethod;
  installments: number;
  payerName: string;
  payerEmail: string;
  payerCpf: string | null;
  settings: ExcursionSettings;
  notificationUrl?: string;
  cardLast4?: string;
  cardBrand?: string;
  mpCardToken?: string;
  mpPaymentMethodId?: string;
  mpIssuerId?: string;
}

export interface GatewayChargeResult {
  provider: string;
  providerRef: string;
  status: "PENDING" | "CONFIRMED";
  pixCopyPaste: string | null;
  qrDataUrl: string | null;
  cardLast4: string | null;
  cardBrand: string | null;
}

export async function createGatewayCharge(
  input: GatewayChargeInput
): Promise<GatewayChargeResult> {
  const mp = await getMercadoPagoSecrets();

  if (mp.mode === "MERCADOPAGO") {
    if (!mp.accessToken) {
      throw new Error(
        "BAD_REQUEST:Access Token do Mercado Pago não configurado. Configure em /admin > Configurações & Pix."
      );
    }

    const description = `${input.settings.title} (${input.receiptCode})`;

    if (input.method === "PIX") {
      const res = await createMercadoPagoPix({
        accessToken: mp.accessToken,
        receiptCode: input.receiptCode,
        amountCents: input.amountCents,
        description,
        payerName: input.payerName,
        payerEmail: input.payerEmail,
        payerCpf: input.payerCpf,
        notificationUrl: input.notificationUrl,
      });

      const qrDataUrl = res.pixQrBase64
        ? `data:image/png;base64,${res.pixQrBase64}`
        : res.pixCopyPaste
          ? await generatePixQrDataUrl(res.pixCopyPaste)
          : null;

      return {
        provider: "MERCADOPAGO",
        providerRef: res.id,
        status: res.mappedStatus === "CONFIRMED" ? "CONFIRMED" : "PENDING",
        pixCopyPaste: res.pixCopyPaste,
        qrDataUrl,
        cardLast4: null,
        cardBrand: null,
      };
    }

    if (!input.mpCardToken || !input.mpPaymentMethodId) {
      throw new Error(
        "BAD_REQUEST:Token do cartão Mercado Pago ausente. Preencha o formulário do cartão."
      );
    }

    const res = await createMercadoPagoCard({
      accessToken: mp.accessToken,
      receiptCode: input.receiptCode,
      amountCents: input.amountCents,
      description,
      token: input.mpCardToken,
      paymentMethodId: input.mpPaymentMethodId,
      issuerId: input.mpIssuerId,
      installments: input.installments,
      payerName: input.payerName,
      payerEmail: input.payerEmail,
      payerCpf: input.payerCpf,
      notificationUrl: input.notificationUrl,
    });

    return {
      provider: "MERCADOPAGO",
      providerRef: res.id,
      status: res.mappedStatus === "CONFIRMED" ? "CONFIRMED" : "PENDING",
      pixCopyPaste: null,
      qrDataUrl: null,
      cardLast4: res.cardLast4 || input.cardLast4 || null,
      cardBrand: res.cardBrand || input.cardBrand || null,
    };
  }

  if (mp.mode === "DIRECT_PIX") {
    if (input.method !== "PIX") {
      throw new Error(
        "BAD_REQUEST:No modo Pix Direto, apenas pagamentos via Pix estão disponíveis."
      );
    }

    const pixCopyPaste = buildPixCopyPaste({
      pixKey: input.settings.pix_key,
      receiverName: input.settings.receiver_name,
      receiverCity: "SAO PAULO",
      amountCents: input.amountCents,
      txId: input.receiptCode,
      description: input.settings.title,
    });
    const qrDataUrl = await generatePixQrDataUrl(pixCopyPaste);

    return {
      provider: "DIRECT_PIX",
      providerRef: `DIRECT-PIX-${input.receiptCode}`,
      status: "PENDING",
      pixCopyPaste,
      qrDataUrl,
      cardLast4: null,
      cardBrand: null,
    };
  }

  // Local Simulation mode
  if (input.method === "PIX") {
    const pixCopyPaste = buildPixCopyPaste({
      pixKey: input.settings.pix_key,
      receiverName: input.settings.receiver_name,
      receiverCity: "SAO PAULO",
      amountCents: input.amountCents,
      txId: input.receiptCode,
      description: input.settings.title,
    });
    const qrDataUrl = await generatePixQrDataUrl(pixCopyPaste);

    return {
      provider: "SIMULATION",
      providerRef: `SIM-PIX-${input.receiptCode}`,
      status: "PENDING",
      pixCopyPaste,
      qrDataUrl,
      cardLast4: null,
      cardBrand: null,
    };
  }

  return {
    provider: "SIMULATION",
    providerRef: `SIM-CARD-${input.receiptCode}`,
    status: "CONFIRMED",
    pixCopyPaste: null,
    qrDataUrl: null,
    cardLast4: input.cardLast4 ?? null,
    cardBrand: input.cardBrand ?? null,
  };
}
