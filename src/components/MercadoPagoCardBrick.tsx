"use client";

import { useEffect, useId, useRef, useState } from "react";

interface CardBrickSubmitData {
  token: string;
  payment_method_id: string;
  issuer_id?: string;
  installments: number;
}

interface MercadoPagoCardBrickProps {
  publicKey: string;
  amountCents: number;
  payerEmail: string;
  payerCpf?: string | null;
  onSubmitCard: (data: CardBrickSubmitData) => Promise<void>;
}

declare global {
  interface Window {
    MercadoPago?: new (
      publicKey: string,
      options?: { locale?: string }
    ) => {
      bricks: () => {
        create: (
          brick: string,
          containerId: string,
          settings: Record<string, unknown>
        ) => Promise<{ unmount: () => void }>;
      };
    };
  }
}

function loadMpSdkScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.MercadoPago) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector(
      'script[src="https://sdk.mercadopago.com/js/v2"]'
    ) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://sdk.mercadopago.com/js/v2";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error("Falha ao carregar SDK do Mercado Pago."));
    document.body.appendChild(script);
  });
}

export default function MercadoPagoCardBrick({
  publicKey,
  amountCents,
  payerEmail,
  payerCpf,
  onSubmitCard,
}: MercadoPagoCardBrickProps) {
  const reactId = useId().replace(/:/g, "");
  const containerId = `mp-card-brick-${reactId}`;
  const submitRef = useRef(onSubmitCard);

  useEffect(() => {
    submitRef.current = onSubmitCard;
  }, [onSubmitCard]);

  const currentKey = `${publicKey}:${amountCents}`;
  const [brickState, setBrickState] = useState<{
    loadedFor: string;
    error: string | null;
  }>({ loadedFor: "", error: null });

  useEffect(() => {
    if (!publicKey || amountCents <= 0) return;

    let cancelled = false;
    let controller: { unmount: () => void } | null = null;

    loadMpSdkScript()
      .then(async () => {
        if (cancelled || !window.MercadoPago) return;
        const mp = new window.MercadoPago(publicKey, { locale: "pt-BR" });
        const bricksBuilder = mp.bricks();

        const container = document.getElementById(containerId);
        if (container) container.innerHTML = "";

        controller = await bricksBuilder.create("cardPayment", containerId, {
          initialization: {
            amount: Number((amountCents / 100).toFixed(2)),
            payer: {
              email: payerEmail,
              ...(payerCpf
                ? {
                    identification: {
                      type: "CPF",
                      number: payerCpf,
                    },
                  }
                : {}),
            },
          },
          customization: {
            visual: {
              style: {
                theme: "default",
              },
            },
          },
          callbacks: {
            onReady: () => {
              if (!cancelled) {
                setBrickState({ loadedFor: currentKey, error: null });
              }
            },
            onSubmit: async (cardData: Record<string, unknown>) => {
              await submitRef.current({
                token: String(cardData.token || ""),
                payment_method_id: String(cardData.payment_method_id || ""),
                issuer_id: cardData.issuer_id
                  ? String(cardData.issuer_id)
                  : undefined,
                installments: Number(cardData.installments || 1),
              });
            },
            onError: (err: unknown) => {
              console.error("Mercado Pago Brick error:", err);
              if (!cancelled) {
                setBrickState({
                  loadedFor: "",
                  error:
                    "Não foi possível carregar o formulário de cartão do Mercado Pago. Verifique a Public Key.",
                });
              }
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setBrickState({
            loadedFor: "",
            error: "Falha ao carregar o SDK do Mercado Pago.",
          });
        }
      });

    return () => {
      cancelled = true;
      try {
        controller?.unmount();
      } catch {
        // ignore unmount race
      }
    };
  }, [publicKey, amountCents, payerEmail, payerCpf, containerId, currentKey]);

  if (!publicKey) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        A Public Key do Mercado Pago ainda não foi configurada pelo organizador.
        Você pode pagar via Pix ou avisar o organizador.
      </div>
    );
  }

  const ready = brickState.loadedFor === currentKey;

  return (
    <div className="space-y-2">
      {brickState.error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {brickState.error}
        </div>
      )}
      {!ready && !brickState.error && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
          Carregando formulário seguro do Mercado Pago...
        </div>
      )}
      <div id={containerId} />
    </div>
  );
}
