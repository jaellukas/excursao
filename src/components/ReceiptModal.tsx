"use client";

import { CheckCircle2, Clock, Printer, X, XCircle } from "lucide-react";
import { PaymentWithDetails } from "@/lib/db";
import { formatBRL, formatCpf, formatDateTimeBR, formatPhone } from "@/lib/format";

interface ReceiptModalProps {
  payment: PaymentWithDetails | null;
  excursionTitle: string;
  receiverName: string;
  receiverBank: string;
  pixKey: string;
  onClose: () => void;
}

const KIND_LABEL: Record<string, string> = {
  FULL: "Quitação / Saldo",
  DEPOSIT: "Entrada / Sinal",
  INSTALLMENT: "Parcela",
  CUSTOM: "Pagamento parcial",
};

export default function ReceiptModal({
  payment,
  excursionTitle,
  receiverName,
  receiverBank,
  pixKey,
  onClose,
}: ReceiptModalProps) {
  if (!payment) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="no-print flex items-center justify-between border-b border-slate-200 px-5 py-4 bg-slate-50">
          <h3 className="font-semibold text-slate-900">
            Comprovante de Pagamento
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 cursor-pointer"
              aria-label="Fechar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="flex items-start justify-between gap-4 border-b border-dashed border-slate-300 pb-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-teal-700">
                ExcursãoPay
              </p>
              <h4 className="text-lg font-bold text-slate-900 mt-0.5">
                {excursionTitle}
              </h4>
              <p className="text-xs text-slate-500 mt-1">
                Código: <span className="font-mono font-semibold text-slate-800">{payment.receipt_code}</span>
              </p>
            </div>
            <div className="text-right">
              {payment.status === "CONFIRMED" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Confirmado
                </span>
              )}
              {payment.status === "PENDING" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                  <Clock className="h-3.5 w-3.5" /> Aguardando
                </span>
              )}
              {payment.status === "CANCELLED" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-800">
                  <XCircle className="h-3.5 w-3.5" /> Cancelado
                </span>
              )}
              <p className="text-xl font-bold text-slate-900 mt-2">
                {formatBRL(payment.total_amount_cents)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <p className="text-slate-500">Pagador (Titular)</p>
              <p className="font-semibold text-slate-900 mt-0.5">
                {payment.payer_name}
              </p>
              {payment.payer_cpf && (
                <p className="text-slate-600 mt-0.5">
                  CPF: {formatCpf(payment.payer_cpf)}
                </p>
              )}
              <p className="text-slate-600">{formatPhone(payment.payer_phone)}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
              <p className="text-slate-500">Conta Recebedora</p>
              <p className="font-semibold text-slate-900 mt-0.5">{receiverName}</p>
              <p className="text-slate-600 mt-0.5">{receiverBank}</p>
              <p className="text-slate-600 truncate">Chave: {pixKey}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs border-y border-slate-200 py-3">
            <div>
              <span className="text-slate-500">Forma de pagamento:</span>
              <p className="font-medium text-slate-900 mt-0.5">
                {payment.method === "PIX"
                  ? "Pix"
                  : `Cartão de Crédito (${payment.installments}x${payment.card_last4 ? ` • final ${payment.card_last4}` : ""})`}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Data de confirmação:</span>
              <p className="font-medium text-slate-900 mt-0.5">
                {payment.confirmed_at
                  ? formatDateTimeBR(payment.confirmed_at)
                  : formatDateTimeBR(payment.created_at)}
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
              Viajantes contemplados neste pagamento
            </p>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {payment.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      {item.traveler_name}
                      <span className="ml-2 text-xs font-normal text-slate-500">
                        ({item.is_titular ? "Titular" : "Acompanhante"})
                      </span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {KIND_LABEL[item.payment_kind] || item.payment_kind}
                    </p>
                  </div>
                  <p className="font-semibold text-slate-900">
                    {formatBRL(item.amount_cents)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {payment.confirmed_by_name && (
            <p className="text-xs text-emerald-800 bg-emerald-50 rounded-lg px-3 py-2 border border-emerald-200">
              <span className="font-semibold">Baixa confirmada por:</span>{" "}
              {payment.confirmed_by_name}
            </p>
          )}

          {payment.notes && (
            <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-3 border border-slate-100">
              <span className="font-semibold">Observação:</span> {payment.notes}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
