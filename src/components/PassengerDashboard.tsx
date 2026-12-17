"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  FileText,
  LogOut,
  Plus,
  QrCode,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import {
  PaymentKind,
  PaymentMethod,
  PaymentWithDetails,
  TravelerWithBalance,
} from "@/lib/db";
import {
  formatBRL,
  formatCpf,
  formatDateBR,
  formatDateTimeBR,
  formatPhone,
  parseBRLToCents,
} from "@/lib/format";
import ReceiptModal from "./ReceiptModal";
import MercadoPagoCardBrick from "./MercadoPagoCardBrick";

interface ExcursionSummary {
  title: string;
  destination: string;
  departure_date: string;
  return_date: string;
  price_per_person_cents: number;
  min_deposit_cents: number;
  available_seats: number;
  boarding_points: string[];
  receiver_name: string;
  receiver_bank: string;
  pix_key: string;
  payment_mode: string;
  mp_public_key?: string;
}

interface PassengerDashboardProps {
  user: {
    id: number;
    name: string;
    email: string;
    cpf?: string | null;
    role: string;
  };
  excursion: ExcursionSummary;
  initialTravelers: TravelerWithBalance[];
  initialPayments: PaymentWithDetails[];
}

interface LineSelection {
  selected: boolean;
  mode: "FULL" | "DEPOSIT" | "CUSTOM";
  customInput: string;
}

function maskCpf(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

function maskPhone(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function buildDefaultSelection(
  travelers: TravelerWithBalance[],
  minDepositCents: number
): Record<number, LineSelection> {
  const map: Record<number, LineSelection> = {};
  for (const t of travelers) {
    const avail = Math.max(
      0,
      t.total_due_cents - t.confirmed_paid_cents - t.pending_cents
    );
    const canDeposit =
      t.confirmed_paid_cents === 0 &&
      t.pending_cents === 0 &&
      avail > minDepositCents;
    map[t.id] = {
      selected: avail > 0,
      mode: "FULL",
      customInput: ((canDeposit ? minDepositCents : avail) / 100)
        .toFixed(2)
        .replace(".", ","),
    };
  }
  return map;
}

export default function PassengerDashboard({
  user,
  excursion,
  initialTravelers,
  initialPayments,
}: PassengerDashboardProps) {
  const [travelers, setTravelers] =
    useState<TravelerWithBalance[]>(initialTravelers);
  const [payments, setPayments] =
    useState<PaymentWithDetails[]>(initialPayments);
  const [selections, setSelections] = useState<Record<number, LineSelection>>(
    () => buildDefaultSelection(initialTravelers, excursion.min_deposit_cents)
  );

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  // Add/Edit companion modal
  const [travelerModalOpen, setTravelerModalOpen] = useState(false);
  const [editingTraveler, setEditingTraveler] =
    useState<TravelerWithBalance | null>(null);
  const [formName, setFormName] = useState("");
  const [formCpf, setFormCpf] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formAge, setFormAge] = useState("");
  const [formBoarding, setFormBoarding] = useState(
    excursion.boarding_points[0] || ""
  );
  const [formNotes, setFormNotes] = useState("");

  // Payment form state
  const [method, setMethod] = useState<PaymentMethod>("PIX");
  const [installments, setInstallments] = useState(1);
  const [paymentNotes, setPaymentNotes] = useState("");
  const [cardHolder, setCardHolder] = useState(user.name);
  const [cardNumber, setCardNumber] = useState("4532 •••• •••• 8891");
  const [cardExpiry, setCardExpiry] = useState("08/30");
  const [cardCvv, setCardCvv] = useState("123");

  // Pix modal & Receipt modal
  const [activePix, setActivePix] = useState<{
    payment: PaymentWithDetails;
    qrDataUrl: string | null;
  } | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofNote, setProofNote] = useState("");
  const [proofError, setProofError] = useState<string | null>(null);
  const [receiptPayment, setReceiptPayment] =
    useState<PaymentWithDetails | null>(null);

  const refreshData = useCallback(async () => {
    const [tRes, pRes] = await Promise.all([
      fetch("/api/travelers"),
      fetch("/api/payments"),
    ]);
    if (tRes.ok && pRes.ok) {
      const tJson = (await tRes.json()) as { travelers: TravelerWithBalance[] };
      const pJson = (await pRes.json()) as { payments: PaymentWithDetails[] };
      setTravelers(tJson.travelers);
      setPayments(pJson.payments);
      setSelections(
        buildDefaultSelection(tJson.travelers, excursion.min_deposit_cents)
      );
    }
  }, [excursion.min_deposit_cents]);

  const groupTotals = useMemo(() => {
    return travelers.reduce(
      (acc, t) => {
        acc.due += t.is_withdrawn ? t.confirmed_paid_cents : t.total_due_cents;
        acc.paid += t.confirmed_paid_cents;
        acc.pending += t.pending_cents;
        acc.remaining += t.remaining_cents;
        if (t.is_withdrawn) acc.withdrawn += 1;
        else if (t.total_due_cents === 0) acc.exempt += 1;
        else acc.paying += 1;
        return acc;
      },
      {
        due: 0,
        paid: 0,
        pending: 0,
        remaining: 0,
        exempt: 0,
        paying: 0,
        withdrawn: 0,
      }
    );
  }, [travelers]);

  const payableTravelers = useMemo(
    () =>
      travelers.filter(
        (t) =>
          !t.is_withdrawn &&
          t.total_due_cents - t.confirmed_paid_cents - t.pending_cents > 0
      ),
    [travelers]
  );

  const checkoutItems = useMemo(() => {
    const items: Array<{
      traveler: TravelerWithBalance;
      amountCents: number;
      paymentKind: PaymentKind;
      availableCents: number;
    }> = [];

    for (const t of payableTravelers) {
      const sel = selections[t.id];
      if (!sel || !sel.selected) continue;
      const availableCents = Math.max(
        0,
        t.total_due_cents - t.confirmed_paid_cents - t.pending_cents
      );
      const isFirst =
        t.confirmed_paid_cents === 0 && t.pending_cents === 0;
      const canDeposit =
        isFirst && availableCents > excursion.min_deposit_cents;

      let amountCents = availableCents;
      let paymentKind: PaymentKind = "FULL";

      if (sel.mode === "DEPOSIT" && canDeposit) {
        amountCents = excursion.min_deposit_cents;
        paymentKind = "DEPOSIT";
      } else if (sel.mode === "CUSTOM") {
        amountCents = parseBRLToCents(sel.customInput);
        paymentKind =
          amountCents === availableCents
            ? "FULL"
            : isFirst
              ? "DEPOSIT"
              : "INSTALLMENT";
      }

      items.push({ traveler: t, amountCents, paymentKind, availableCents });
    }
    return items;
  }, [payableTravelers, selections, excursion.min_deposit_cents]);

  const checkoutTotalCents = useMemo(
    () => checkoutItems.reduce((sum, i) => sum + i.amountCents, 0),
    [checkoutItems]
  );

  function openAddCompanion() {
    setEditingTraveler(null);
    setFormName("");
    setFormCpf("");
    setFormPhone("");
    setFormAge("");
    setFormBoarding(excursion.boarding_points[0] || "");
    setFormNotes("");
    setTravelerModalOpen(true);
  }

  function openEditTraveler(t: TravelerWithBalance) {
    setEditingTraveler(t);
    setFormName(t.name);
    setFormCpf(t.cpf ? formatCpf(t.cpf) : "");
    setFormPhone(t.phone ? formatPhone(t.phone) : "");
    setFormAge(t.age !== null ? String(t.age) : "");
    setFormBoarding(t.boarding_point);
    setFormNotes(t.notes || "");
    setTravelerModalOpen(true);
  }

  async function handleSaveTraveler(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const url = editingTraveler
        ? `/api/travelers/${editingTraveler.id}`
        : "/api/travelers";
      const httpMethod = editingTraveler ? "PATCH" : "POST";
      const parsedAge = formAge.trim() !== "" ? Number(formAge) : undefined;
      const res = await fetch(url, {
        method: httpMethod,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName,
          cpf: formCpf,
          phone: formPhone,
          age: parsedAge,
          boardingPoint: formBoarding,
          notes: formNotes,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Erro ao salvar viajante.",
        });
        return;
      }
      setTravelerModalOpen(false);
      await refreshData();
      setFeedback({
        type: "success",
        text: editingTraveler
          ? "Dados do viajante atualizados."
          : "Acompanhante adicionado à sua reserva!",
      });
    } catch {
      setFeedback({ type: "error", text: "Falha de conexão." });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCompanion(t: TravelerWithBalance) {
    if (!confirm(`Remover ${t.name} da sua reserva?`)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/travelers/${t.id}`, { method: "DELETE" });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Não foi possível remover.",
        });
        return;
      }
      await refreshData();
      setFeedback({ type: "success", text: `${t.name} removido da reserva.` });
    } catch {
      setFeedback({ type: "error", text: "Falha de conexão." });
    } finally {
      setBusy(false);
    }
  }

  function applyQuickPreset(preset: "ALL_FULL" | "ALL_DEPOSIT") {
    const next: Record<number, LineSelection> = { ...selections };
    for (const t of payableTravelers) {
      const avail = Math.max(
        0,
        t.total_due_cents - t.confirmed_paid_cents - t.pending_cents
      );
      const canDeposit =
        t.confirmed_paid_cents === 0 &&
        t.pending_cents === 0 &&
        avail > excursion.min_deposit_cents;

      next[t.id] = {
        selected: true,
        mode: preset === "ALL_DEPOSIT" && canDeposit ? "DEPOSIT" : "FULL",
        customInput: (
          (preset === "ALL_DEPOSIT" && canDeposit
            ? excursion.min_deposit_cents
            : avail) / 100
        )
          .toFixed(2)
          .replace(".", ","),
      };
    }
    setSelections(next);
  }

  async function submitCheckout(mpCard?: {
    token: string;
    payment_method_id: string;
    issuer_id?: string;
    installments: number;
  }) {
    if (checkoutItems.length === 0) {
      setFeedback({
        type: "error",
        text: "Selecione pelo menos um viajante para pagar.",
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const digitsCard = cardNumber.replace(/\D/g, "");
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method,
          installments:
            method === "CARD"
              ? mpCard?.installments ?? installments
              : 1,
          notes: paymentNotes,
          cardLast4:
            method === "CARD" && !mpCard
              ? digitsCard.slice(-4) || "8891"
              : undefined,
          cardBrand: method === "CARD" && !mpCard ? "Visa" : undefined,
          mpCardToken: mpCard?.token,
          mpPaymentMethodId: mpCard?.payment_method_id,
          mpIssuerId: mpCard?.issuer_id,
          items: checkoutItems.map((i) => ({
            travelerId: i.traveler.id,
            amountCents: i.amountCents,
            paymentKind: i.paymentKind,
          })),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        payment?: PaymentWithDetails;
        qrDataUrl?: string | null;
      };
      if (!res.ok || !data.payment) {
        setFeedback({
          type: "error",
          text: data.error || "Não foi possível gerar o pagamento.",
        });
        return;
      }

      setPaymentNotes("");
      await refreshData();

      if (data.payment.status === "PENDING") {
        setActivePix({
          payment: data.payment,
          qrDataUrl: data.qrDataUrl ?? null,
        });
      } else {
        setReceiptPayment(data.payment);
        setFeedback({
          type: "success",
          text: `Pagamento ${data.payment.receipt_code} confirmado com sucesso!`,
        });
      }
    } catch {
      setFeedback({ type: "error", text: "Falha de conexão no checkout." });
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    await submitCheckout();
  }

  const handleSyncMercadoPago = useCallback(
    async (paymentId: number, silent = false) => {
      if (!silent) setBusy(true);
      try {
        const res = await fetch(`/api/payments/${paymentId}/sync`, {
          method: "POST",
        });
        const data = (await res.json()) as {
          error?: string;
          payment?: PaymentWithDetails;
        };
        if (res.ok && data.payment) {
          if (data.payment.status === "CONFIRMED") {
            setActivePix(null);
            await refreshData();
            setReceiptPayment(data.payment);
            setFeedback({
              type: "success",
              text: `Pix ${data.payment.receipt_code} confirmado pelo Mercado Pago!`,
            });
          } else if (data.payment.status === "CANCELLED") {
            setActivePix(null);
            await refreshData();
            setFeedback({
              type: "error",
              text: "Este pagamento foi cancelado ou expirou no Mercado Pago.",
            });
          } else if (!silent) {
            setFeedback({
              type: "error",
              text: "Pagamento ainda aguardando compensação no Mercado Pago. Tente novamente em alguns segundos.",
            });
          }
        }
      } finally {
        if (!silent) setBusy(false);
      }
    },
    [refreshData]
  );

  useEffect(() => {
    if (
      !activePix ||
      activePix.payment.provider !== "MERCADOPAGO" ||
      activePix.payment.status !== "PENDING"
    ) {
      return;
    }
    const timer = setInterval(() => {
      void handleSyncMercadoPago(activePix.payment.id, true);
    }, 5000);
    return () => clearInterval(timer);
  }, [activePix, handleSyncMercadoPago]);

  async function handleOpenPendingPix(paymentId: number) {
    setBusy(true);
    try {
      const res = await fetch(`/api/payments/${paymentId}`);
      if (res.ok) {
        const data = (await res.json()) as {
          payment: PaymentWithDetails;
          qrDataUrl: string | null;
        };
        setProofFile(null);
        setProofNote("");
        setProofError(null);
        setActivePix(data);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitProof(e: React.FormEvent, paymentId: number) {
    e.preventDefault();
    setBusy(true);
    setProofError(null);
    try {
      const fd = new FormData();
      if (proofFile) fd.append("file", proofFile);
      if (proofNote.trim()) fd.append("note", proofNote.trim());

      const res = await fetch(`/api/payments/${paymentId}/submit-proof`, {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as {
        error?: string;
        payment?: PaymentWithDetails;
      };
      if (!res.ok || !data.payment) {
        setProofError(data.error || "Erro ao confirmar aviso de pagamento.");
        return;
      }

      const hadFile = Boolean(proofFile);
      setProofFile(null);
      setProofNote("");
      setActivePix((prev) =>
        prev ? { ...prev, payment: data.payment! } : null
      );
      await refreshData();
      setFeedback({
        type: "success",
        text: hadFile
          ? `Comprovante do pagamento ${data.payment.receipt_code} enviado! Aguardando baixa de um organizador.`
          : `Aviso de pagamento ${data.payment.receipt_code} registrado! Aguardando baixa de um organizador.`,
      });
    } catch {
      setProofError("Falha de conexão ao enviar comprovante.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateConfirm(paymentId: number) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/payments/${paymentId}/confirm`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        error?: string;
        payment?: PaymentWithDetails;
      };
      if (!res.ok || !data.payment) {
        setFeedback({
          type: "error",
          text: data.error || "Erro ao confirmar pagamento.",
        });
        return;
      }
      setActivePix(null);
      await refreshData();
      setReceiptPayment(data.payment);
      setFeedback({
        type: "success",
        text: `Pix ${data.payment.receipt_code} confirmado! Valor creditado na conta do organizador.`,
      });
    } catch {
      setFeedback({ type: "error", text: "Falha de conexão." });
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelPayment(paymentId: number) {
    if (!confirm("Cancelar este pagamento pendente?")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/payments/${paymentId}/cancel`, {
        method: "POST",
      });
      if (res.ok) {
        setActivePix(null);
        await refreshData();
        setFeedback({ type: "success", text: "Pagamento cancelado." });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    try {
      await fetch("/api/auth/session", { method: "POST", cache: "no-store" });
    } finally {
      window.location.replace("/?tab=login");
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
              <Bus className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 leading-tight">
                {excursion.title}
              </p>
              <p className="text-[11px] text-slate-500">
                {excursion.destination} • {formatDateBR(excursion.departure_date)}
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-slate-600">
              Olá, <strong className="text-slate-900">{user.name}</strong>
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      <main className="no-print mx-auto max-w-6xl px-4 py-6 space-y-6">
        {feedback && (
          <div
            className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-current opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Group Financial Summary */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs text-slate-500 flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-teal-700" />
              Viajantes no grupo
            </p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900">
              {travelers.length}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Você + {Math.max(0, travelers.length - 1)} acompanhante(s)
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs text-slate-500">Valor total do grupo</p>
            <p className="mt-1.5 text-2xl font-bold text-slate-900">
              {formatBRL(groupTotals.due)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {groupTotals.paying} pagante(s)
              {groupTotals.exempt > 0
                ? ` • ${groupTotals.exempt} isento(s) (< 6 anos)`
                : ` • ${formatBRL(excursion.price_per_person_cents)} / pessoa`}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-xs">
            <p className="text-xs text-emerald-800">Já pago (confirmado)</p>
            <p className="mt-1.5 text-2xl font-bold text-emerald-700">
              {formatBRL(groupTotals.paid)}
            </p>
            {groupTotals.pending > 0 && (
              <p className="text-[11px] text-amber-700 font-medium mt-0.5">
                + {formatBRL(groupTotals.pending)} aguardando Pix
              </p>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <p className="text-xs text-slate-500">Saldo restante</p>
            <p
              className={`mt-1.5 text-2xl font-bold ${
                groupTotals.remaining === 0
                  ? "text-emerald-700"
                  : "text-amber-700"
              }`}
            >
              {formatBRL(groupTotals.remaining)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {groupTotals.remaining === 0
                ? "Tudo quitado!"
                : "Pague total ou em parcelas"}
            </p>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left column: Travelers + Payment History */}
          <div className="lg:col-span-7 space-y-6">
            {/* Travelers & Companions */}
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Passageiros da sua Reserva
                  </h2>
                  <p className="text-xs text-slate-500">
                    Adicione acompanhantes para reservar vagas e pagar por todos
                    aqui. Crianças <strong>menores de 6 anos</strong> são
                    isentas (R$ 0,00, não somadas no total).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openAddCompanion}
                  disabled={excursion.available_seats === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  Adicionar Acompanhante
                </button>
              </div>

              <div className="space-y-3">
                {travelers.map((t) => {
                  const pct =
                    t.total_due_cents > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (t.confirmed_paid_cents / t.total_due_cents) * 100
                          )
                        )
                      : 100;
                  return (
                    <div
                      key={t.id}
                      className="rounded-2xl border border-slate-200 p-4 hover:border-slate-300 transition"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-slate-900">
                              {t.name}
                            </h3>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                t.is_titular
                                  ? "bg-teal-100 text-teal-800"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {t.is_titular ? "Titular (Você)" : "Acompanhante"}
                            </span>
                            {t.age !== null ? (
                              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                                {t.age} {t.age === 1 ? "ano" : "anos"}
                              </span>
                            ) : (
                              t.age_group === "CHILD" && (
                                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                                  Criança
                                </span>
                              )
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            Embarque: {t.boarding_point}
                            {t.cpf ? ` • CPF: ${formatCpf(t.cpf)}` : ""}
                          </p>
                          {t.notes && (
                            <p className="text-xs text-slate-500 mt-0.5">
                              Obs: {t.notes}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                              t.is_withdrawn
                                ? "bg-rose-100 text-rose-800"
                                : t.total_due_cents === 0 ||
                                    t.payment_status === "QUITADO"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : t.payment_status === "PARCIAL"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {t.is_withdrawn
                              ? "Desistente (congelado)"
                              : t.total_due_cents === 0
                                ? "Isento (< 6 anos)"
                                : t.payment_status === "QUITADO"
                                  ? "Quitado"
                                  : t.payment_status === "PARCIAL"
                                    ? "Parcial"
                                    : "Pendente"}
                          </span>
                          {!t.is_withdrawn && (
                            <button
                              type="button"
                              onClick={() => openEditTraveler(t)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
                              title="Editar dados"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                          )}
                          {!t.is_titular &&
                            !t.is_withdrawn &&
                            t.confirmed_paid_cents === 0 &&
                            t.pending_cents === 0 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteCompanion(t)}
                                className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 cursor-pointer"
                                title="Remover acompanhante"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                        </div>
                      </div>

                      {t.is_withdrawn ? (
                        <div className="mt-3 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-900">
                          Desistente — valor pago retido (
                          <strong>{formatBRL(t.confirmed_paid_cents)}</strong>)
                          sem estorno e saldo congelado, sem opção de novos
                          pagamentos.
                        </div>
                      ) : t.total_due_cents === 0 ? (
                        <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between text-xs">
                          <span className="text-slate-600">
                            Criança menor de 6 anos — passagem não cobrada
                          </span>
                          <strong className="text-emerald-700">R$ 0,00</strong>
                        </div>
                      ) : (
                        <div className="mt-3">
                          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                t.payment_status === "QUITADO"
                                  ? "bg-emerald-600"
                                  : "bg-teal-600"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs">
                            <span className="text-slate-600">
                              Pago:{" "}
                              <strong className="text-emerald-700">
                                {formatBRL(t.confirmed_paid_cents)}
                              </strong>{" "}
                              de {formatBRL(t.total_due_cents)}
                            </span>
                            <span className="font-semibold text-slate-800">
                              Restante: {formatBRL(t.remaining_cents)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Payment History */}
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileText className="h-4 w-4 text-teal-700" />
                Histórico de Pagamentos e Comprovantes
              </h2>

              {payments.length === 0 ? (
                <p className="rounded-2xl bg-slate-50 border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                  Você ainda não realizou pagamentos. Use o painel ao lado para
                  pagar sua reserva e de seus acompanhantes.
                </p>
              ) : (
                <div className="space-y-3">
                  {payments.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-2xl border border-slate-200 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                            {p.receipt_code}
                          </span>
                          <span className="text-xs text-slate-500">
                            {formatDateTimeBR(p.created_at)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {p.status === "CONFIRMED" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" /> Confirmado
                            </span>
                          )}
                          {p.status === "PENDING" &&
                            (p.passenger_marked_paid_at ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                                <Clock className="h-3 w-3" />{" "}
                                {p.proof_data_url
                                  ? "Comprovante enviado"
                                  : "Informado como pago"}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                <Clock className="h-3 w-3" /> Aguardando Pix
                              </span>
                            ))}
                          {p.status === "CANCELLED" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800">
                              <XCircle className="h-3 w-3" /> Cancelado
                            </span>
                          )}
                          <span className="text-sm font-bold text-slate-900">
                            {formatBRL(p.total_amount_cents)}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600">
                        {p.method === "PIX"
                          ? "Via Pix"
                          : `Cartão de Crédito (${p.installments}x)`}{" "}
                        • Contemplando:{" "}
                        <span className="font-medium text-slate-800">
                          {p.items
                            .map(
                              (i) =>
                                `${i.traveler_name} (${formatBRL(i.amount_cents)})`
                            )
                            .join(", ")}
                        </span>
                      </p>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {p.status === "PENDING" && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenPendingPix(p.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                              {p.provider === "DIRECT_PIX"
                                ? p.passenger_marked_paid_at
                                  ? "Ver Pix / Reenviar Comprovante"
                                  : "Pagar e Enviar Comprovante"
                                : "Pagar / Confirmar Pix"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCancelPayment(p.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setReceiptPayment(p)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Ver Comprovante
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right column: Unified Flexible Checkout */}
          <div className="lg:col-span-5">
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 lg:sticky lg:top-20">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Wallet className="h-4 w-4 text-teal-700" />
                    Fazer Pagamento
                  </h2>
                  <p className="text-xs text-slate-500">
                    Escolha quem você deseja pagar e o valor (total ou entrada).
                  </p>
                  {groupTotals.exempt > 0 && (
                    <p className="text-[11px] text-emerald-700 font-medium mt-1">
                      {groupTotals.exempt} criança(s) menor(es) de 6 anos com
                      valor zerado (R$ 0,00 — não cobrado).
                    </p>
                  )}
                </div>
              </div>

              {payableTravelers.length === 0 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center space-y-2">
                  <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto" />
                  <p className="font-semibold text-emerald-900 text-sm">
                    {groupTotals.pending > 0
                      ? "Há pagamentos aguardando confirmação"
                      : "Toda a sua reserva está quitada!"}
                  </p>
                  <p className="text-xs text-emerald-800">
                    {groupTotals.pending > 0
                      ? "Confirme o Pix pendente no histórico ao lado para concluir a baixa."
                      : "Você e seus acompanhantes estão com todas as vagas pagas. Adicione novos acompanhantes caso precise."}
                  </p>
                </div>
              ) : (
                <form onSubmit={handleCheckout} className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => applyQuickPreset("ALL_FULL")}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Quitar todos
                    </button>
                    <button
                      type="button"
                      onClick={() => applyQuickPreset("ALL_DEPOSIT")}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Só Entrada/Sinal de todos
                    </button>
                  </div>

                  <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                    {payableTravelers.map((t) => {
                      const avail = Math.max(
                        0,
                        t.total_due_cents -
                          t.confirmed_paid_cents -
                          t.pending_cents
                      );
                      const isFirst =
                        t.confirmed_paid_cents === 0 && t.pending_cents === 0;
                      const canDeposit =
                        isFirst && avail > excursion.min_deposit_cents;
                      const sel = selections[t.id] ?? {
                        selected: false,
                        mode: "FULL",
                        customInput: "",
                      };

                      return (
                        <div
                          key={t.id}
                          className={`rounded-2xl border p-3.5 transition ${
                            sel.selected
                              ? "border-teal-600 bg-teal-50/40"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <label className="flex items-center justify-between gap-2 cursor-pointer">
                            <span className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={sel.selected}
                                onChange={(e) =>
                                  setSelections((prev) => ({
                                    ...prev,
                                    [t.id]: {
                                      ...sel,
                                      selected: e.target.checked,
                                    },
                                  }))
                                }
                                className="h-4 w-4 rounded border-slate-300 text-teal-700 accent-teal-700"
                              />
                              <span className="text-sm font-semibold text-slate-900">
                                {t.name}
                              </span>
                            </span>
                            <span className="text-xs font-medium text-slate-500">
                              Saldo: {formatBRL(avail)}
                            </span>
                          </label>

                          {sel.selected && (
                            <div className="mt-3 space-y-2 pl-6">
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelections((prev) => ({
                                      ...prev,
                                      [t.id]: { ...sel, mode: "FULL" },
                                    }))
                                  }
                                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                    sel.mode === "FULL"
                                      ? "bg-teal-700 text-white"
                                      : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  Quitar ({formatBRL(avail)})
                                </button>
                                {canDeposit && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelections((prev) => ({
                                        ...prev,
                                        [t.id]: { ...sel, mode: "DEPOSIT" },
                                      }))
                                    }
                                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                      sel.mode === "DEPOSIT"
                                        ? "bg-teal-700 text-white"
                                        : "bg-slate-100 text-slate-700"
                                    }`}
                                  >
                                    Entrada ({formatBRL(excursion.min_deposit_cents)})
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelections((prev) => ({
                                      ...prev,
                                      [t.id]: { ...sel, mode: "CUSTOM" },
                                    }))
                                  }
                                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                    sel.mode === "CUSTOM"
                                      ? "bg-teal-700 text-white"
                                      : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  Outro valor
                                </button>
                              </div>

                              {sel.mode === "CUSTOM" && (
                                <div className="flex items-center gap-2">
                                  <span className="text-xs text-slate-500">
                                    R$
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    value={sel.customInput}
                                    onChange={(e) =>
                                      setSelections((prev) => ({
                                        ...prev,
                                        [t.id]: {
                                          ...sel,
                                          customInput: e.target.value,
                                        },
                                      }))
                                    }
                                    placeholder="150,00"
                                    className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-teal-600"
                                  />
                                  <span className="text-[11px] text-slate-500">
                                    (máx {formatBRL(avail)})
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Method */}
                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <p className="text-xs font-semibold text-slate-700">
                      Forma de pagamento
                    </p>
                    <div
                      className={`grid gap-2 ${
                        excursion.payment_mode === "DIRECT_PIX"
                          ? "grid-cols-1"
                          : "grid-cols-2"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setMethod("PIX")}
                        className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition cursor-pointer ${
                          method === "PIX"
                            ? "border-teal-700 bg-teal-50 text-teal-800"
                            : "border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <QrCode className="h-4 w-4" />
                        {excursion.payment_mode === "DIRECT_PIX"
                          ? "Pix Direto (Chave do Organizador)"
                          : "Pix"}
                      </button>
                      {excursion.payment_mode !== "DIRECT_PIX" && (
                        <button
                          type="button"
                          onClick={() => setMethod("CARD")}
                          className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-semibold transition cursor-pointer ${
                            method === "CARD"
                              ? "border-teal-700 bg-teal-50 text-teal-800"
                              : "border-slate-200 text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <CreditCard className="h-4 w-4" />
                          Cartão de Crédito
                        </button>
                      )}
                    </div>

                    {method === "CARD" &&
                      (excursion.payment_mode === "MERCADOPAGO" ? (
                        <MercadoPagoCardBrick
                          publicKey={excursion.mp_public_key || ""}
                          amountCents={checkoutTotalCents}
                          payerEmail={user.email}
                          payerCpf={user.cpf}
                          onSubmitCard={async (cardData) => {
                            await submitCheckout(cardData);
                          }}
                        />
                      ) : (
                        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-700">
                              Simulação de Cartão
                            </span>
                            <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Modo Teste
                            </span>
                          </div>
                          <div>
                            <label className="block text-[11px] text-slate-600 mb-1">
                              Parcelamento
                            </label>
                            <select
                              value={installments}
                              onChange={(e) =>
                                setInstallments(Number(e.target.value))
                              }
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900"
                            >
                              {[1, 2, 3, 4, 5, 6].map((n) => (
                                <option key={n} value={n}>
                                  {n}x de{" "}
                                  {formatBRL(Math.round(checkoutTotalCents / n))}{" "}
                                  sem juros
                                </option>
                              ))}
                            </select>
                          </div>
                          <input
                            type="text"
                            value={cardHolder}
                            onChange={(e) => setCardHolder(e.target.value)}
                            placeholder="Nome impresso no cartão"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                          />
                          <input
                            type="text"
                            value={cardNumber}
                            onChange={(e) => setCardNumber(e.target.value)}
                            placeholder="Número do cartão (teste)"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={cardExpiry}
                              onChange={(e) => setCardExpiry(e.target.value)}
                              placeholder="MM/AA"
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                            />
                            <input
                              type="text"
                              value={cardCvv}
                              onChange={(e) => setCardCvv(e.target.value)}
                              placeholder="CVV"
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                            />
                          </div>
                        </div>
                      ))}

                    <input
                      type="text"
                      value={paymentNotes}
                      onChange={(e) => setPaymentNotes(e.target.value)}
                      placeholder="Observação do pagamento (opcional)"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-teal-600"
                    />
                  </div>

                  <div className="rounded-2xl bg-slate-900 p-4 text-white space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span>Viajantes selecionados:</span>
                      <span>{checkoutItems.length}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">Total a pagar:</span>
                      <span className="text-xl font-bold text-emerald-400">
                        {formatBRL(checkoutTotalCents)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 border-t border-slate-800 pt-2">
                      Destino: <strong>{excursion.receiver_name}</strong> (
                      {excursion.receiver_bank})
                    </p>
                  </div>

                  {!(
                    excursion.payment_mode === "MERCADOPAGO" &&
                    method === "CARD"
                  ) && (
                    <button
                      type="submit"
                      disabled={busy || checkoutTotalCents <= 0}
                      className="w-full rounded-xl bg-teal-700 py-3 text-sm font-semibold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50 transition cursor-pointer"
                    >
                      {busy
                        ? "Processando..."
                        : method === "PIX"
                          ? `Gerar Pix de ${formatBRL(checkoutTotalCents)}`
                          : `Pagar ${formatBRL(checkoutTotalCents)} no Cartão`}
                    </button>
                  )}
                </form>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* Add/Edit Traveler Modal */}
      {travelerModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <Plus className="h-4 w-4 text-teal-700" />
                {editingTraveler
                  ? "Editar Viajante"
                  : "Adicionar Acompanhante"}
              </h3>
              <button
                type="button"
                onClick={() => setTravelerModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTraveler} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome completo *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Idade (anos){!editingTraveler?.is_titular ? " *" : ""}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    required={!editingTraveler?.is_titular}
                    value={formAge}
                    onChange={(e) => setFormAge(e.target.value)}
                    placeholder="Ex: 5, 12, 34"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    CPF (opcional p/ menor)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formCpf}
                    onChange={(e) => setFormCpf(maskCpf(e.target.value))}
                    placeholder="000.000.000-00"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
                  />
                </div>
              </div>

              {!editingTraveler?.is_titular && (
                <div
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    formAge.trim() !== "" && Number(formAge) < 6
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-amber-200 bg-amber-50 text-amber-900"
                  }`}
                >
                  {formAge.trim() !== "" && Number(formAge) < 6 ? (
                    <span>
                      <strong>Criança menor de 6 anos:</strong> valor{" "}
                      <strong>ISENTO (R$ 0,00)</strong> — não será somado no
                      cálculo das passagens.
                    </span>
                  ) : formAge.trim() !== "" ? (
                    <span>
                      <strong>Aviso (menor que 6 anos):</strong> menores de 6
                      anos são isentos. Para esta idade, o valor da passagem é{" "}
                      <strong>
                        {formatBRL(excursion.price_per_person_cents)}
                      </strong>
                      .
                    </span>
                  ) : (
                    <span>
                      <strong>Aviso (menor que 6 anos):</strong> se for criança
                      menor de 6 anos, o valor da passagem é{" "}
                      <strong>isento (R$ 0,00)</strong> e não soma no total.
                    </span>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Telefone / WhatsApp (opcional)
                </label>
                <input
                  type="text"
                  inputMode="tel"
                  value={formPhone}
                  onChange={(e) => setFormPhone(maskPhone(e.target.value))}
                  placeholder="(11) 99999-9999"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ponto de embarque
                </label>
                <select
                  value={formBoarding}
                  onChange={(e) => setFormBoarding(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {excursion.boarding_points.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Observações (opcional)
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTravelerModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  {busy ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Active Pix Modal */}
      {activePix && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-semibold text-teal-700 uppercase">
                  Pagamento via Pix
                </p>
                <h3 className="text-lg font-bold text-slate-900">
                  {formatBRL(activePix.payment.total_amount_cents)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActivePix(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activePix.qrDataUrl && (
              <div className="flex flex-col items-center rounded-2xl bg-slate-50 p-4 border border-slate-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activePix.qrDataUrl}
                  alt="QR Code Pix"
                  className="h-48 w-48 rounded-xl bg-white p-2 shadow-xs"
                />
                <p className="mt-2 text-xs text-slate-600 text-center">
                  Favorecido: <strong>{excursion.receiver_name}</strong> (
                  {excursion.receiver_bank})
                </p>
              </div>
            )}

            {activePix.payment.pix_copy_paste && (
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Pix Copia e Cola
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={activePix.payment.pix_copy_paste}
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-mono text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(
                        activePix.payment.pix_copy_paste || ""
                      );
                      setCopiedPix(true);
                      setTimeout(() => setCopiedPix(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    {copiedPix ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />{" "}
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copiar
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {activePix.payment.provider === "MERCADOPAGO" ? (
              <>
                {excursion.mp_public_key?.startsWith("TEST-") ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <strong>Modo Sandbox (TEST-):</strong> este QR Code foi
                    gerado com chave de teste do Mercado Pago (fictícia) e não
                    funciona em aplicativos de banco reais. Para Pix real, ative
                    as credenciais de produção (<code>APP_USR-</code>) no{" "}
                    <code>/admin</code>.
                  </div>
                ) : (
                  <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900">
                    <strong>Mercado Pago:</strong> Abra o app do seu banco, pague
                    o Pix acima e aguarde alguns segundos — a confirmação é
                    automática.
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSyncMercadoPago(activePix.payment.id)}
                    className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    {busy
                      ? "Verificando..."
                      : "Já paguei — Verificar pagamento agora"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCancelPayment(activePix.payment.id)}
                    className="w-full rounded-xl border border-slate-200 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar cobrança
                  </button>
                </div>
              </>
            ) : activePix.payment.provider === "DIRECT_PIX" ? (
              <form
                onSubmit={(e) => handleSubmitProof(e, activePix.payment.id)}
                className="space-y-3"
              >
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
                  <p>
                    Chave Pix:{" "}
                    <strong className="font-mono">{excursion.pix_key}</strong>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Após pagar no aplicativo do seu banco, clique em{" "}
                    <strong>Já paguei</strong> abaixo (se quiser, anexe também o
                    comprovante) para um dos organizadores dar baixa.
                  </p>
                </div>

                {activePix.payment.passenger_marked_paid_at && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900">
                    <strong>Pagamento informado</strong> em{" "}
                    {formatDateTimeBR(
                      activePix.payment.passenger_marked_paid_at
                    )}
                    {activePix.payment.proof_filename
                      ? ` (${activePix.payment.proof_filename})`
                      : ""}
                    . Aguardando conferência do organizador.
                  </div>
                )}

                {proofError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                    {proofError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {activePix.payment.proof_data_url
                      ? "Substituir comprovante (opcional)"
                      : "Anexar comprovante (opcional — foto ou PDF, máx 2 MB)"}
                  </label>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={(e) => {
                      setProofFile(e.target.files?.[0] ?? null);
                      setProofError(null);
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-teal-50 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-teal-800"
                  />
                </div>

                <input
                  type="text"
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  placeholder="Observação opcional (ex: pago pelo banco Nubank)"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-teal-600"
                />

                <div className="flex flex-col gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-2 w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="h-4 w-4" />
                    {busy
                      ? "Enviando..."
                      : proofFile
                        ? "Já paguei — Enviar comprovante"
                        : "Já paguei — Avisar organizador"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCancelPayment(activePix.payment.id)}
                    className="w-full rounded-xl border border-slate-200 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar cobrança
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <strong>Ambiente de Simulação Local:</strong> Clique no botão
                  abaixo para simular o banco confirmando a entrada do dinheiro
                  na conta do organizador.
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSimulateConfirm(activePix.payment.id)}
                    className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                  >
                    {busy
                      ? "Confirmando..."
                      : "Simular Pagamento Recebido (Confirmar Pix)"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCancelPayment(activePix.payment.id)}
                    className="w-full rounded-xl border border-slate-200 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancelar cobrança
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <ReceiptModal
        payment={receiptPayment}
        excursionTitle={excursion.title}
        receiverName={excursion.receiver_name}
        receiverBank={excursion.receiver_bank}
        pixKey={excursion.pix_key}
        onClose={() => setReceiptPayment(null)}
      />
    </div>
  );
}
