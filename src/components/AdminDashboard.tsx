"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Bus,
  CheckCircle2,
  Clock,
  CreditCard,
  Database,
  Download,
  Edit3,
  FileText,
  Filter,
  LogOut,
  MapPin,
  Printer,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import {
  ExcursionSettings,
  PaymentWithDetails,
  TravelerWithBalance,
} from "@/lib/db";
import { OrganizerSummary } from "@/lib/organizers";
import {
  formatBRL,
  formatCpf,
  formatDateBR,
  formatDateTimeBR,
  formatPhone,
  parseBRLToCents,
} from "@/lib/format";
import ReceiptModal from "./ReceiptModal";

interface ReportSummary {
  totalExpectedCents: number;
  totalConfirmedCents: number;
  totalRemainingCents: number;
  totalPendingPaymentsCents: number;
  pixConfirmedCents: number;
  cardConfirmedCents: number;
  totalTravelers: number;
  activeTravelers: number;
  withdrawnCount: number;
  titularsCount: number;
  companionsCount: number;
  availableSeats: number;
  quitadosCount: number;
  parciaisCount: number;
  pendentesCount: number;
  pendingTransactionsCount: number;
  confirmedTransactionsCount: number;
}

interface BoardingStat {
  boardingPoint: string;
  count: number;
  confirmedCents: number;
}

interface AdminDashboardProps {
  initialData: {
    settings: ExcursionSettings;
    organizers: OrganizerSummary[];
    summary: ReportSummary;
    boardingBreakdown: BoardingStat[];
    travelers: TravelerWithBalance[];
    payments: PaymentWithDetails[];
  } | null;
  adminName: string | null;
  currentAdminId: number | null;
  hasConfiguredOrganizer: boolean;
  isPassengerLoggedIn?: boolean;
}

function maskCpfInput(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

function maskPhoneInput(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export default function AdminDashboard({
  initialData,
  adminName,
  currentAdminId,
  hasConfiguredOrganizer,
  isPassengerLoggedIn,
}: AdminDashboardProps) {
  // Admin Login / Initial Setup state when unauthenticated
  const [authTab, setAuthTab] = useState<"login" | "setup">(
    hasConfiguredOrganizer ? "login" : "setup"
  );
  const [loginId, setLoginId] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [setupName, setSetupName] = useState("");
  const [setupCpf, setSetupCpf] = useState("");
  const [setupPhone, setSetupPhone] = useState("");
  const [setupEmail, setSetupEmail] = useState("");
  const [setupPassword, setSetupPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Dashboard state
  const [data, setData] = useState(initialData);
  const [activeTab, setActiveTab] = useState<
    "overview" | "payments" | "travelers" | "organizers" | "settings"
  >("overview");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Payments report filters
  const [paySearch, setPaySearch] = useState("");
  const [payStatus, setPayStatus] = useState("ALL");
  const [payMethod, setPayMethod] = useState("ALL");
  const [payFrom, setPayFrom] = useState("");
  const [payTo, setPayTo] = useState("");

  // Travelers report filters
  const [travSearch, setTravSearch] = useState("");
  const [travStatus, setTravStatus] = useState("ALL");
  const [travBoarding, setTravBoarding] = useState("ALL");

  // Receipt modal, proof viewer & Price adjustment modal
  const [receiptPayment, setReceiptPayment] =
    useState<PaymentWithDetails | null>(null);
  const [viewingProof, setViewingProof] =
    useState<PaymentWithDetails | null>(null);
  const [adjustingTraveler, setAdjustingTraveler] =
    useState<TravelerWithBalance | null>(null);
  const [adjustAmountInput, setAdjustAmountInput] = useState("");

  // Settings form state
  const [cfgTitle, setCfgTitle] = useState(initialData?.settings.title || "");
  const [cfgDest, setCfgDest] = useState(
    initialData?.settings.destination || ""
  );
  const [cfgDepDate, setCfgDepDate] = useState(
    initialData?.settings.departure_date || ""
  );
  const [cfgRetDate, setCfgRetDate] = useState(
    initialData?.settings.return_date || ""
  );
  const [cfgInfo, setCfgInfo] = useState(
    initialData?.settings.departure_info || ""
  );
  const [cfgPrice, setCfgPrice] = useState(
    initialData
      ? (initialData.settings.price_per_person_cents / 100)
          .toFixed(2)
          .replace(".", ",")
      : "480,00"
  );
  const [cfgDeposit, setCfgDeposit] = useState(
    initialData
      ? (initialData.settings.min_deposit_cents / 100)
          .toFixed(2)
          .replace(".", ",")
      : "150,00"
  );
  const [cfgSeats, setCfgSeats] = useState(
    String(initialData?.settings.total_seats || 46)
  );
  const [cfgPoints, setCfgPoints] = useState(
    initialData?.settings.boarding_points.join("\n") || ""
  );
  const [cfgPixType, setCfgPixType] = useState(
    initialData?.settings.pix_key_type || "Email"
  );
  const [cfgPixKey, setCfgPixKey] = useState(
    initialData?.settings.pix_key || ""
  );
  const [cfgReceiverName, setCfgReceiverName] = useState(
    initialData?.settings.receiver_name || ""
  );
  const [cfgReceiverBank, setCfgReceiverBank] = useState(
    initialData?.settings.receiver_bank || ""
  );
  const [cfgUpdateUnpaid, setCfgUpdateUnpaid] = useState(false);
  const [cfgPaymentMode, setCfgPaymentMode] = useState<
    "SIMULATION" | "DIRECT_PIX" | "MERCADOPAGO"
  >(
    initialData?.settings.payment_mode === "MERCADOPAGO"
      ? "MERCADOPAGO"
      : initialData?.settings.payment_mode === "DIRECT_PIX"
        ? "DIRECT_PIX"
        : "SIMULATION"
  );
  const [cfgMpPublicKey, setCfgMpPublicKey] = useState(
    initialData?.settings.mp_public_key || ""
  );
  const [cfgMpAccessToken, setCfgMpAccessToken] = useState("");
  const [cfgMpWebhookSecret, setCfgMpWebhookSecret] = useState("");

  // Add co-organizer state
  const [orgName, setOrgName] = useState("");
  const [orgCpf, setOrgCpf] = useState("");
  const [orgPhone, setOrgPhone] = useState("");
  const [orgEmail, setOrgEmail] = useState("");
  const [orgPassword, setOrgPassword] = useState("");

  const refreshReport = useCallback(async () => {
    const res = await fetch("/api/admin/report");
    if (res.ok) {
      const next = (await res.json()) as NonNullable<typeof initialData>;
      setData(next);
    }
  }, []);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: loginId,
          password: loginPassword,
          scope: "ADMIN",
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        user?: { role: string };
      };
      if (!res.ok) {
        setLoginError(json.error || "Falha ao autenticar.");
        return;
      }
      window.location.replace("/admin");
    } catch {
      setLoginError("Erro de conexão.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSetupOrganizer(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/auth/setup-organizer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: setupName,
          cpf: setupCpf,
          phone: setupPhone,
          email: setupEmail,
          password: setupPassword,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setLoginError(json.error || "Falha ao criar login de organizador.");
        return;
      }
      window.location.replace("/admin");
    } catch {
      setLoginError("Erro de conexão.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddOrganizer(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/organizers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: orgName,
          cpf: orgCpf,
          phone: orgPhone,
          email: orgEmail,
          password: orgPassword,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Não foi possível adicionar organizador.",
        });
        return;
      }
      setOrgName("");
      setOrgCpf("");
      setOrgPhone("");
      setOrgEmail("");
      setOrgPassword("");
      await refreshReport();
      setFeedback({
        type: "success",
        text: "Organizador adicionado! Ele já pode entrar pelo CPF.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveOrganizer(org: OrganizerSummary) {
    if (!confirm(`Remover o acesso de organizador de ${org.name}?`)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/organizers/${org.id}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Não foi possível remover organizador.",
        });
        return;
      }
      await refreshReport();
      setFeedback({
        type: "success",
        text: `Acesso de ${org.name} removido.`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setData(null);
    try {
      await fetch("/api/auth/session", { method: "POST", cache: "no-store" });
    } finally {
      window.location.replace("/admin");
    }
  }

  const filteredPayments = useMemo(() => {
    if (!data) return [];
    const q = paySearch.trim().toLowerCase();
    return data.payments.filter((p) => {
      if (payStatus !== "ALL" && p.status !== payStatus) return false;
      if (payMethod !== "ALL" && p.method !== payMethod) return false;
      if (payFrom && p.created_at.slice(0, 10) < payFrom) return false;
      if (payTo && p.created_at.slice(0, 10) > payTo) return false;
      if (q) {
        const hit =
          p.receipt_code.toLowerCase().includes(q) ||
          p.payer_name.toLowerCase().includes(q) ||
          (p.payer_cpf || "").includes(q.replace(/\D/g, "")) ||
          p.items.some((i) => i.traveler_name.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [data, paySearch, payStatus, payMethod, payFrom, payTo]);

  const filteredPaymentTotals = useMemo(() => {
    return filteredPayments.reduce(
      (acc, p) => {
        if (p.status === "CONFIRMED") acc.confirmed += p.total_amount_cents;
        if (p.status === "PENDING") acc.pending += p.total_amount_cents;
        if (p.status === "CANCELLED") acc.cancelled += p.total_amount_cents;
        return acc;
      },
      { confirmed: 0, pending: 0, cancelled: 0 }
    );
  }, [filteredPayments]);

  const filteredTravelers = useMemo(() => {
    if (!data) return [];
    const q = travSearch.trim().toLowerCase();
    return data.travelers.filter((t) => {
      if (travStatus === "DESISTENTE") {
        if (!t.is_withdrawn) return false;
      } else if (travStatus !== "ALL") {
        if (t.is_withdrawn || t.payment_status !== travStatus) return false;
      }
      if (travBoarding !== "ALL" && t.boarding_point !== travBoarding)
        return false;
      if (q) {
        const hit =
          t.name.toLowerCase().includes(q) ||
          t.owner_name.toLowerCase().includes(q) ||
          (t.cpf || "").includes(q.replace(/\D/g, ""));
        if (!hit) return false;
      }
      return true;
    });
  }, [data, travSearch, travStatus, travBoarding]);

  async function handleConfirmPayment(paymentId: number) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/payments/${paymentId}/confirm`, {
        method: "POST",
      });
      if (res.ok) {
        await refreshReport();
        setFeedback({
          type: "success",
          text: "Pagamento confirmado no relatório financeiro!",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelPayment(paymentId: number) {
    if (!confirm("Cancelar / estornar este pagamento no relatório?")) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/payments/${paymentId}/cancel`, {
        method: "POST",
      });
      if (res.ok) {
        await refreshReport();
        setFeedback({
          type: "success",
          text: "Pagamento cancelado / estornado.",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleWithdrawn(t: TravelerWithBalance) {
    const nextState = !t.is_withdrawn;
    const msg = nextState
      ? `Marcar ${t.name} como DESISTENTE? O valor já pago (${formatBRL(t.confirmed_paid_cents)}) permanecerá retido sem estorno e o saldo ficará congelado, sem opção de pagar.`
      : `Reativar a vaga de ${t.name} na excursão?`;
    if (!confirm(msg)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/travelers/${t.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isWithdrawn: nextState }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Erro ao alterar status do viajante.",
        });
        return;
      }
      await refreshReport();
      setFeedback({
        type: "success",
        text: nextState
          ? `${t.name} marcado(a) como desistente (saldo congelado).`
          : `Vaga de ${t.name} reativada.`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTravelerProfile(t: TravelerWithBalance) {
    const msg = t.is_titular
      ? `ATENÇÃO: Apagar todo o perfil de ${t.name}? Isso removerá permanentemente o cadastro (CPF/e-mail), acompanhantes vinculados e pagamentos desta conta. A pessoa precisará se cadastrar novamente.`
      : `Apagar permanentemente o acompanhante ${t.name}?`;
    if (!confirm(msg)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/travelers/${t.id}`, { method: "DELETE" });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Erro ao apagar perfil.",
        });
        return;
      }
      await refreshReport();
      setFeedback({
        type: "success",
        text: t.is_titular
          ? `Perfil completo de ${t.name} apagado.`
          : `Acompanhante ${t.name} apagado.`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSeedDemo() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/seed-demo", { method: "POST" });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Não foi possível carregar dados demo.",
        });
        return;
      }
      await refreshReport();
      setFeedback({
        type: "success",
        text: "Passageiros e pagamentos de demonstração adicionados!",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveAdjustDue(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustingTraveler) return;
    setBusy(true);
    setFeedback(null);
    try {
      const cents = parseBRLToCents(adjustAmountInput);
      const res = await fetch(`/api/travelers/${adjustingTraveler.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ totalDueCents: cents }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Erro ao ajustar valor.",
        });
        return;
      }
      setAdjustingTraveler(null);
      await refreshReport();
      setFeedback({
        type: "success",
        text: `Valor da vaga de ${adjustingTraveler.name} atualizado!`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: cfgTitle,
          destination: cfgDest,
          departureDate: cfgDepDate,
          returnDate: cfgRetDate,
          departureInfo: cfgInfo,
          pricePerPersonCents: parseBRLToCents(cfgPrice),
          minDepositCents: parseBRLToCents(cfgDeposit),
          totalSeats: Number(cfgSeats),
          boardingPoints: cfgPoints
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          pixKeyType: cfgPixType,
          pixKey: cfgPixKey,
          receiverName: cfgReceiverName,
          receiverBank: cfgReceiverBank,
          paymentMode: cfgPaymentMode,
          mpPublicKey: cfgMpPublicKey,
          mpAccessToken: cfgMpAccessToken,
          mpWebhookSecret: cfgMpWebhookSecret,
          updateUnpaidTravelers: cfgUpdateUnpaid,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json.error || "Erro ao salvar configurações.",
        });
        return;
      }
      setCfgMpAccessToken("");
      setCfgMpWebhookSecret("");
      await refreshReport();
      setFeedback({
        type: "success",
        text: "Configurações da excursão e conta recebedora atualizadas!",
      });
    } catch {
      setFeedback({
        type: "error",
        text: "Falha de conexão ao salvar configurações.",
      });
    } finally {
      setBusy(false);
    }
  }

  // Unauthenticated Admin Login / Initial Setup Screen
  if (!data) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-700 text-white">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Portal do Organizador
              </h1>
              <p className="text-xs text-slate-500">
                Relatórios financeiros, passageiros e equipe organizadora
              </p>
            </div>
          </div>

          {!hasConfiguredOrganizer && (
            <div className="grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthTab("setup");
                  setLoginError(null);
                }}
                className={`rounded-xl py-2 text-xs font-semibold transition cursor-pointer ${
                  authTab === "setup"
                    ? "bg-white text-teal-800 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Criar Meu Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab("login");
                  setLoginError(null);
                }}
                className={`rounded-xl py-2 text-xs font-semibold transition cursor-pointer ${
                  authTab === "login"
                    ? "bg-white text-teal-800 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Já tenho acesso
              </button>
            </div>
          )}

          {isPassengerLoggedIn && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Você está conectado como passageiro. Entre abaixo como
              organizador para acessar os relatórios.
            </div>
          )}

          {loginError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {loginError}
            </div>
          )}

          {!hasConfiguredOrganizer && authTab === "setup" ? (
            <form onSubmit={handleSetupOrganizer} className="space-y-3.5">
              <p className="text-xs text-slate-600">
                Crie o login do organizador principal. Depois de entrar, você
                poderá adicionar os outros 2 organizadores pelo CPF deles.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome completo *
                </label>
                <input
                  type="text"
                  required
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  placeholder="Seu nome completo"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    CPF *
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={setupCpf}
                    onChange={(e) => setSetupCpf(maskCpfInput(e.target.value))}
                    placeholder="000.000.000-00"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp *
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="tel"
                    value={setupPhone}
                    onChange={(e) =>
                      setSetupPhone(maskPhoneInput(e.target.value))
                    }
                    placeholder="(11) 99999-9999"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  E-mail *
                </label>
                <input
                  type="email"
                  required
                  value={setupEmail}
                  onChange={(e) => setSetupEmail(e.target.value)}
                  placeholder="seuemail@exemplo.com"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Senha (opcional)
                </label>
                <input
                  type="password"
                  value={setupPassword}
                  onChange={(e) => setSetupPassword(e.target.value)}
                  placeholder="Deixe em branco para entrar só com CPF"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-teal-700 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                {busy ? "Criando acesso..." : "Criar Meu Acesso de Organizador"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  CPF do Organizador *
                </label>
                <input
                  type="text"
                  required
                  value={loginId}
                  onChange={(e) => {
                    const v = e.target.value;
                    setLoginId(v.includes("@") ? v : maskCpfInput(v));
                  }}
                  placeholder="000.000.000-00"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Senha (se cadastrada)
                </label>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Deixe em branco se entrar só com CPF"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-teal-600"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-teal-700 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                {busy ? "Entrando..." : "Acessar Relatórios"}
              </button>
            </form>
          )}

          <div className="text-center">
            <Link
              href="/"
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              ← Voltar para página dos passageiros
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { settings, summary, boardingBreakdown } = data;
  const collectedPct =
    summary.totalExpectedCents > 0
      ? Math.min(
          100,
          Math.round(
            (summary.totalConfirmedCents / summary.totalExpectedCents) * 100
          )
        )
      : 0;

  const csvPaymentsUrl = `/api/admin/export-csv?type=payments&status=${encodeURIComponent(
    payStatus
  )}&method=${encodeURIComponent(payMethod)}&search=${encodeURIComponent(
    paySearch
  )}`;

  const csvTravelersUrl = `/api/admin/export-csv?type=travelers&status=${encodeURIComponent(
    travStatus
  )}&boardingPoint=${encodeURIComponent(
    travBoarding
  )}&search=${encodeURIComponent(travSearch)}`;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 leading-tight">
                {settings.title} — Gestão
              </p>
              <p className="text-[11px] text-slate-500">
                {settings.destination} • {formatDateBR(settings.departure_date)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Bus className="h-3.5 w-3.5" />
              Página Pública
            </Link>
            <span className="hidden md:inline text-xs text-slate-500 px-2">
              {adminName}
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

      <main className="mx-auto max-w-7xl px-4 py-6 space-y-6">
        {/* Print Header (visible only when printing) */}
        <div className="hidden print:block border-b border-slate-300 pb-4 mb-4">
          <h1 className="text-xl font-bold">{settings.title} — Relatório Financeiro</h1>
          <p className="text-xs text-slate-600">
            Destino: {settings.destination} • Emissão: {new Date().toLocaleString("pt-BR")} • Recebedor: {settings.receiver_name} ({settings.pix_key})
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 rounded-2xl bg-white p-1.5 border border-slate-200 shadow-xs">
            {[
              { id: "overview", label: "Visão Geral", icon: BarChart3 },
              {
                id: "payments",
                label: `Relatório de Pagamentos (${data.payments.length})`,
                icon: Wallet,
              },
              {
                id: "travelers",
                label: `Passageiros & Acompanhantes (${data.travelers.length})`,
                icon: Users,
              },
              {
                id: "organizers",
                label: `Organizadores (${data.organizers.length}/3)`,
                icon: ShieldCheck,
              },
              { id: "settings", label: "Configurações & Pix", icon: Settings },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setActiveTab(t.id as typeof activeTab)
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-teal-700 text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {data.travelers.length === 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSeedDemo}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                <Database className="h-3.5 w-3.5" />
                Carregar Dados de Exemplo
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir / PDF
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`no-print flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
              feedback.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="opacity-60 hover:opacity-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {data.payments.some(
              (p) => p.status === "PENDING" && p.passenger_marked_paid_at
            ) && (
              <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-950">
                <span>
                  <strong>
                    {
                      data.payments.filter(
                        (p) =>
                          p.status === "PENDING" && p.passenger_marked_paid_at
                      ).length
                    }{" "}
                    pagamento(s) informado(s)
                  </strong>{" "}
                  por passageiros aguardando conferência no banco e baixa por um
                  organizador.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPayStatus("PENDING");
                    setActiveTab("payments");
                  }}
                  className="rounded-xl bg-indigo-700 px-3.5 py-1.5 font-semibold text-white hover:bg-indigo-800 cursor-pointer"
                >
                  Conferir Pendentes
                </button>
              </div>
            )}

            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-xs">
                <p className="text-xs font-medium text-emerald-800">
                  Total Arrecadado (na conta)
                </p>
                <p className="mt-1.5 text-2xl font-bold text-emerald-700">
                  {formatBRL(summary.totalConfirmedCents)}
                </p>
                <p className="text-[11px] text-emerald-800 mt-1">
                  {collectedPct}% do previsto ({summary.confirmedTransactionsCount} pagamentos)
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs text-slate-500">Total Previsto (Inscritos)</p>
                <p className="mt-1.5 text-2xl font-bold text-slate-900">
                  {formatBRL(summary.totalExpectedCents)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {summary.totalTravelers} viajantes ({summary.titularsCount}{" "}
                  titulares + {summary.companionsCount} acomp.
                  {data.travelers.filter((t) => t.total_due_cents === 0).length >
                  0
                    ? ` • ${
                        data.travelers.filter((t) => t.total_due_cents === 0)
                          .length
                      } isento(s) < 6 anos`
                    : ""}
                  )
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs text-slate-500">Saldo a Receber</p>
                <p className="mt-1.5 text-2xl font-bold text-amber-700">
                  {formatBRL(summary.totalRemainingCents)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {summary.parciaisCount} parciais • {summary.pendentesCount}{" "}
                  pendentes
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs text-slate-500">Pix Aguardando Confirmação</p>
                <p className="mt-1.5 text-2xl font-bold text-slate-900">
                  {formatBRL(summary.totalPendingPaymentsCents)}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  {summary.pendingTransactionsCount} cobrança(s) pendente(s)
                </p>
              </div>
            </section>

            <div className="grid gap-6 lg:grid-cols-3">
              {/* Progress & Payment Methods */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <h2 className="text-sm font-bold text-slate-900">
                  Recebimento por Forma de Pagamento
                </h2>
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-600">Progresso financeiro</span>
                    <span className="font-bold text-teal-800">
                      {collectedPct}%
                    </span>
                  </div>
                  <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 rounded-full transition-all"
                      style={{ width: `${collectedPct}%` }}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <QrCode className="h-3.5 w-3.5 text-teal-700" /> Pix
                    </div>
                    <p className="mt-1 font-bold text-slate-900">
                      {formatBRL(summary.pixConfirmedCents)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <CreditCard className="h-3.5 w-3.5 text-indigo-600" />{" "}
                      Cartão
                    </div>
                    <p className="mt-1 font-bold text-slate-900">
                      {formatBRL(summary.cardConfirmedCents)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Traveler Payment Status */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <h2 className="text-sm font-bold text-slate-900">
                  Situação dos Viajantes &amp; Vagas
                </h2>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3">
                    <p className="text-xl font-bold text-emerald-700">
                      {summary.quitadosCount}
                    </p>
                    <p className="text-[11px] font-medium text-emerald-800">
                      Quitados
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50 border border-amber-100 p-3">
                    <p className="text-xl font-bold text-amber-700">
                      {summary.parciaisCount}
                    </p>
                    <p className="text-[11px] font-medium text-amber-800">
                      Parciais
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-100 border border-slate-200 p-3">
                    <p className="text-xl font-bold text-slate-700">
                      {summary.pendentesCount}
                    </p>
                    <p className="text-[11px] font-medium text-slate-700">
                      Pendentes
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-600">
                  Ocupação do ônibus:{" "}
                  <strong>
                    {summary.activeTravelers} / {settings.total_seats}
                  </strong>{" "}
                  vagas ({summary.availableSeats} disponíveis)
                  {summary.withdrawnCount > 0
                    ? ` • ${summary.withdrawnCount} desistente(s)`
                    : ""}
                  .
                </p>
              </div>

              {/* Boarding points breakdown */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-teal-700" />
                  Embarques por Ponto
                </h2>
                {boardingBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nenhum passageiro inscrito ainda.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {boardingBreakdown.map((b) => (
                      <div
                        key={b.boardingPoint}
                        className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs"
                      >
                        <span className="font-medium text-slate-800 truncate pr-2">
                          {b.boardingPoint}
                        </span>
                        <span className="shrink-0 font-semibold text-teal-800">
                          {b.count} pax
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: COMPLETE PAYMENTS REPORT */}
        {activeTab === "payments" && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Relatório Completo de Pagamentos
                </h2>
                <p className="text-xs text-slate-500">
                  Cada transação detalha quem pagou e exatamente quanto foi
                  alocado para titular e acompanhantes.
                </p>
              </div>
              <a
                href={csvPaymentsUrl}
                className="no-print inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar CSV (Excel)
              </a>
            </div>

            {/* Filters */}
            <div className="no-print grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              <div className="relative lg:col-span-2">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={paySearch}
                  onChange={(e) => setPaySearch(e.target.value)}
                  placeholder="Buscar por código, pagador, CPF ou acompanhante..."
                  className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <select
                value={payStatus}
                onChange={(e) => setPayStatus(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="ALL">Status: Todos</option>
                <option value="CONFIRMED">Confirmados</option>
                <option value="PENDING">Aguardando</option>
                <option value="CANCELLED">Cancelados</option>
              </select>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="ALL">Método: Todos</option>
                <option value="PIX">Pix</option>
                <option value="CARD">Cartão de Crédito</option>
              </select>
              <div className="flex gap-1.5">
                <input
                  type="date"
                  value={payFrom}
                  onChange={(e) => setPayFrom(e.target.value)}
                  title="Data inicial"
                  className="w-1/2 rounded-xl border border-slate-300 bg-white px-2 py-2 text-[11px]"
                />
                <input
                  type="date"
                  value={payTo}
                  onChange={(e) => setPayTo(e.target.value)}
                  title="Data final"
                  className="w-1/2 rounded-xl border border-slate-300 bg-white px-2 py-2 text-[11px]"
                />
              </div>
            </div>

            {/* Filtered Totals Bar */}
            <div className="flex flex-wrap items-center gap-4 rounded-xl bg-slate-900 px-4 py-3 text-xs text-white">
              <span>
                <strong>{filteredPayments.length}</strong> registro(s)
              </span>
              <span className="text-emerald-400">
                Confirmado:{" "}
                <strong>{formatBRL(filteredPaymentTotals.confirmed)}</strong>
              </span>
              <span className="text-amber-300">
                Aguardando:{" "}
                <strong>{formatBRL(filteredPaymentTotals.pending)}</strong>
              </span>
              {filteredPaymentTotals.cancelled > 0 && (
                <span className="text-rose-300">
                  Cancelado:{" "}
                  <strong>{formatBRL(filteredPaymentTotals.cancelled)}</strong>
                </span>
              )}
            </div>

            {/* Table */}
            {filteredPayments.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Nenhum pagamento encontrado para os filtros aplicados.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                      <th className="py-3 pr-3">Recibo / Data</th>
                      <th className="py-3 pr-3">Pagador (Titular)</th>
                      <th className="py-3 pr-3">Viajantes Contemplados</th>
                      <th className="py-3 pr-3">Forma</th>
                      <th className="py-3 pr-3 text-right">Valor</th>
                      <th className="py-3 pr-3">Status</th>
                      <th className="no-print py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPayments.map((p) => (
                      <tr key={p.id} className="align-top hover:bg-slate-50/70">
                        <td className="py-3 pr-3 whitespace-nowrap">
                          <span className="font-mono font-semibold text-slate-900">
                            {p.receipt_code}
                          </span>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {formatDateTimeBR(p.created_at)}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-slate-900">
                            {p.payer_name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {formatPhone(p.payer_phone)}
                            {p.payer_cpf ? ` • ${formatCpf(p.payer_cpf)}` : ""}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <div className="space-y-0.5">
                            {p.items.map((item) => (
                              <p key={item.id} className="text-slate-700">
                                <span className="font-medium">
                                  {item.traveler_name}
                                </span>{" "}
                                <span className="text-slate-500">
                                  ({formatBRL(item.amount_cents)})
                                </span>
                              </p>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 pr-3 whitespace-nowrap">
                          {p.method === "PIX" ? (
                            <span className="inline-flex items-center gap-1 font-medium text-teal-800">
                              <QrCode className="h-3.5 w-3.5" /> Pix
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-indigo-800">
                              <CreditCard className="h-3.5 w-3.5" /> Cartão{" "}
                              {p.installments}x
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-right font-bold text-slate-900 whitespace-nowrap">
                          {formatBRL(p.total_amount_cents)}
                        </td>
                        <td className="py-3 pr-3 whitespace-nowrap">
                          {p.status === "CONFIRMED" && (
                            <div>
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" /> Confirmado
                              </span>
                              {p.confirmed_by_name && (
                                <p className="text-[10px] text-slate-500 mt-0.5">
                                  Baixa: {p.confirmed_by_name}
                                </p>
                              )}
                            </div>
                          )}
                          {p.status === "PENDING" &&
                            (p.passenger_marked_paid_at ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-800">
                                <Clock className="h-3 w-3" />{" "}
                                {p.proof_data_url
                                  ? "Comprovante enviado"
                                  : "Informado como pago"}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                <Clock className="h-3 w-3" /> Aguardando
                              </span>
                            ))}
                          {p.status === "CANCELLED" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                              <XCircle className="h-3 w-3" /> Cancelado
                            </span>
                          )}
                        </td>
                        <td className="no-print py-3 text-right whitespace-nowrap space-x-1">
                          {p.proof_data_url && (
                            <button
                              type="button"
                              onClick={() => setViewingProof(p)}
                              className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer"
                            >
                              Ver Comprovante
                            </button>
                          )}
                          {p.status === "PENDING" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleConfirmPayment(p.id)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                            >
                              Dar Baixa
                            </button>
                          )}
                          {p.status !== "CANCELLED" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleCancelPayment(p.id)}
                              className="rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              {p.status === "CONFIRMED" ? "Estornar" : "Cancelar"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setReceiptPayment(p)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <FileText className="h-3 w-3 inline mr-0.5" />
                            Recibo
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 3: TRAVELERS LIST */}
        {activeTab === "travelers" && (
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Lista Geral de Passageiros &amp; Acompanhantes
                </h2>
                <p className="text-xs text-slate-500">
                  Controle individual de quitação, saldo restante e embarque.
                </p>
              </div>
              <a
                href={csvTravelersUrl}
                className="no-print inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar Lista CSV
              </a>
            </div>

            <div className="no-print grid gap-2.5 sm:grid-cols-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={travSearch}
                  onChange={(e) => setTravSearch(e.target.value)}
                  placeholder="Buscar viajante, responsável ou CPF..."
                  className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs outline-none focus:border-teal-600"
                />
              </div>
              <div className="flex items-center gap-2">
                <Filter className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <select
                  value={travStatus}
                  onChange={(e) => setTravStatus(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="ALL">Status: Todos</option>
                  <option value="QUITADO">Quitado</option>
                  <option value="PARCIAL">Parcial (Com entrada)</option>
                  <option value="PENDENTE">Pendente (Sem pagamento)</option>
                  <option value="DESISTENTE">Desistentes</option>
                </select>
              </div>
              <select
                value={travBoarding}
                onChange={(e) => setTravBoarding(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="ALL">Embarque: Todos os pontos</option>
                {settings.boarding_points.map((pt) => (
                  <option key={pt} value={pt}>
                    {pt}
                  </option>
                ))}
              </select>
            </div>

            {filteredTravelers.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">
                Nenhum passageiro encontrado.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                      <th className="py-3 pr-3">Viajante</th>
                      <th className="py-3 pr-3">Vínculo / Responsável</th>
                      <th className="py-3 pr-3">Embarque</th>
                      <th className="py-3 pr-3 text-right">Valor Vaga</th>
                      <th className="py-3 pr-3 text-right">Pago</th>
                      <th className="py-3 pr-3 text-right">Restante</th>
                      <th className="py-3 pr-3">Status</th>
                      <th className="no-print py-3 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTravelers.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-3">
                          <p className="font-semibold text-slate-900">
                            {t.name}
                            {t.age !== null ? (
                              <span className="ml-1.5 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] text-indigo-800">
                                {t.age} {t.age === 1 ? "ano" : "anos"}
                              </span>
                            ) : (
                              t.age_group === "CHILD" && (
                                <span className="ml-1.5 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] text-indigo-800">
                                  Criança
                                </span>
                              )
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {t.cpf ? formatCpf(t.cpf) : "Sem CPF"} •{" "}
                            {formatPhone(t.phone || t.owner_phone)}
                          </p>
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              t.is_titular
                                ? "bg-teal-100 text-teal-800"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {t.is_titular ? "Titular" : "Acompanhante"}
                          </span>
                          {!t.is_titular && (
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Resp: {t.owner_name}
                            </p>
                          )}
                        </td>
                        <td className="py-3 pr-3 text-slate-700">
                          {t.boarding_point}
                        </td>
                        <td className="py-3 pr-3 text-right font-medium">
                          {t.is_withdrawn
                            ? formatBRL(t.confirmed_paid_cents)
                            : formatBRL(t.total_due_cents)}
                        </td>
                        <td className="py-3 pr-3 text-right font-semibold text-emerald-700">
                          {formatBRL(t.confirmed_paid_cents)}
                        </td>
                        <td className="py-3 pr-3 text-right font-semibold text-slate-900">
                          {formatBRL(t.remaining_cents)}
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              t.is_withdrawn
                                ? "bg-rose-100 text-rose-800"
                                : t.payment_status === "QUITADO"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : t.payment_status === "PARCIAL"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {t.is_withdrawn
                              ? "DESISTENTE"
                              : t.total_due_cents === 0
                                ? "ISENTO (< 6 anos)"
                                : t.payment_status}
                          </span>
                        </td>
                        <td className="no-print py-3 text-right whitespace-nowrap space-x-1">
                          {!t.is_withdrawn && (
                            <button
                              type="button"
                              onClick={() => {
                                setAdjustingTraveler(t);
                                setAdjustAmountInput(
                                  (t.total_due_cents / 100)
                                    .toFixed(2)
                                    .replace(".", ",")
                                );
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <Edit3 className="h-3 w-3" />
                              Ajustar R$
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleWithdrawn(t)}
                            className={`rounded-lg border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                              t.is_withdrawn
                                ? "border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100"
                                : "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
                            }`}
                          >
                            {t.is_withdrawn ? "Reativar" : "Desistente"}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteTravelerProfile(t)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                            title={
                              t.is_titular
                                ? "Apagar todo o perfil do titular"
                                : "Apagar acompanhante"
                            }
                          >
                            <Trash2 className="h-3 w-3" />
                            Apagar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 4: ORGANIZERS (UP TO 3) */}
        {activeTab === "organizers" && (
          <section className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Equipe Organizadora ({data.organizers.length}/3)
                </h2>
                <p className="text-xs text-slate-500">
                  Você pode manter até 3 organizadores com acesso completo aos
                  relatórios e configurações. Cada organizador entra usando o
                  próprio CPF.
                </p>
              </div>

              <div className="space-y-3">
                {data.organizers.map((org) => {
                  const isSelf = org.id === currentAdminId;
                  return (
                    <div
                      key={org.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-slate-900 text-sm">
                            {org.name}
                          </p>
                          {isSelf && (
                            <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                              Você
                            </span>
                          )}
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                            {org.hasPassword ? "CPF + Senha" : "Login por CPF"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          CPF: {org.cpf ? formatCpf(org.cpf) : "Não definido"}
                          {org.phone && org.phone !== "00000000000"
                            ? ` • ${formatPhone(org.phone)}`
                            : ""}
                        </p>
                      </div>

                      {!isSelf && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRemoveOrganizer(org)}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remover
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-teal-700" />
                Adicionar Outro Organizador
              </h3>

              {data.organizers.length >= 3 ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
                  Os 3 organizadores já estão cadastrados. Remova um deles ao
                  lado caso precise substituir alguém.
                </div>
              ) : (
                <form onSubmit={handleAddOrganizer} className="space-y-3.5">
                  <p className="text-xs text-slate-500">
                    Restam{" "}
                    <strong>{3 - data.organizers.length} vaga(s)</strong> de
                    organizador. Ele poderá entrar no Portal do Organizador
                    usando o CPF abaixo.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nome completo *
                    </label>
                    <input
                      type="text"
                      required
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Nome do co-organizador"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      CPF *
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      value={orgCpf}
                      onChange={(e) => setOrgCpf(maskCpfInput(e.target.value))}
                      placeholder="000.000.000-00"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        WhatsApp (opcional)
                      </label>
                      <input
                        type="text"
                        inputMode="tel"
                        value={orgPhone}
                        onChange={(e) =>
                          setOrgPhone(maskPhoneInput(e.target.value))
                        }
                        placeholder="(11) 99999-9999"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        E-mail (opcional)
                      </label>
                      <input
                        type="email"
                        value={orgEmail}
                        onChange={(e) => setOrgEmail(e.target.value)}
                        placeholder="opcional"
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Senha (opcional)
                    </label>
                    <input
                      type="password"
                      value={orgPassword}
                      onChange={(e) => setOrgPassword(e.target.value)}
                      placeholder="Deixe em branco para entrar só com CPF"
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? "Adicionando..." : "Adicionar Organizador"}
                  </button>
                </form>
              )}
            </div>
          </section>
        )}

        {/* TAB 5: SETTINGS */}
        {activeTab === "settings" && (
          <section className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleSaveSettings}
              className="lg:col-span-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
            >
              <h2 className="text-base font-bold text-slate-900">
                Configurações da Excursão e Conta Recebedora
              </h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome da Excursão
                  </label>
                  <input
                    type="text"
                    required
                    value={cfgTitle}
                    onChange={(e) => setCfgTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Destino
                  </label>
                  <input
                    type="text"
                    required
                    value={cfgDest}
                    onChange={(e) => setCfgDest(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Data de Ida
                  </label>
                  <input
                    type="date"
                    required
                    value={cfgDepDate}
                    onChange={(e) => setCfgDepDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Data de Volta
                  </label>
                  <input
                    type="date"
                    required
                    value={cfgRetDate}
                    onChange={(e) => setCfgRetDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Descrição / O que está incluso
                </label>
                <textarea
                  rows={2}
                  value={cfgInfo}
                  onChange={(e) => setCfgInfo(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Valor por pessoa (R$)
                  </label>
                  <input
                    type="text"
                    required
                    value={cfgPrice}
                    onChange={(e) => setCfgPrice(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Entrada / Sinal mínimo (R$)
                  </label>
                  <input
                    type="text"
                    required
                    value={cfgDeposit}
                    onChange={(e) => setCfgDeposit(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Total de vagas
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={cfgSeats}
                    onChange={(e) => setCfgSeats(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pontos de embarque (um por linha)
                </label>
                <textarea
                  rows={3}
                  value={cfgPoints}
                  onChange={(e) => setCfgPoints(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Dados da Sua Conta para Recebimento (Pix)
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tipo da Chave Pix
                    </label>
                    <select
                      value={cfgPixType}
                      onChange={(e) => setCfgPixType(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="CPF">CPF</option>
                      <option value="CNPJ">CNPJ</option>
                      <option value="Email">E-mail</option>
                      <option value="Telefone">Telefone</option>
                      <option value="Aleatoria">Chave Aleatória</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Chave Pix
                    </label>
                    <input
                      type="text"
                      required
                      value={cfgPixKey}
                      onChange={(e) => setCfgPixKey(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nome do Recebedor (Titular da Conta)
                    </label>
                    <input
                      type="text"
                      required
                      value={cfgReceiverName}
                      onChange={(e) => setCfgReceiverName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Banco / Instituição
                    </label>
                    <input
                      type="text"
                      required
                      value={cfgReceiverBank}
                      onChange={(e) => setCfgReceiverBank(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-4 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">
                  Modo de Cobrança / Pagamento
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label
                    className={`flex items-start gap-2.5 rounded-2xl border p-3.5 cursor-pointer transition ${
                      cfgPaymentMode === "DIRECT_PIX"
                        ? "border-teal-600 bg-teal-50/40"
                        : "border-slate-200"
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMode"
                      checked={cfgPaymentMode === "DIRECT_PIX"}
                      onChange={() => setCfgPaymentMode("DIRECT_PIX")}
                      className="mt-0.5 accent-teal-700"
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        Pix Direto (Taxa Zero)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Usa sua chave Pix acima. Passageiro envia o comprovante
                        e um organizador dá baixa.
                      </p>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 rounded-2xl border p-3.5 cursor-pointer transition ${
                      cfgPaymentMode === "MERCADOPAGO"
                        ? "border-teal-600 bg-teal-50/40"
                        : "border-slate-200"
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMode"
                      checked={cfgPaymentMode === "MERCADOPAGO"}
                      onChange={() => setCfgPaymentMode("MERCADOPAGO")}
                      className="mt-0.5 accent-teal-700"
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        Mercado Pago (API)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Pix e Cartão com baixa automática na conta Mercado Pago.
                      </p>
                    </div>
                  </label>

                  <label
                    className={`flex items-start gap-2.5 rounded-2xl border p-3.5 cursor-pointer transition ${
                      cfgPaymentMode === "SIMULATION"
                        ? "border-teal-600 bg-teal-50/40"
                        : "border-slate-200"
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMode"
                      checked={cfgPaymentMode === "SIMULATION"}
                      onChange={() => setCfgPaymentMode("SIMULATION")}
                      className="mt-0.5 accent-teal-700"
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900">
                        Simulação Local
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Para testes rápidos sem cobrança real.
                      </p>
                    </div>
                  </label>
                </div>

                {cfgPaymentMode === "MERCADOPAGO" && (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    {(cfgMpPublicKey.startsWith("TEST-") ||
                      settings.mp_access_token_preview.startsWith("TEST-")) && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
                        <strong>Ambiente de Teste (TEST-) detectado:</strong>{" "}
                        o QR Code Pix gerado no modo <code>TEST-</code> é
                        fictício e dá <em>&ldquo;chave não existe&rdquo;</em> em
                        apps de banco reais. Para testar ou receber Pix real no
                        seu banco, use as{" "}
                        <strong>Credenciais de Produção (APP_USR-)</strong>.
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Public Key (Mercado Pago)
                      </label>
                      <input
                        type="text"
                        value={cfgMpPublicKey}
                        onChange={(e) => setCfgMpPublicKey(e.target.value)}
                        placeholder="APP_USR-... ou TEST-..."
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Access Token (Mercado Pago){" "}
                        {settings.has_mp_access_token && (
                          <span className="ml-1 font-normal text-emerald-700">
                            — Salvo ({settings.mp_access_token_preview})
                          </span>
                        )}
                      </label>
                      <input
                        type="password"
                        value={cfgMpAccessToken}
                        onChange={(e) => setCfgMpAccessToken(e.target.value)}
                        placeholder={
                          settings.has_mp_access_token
                            ? "Deixe em branco para manter o token atual"
                            : "APP_USR-... ou TEST-..."
                        }
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Webhook Secret (opcional){" "}
                        {settings.has_mp_webhook_secret && (
                          <span className="ml-1 font-normal text-emerald-700">
                            — Configurado
                          </span>
                        )}
                      </label>
                      <input
                        type="password"
                        value={cfgMpWebhookSecret}
                        onChange={(e) => setCfgMpWebhookSecret(e.target.value)}
                        placeholder="Chave secreta do webhook (opcional)"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cfgUpdateUnpaid}
                  onChange={(e) => setCfgUpdateUnpaid(e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
                Atualizar também o valor da vaga para passageiros que ainda não
                iniciaram pagamentos
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  {busy ? "Salvando..." : "Salvar Configurações"}
                </button>
                {feedback && (
                  <span
                    className={`text-xs font-medium ${
                      feedback.type === "success"
                        ? "text-emerald-700"
                        : "text-rose-700"
                    }`}
                  >
                    {feedback.text}
                  </span>
                )}
              </div>
            </form>

            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 text-xs text-slate-600">
                <h3 className="text-sm font-bold text-slate-900">
                  Como ativar o Mercado Pago na sua conta
                </h3>
                <ol className="list-decimal pl-4 space-y-1.5">
                  <li>
                    Acesse o painel <strong>Mercado Pago Developers</strong>{" "}
                    (Suas integrações) e crie uma aplicação.
                  </li>
                  <li>
                    Copie a <strong>Public Key</strong> e o{" "}
                    <strong>Access Token</strong> (use credenciais de{" "}
                    <em>Teste</em> para simular ou de <em>Produção</em> para
                    cobrar de verdade).
                  </li>
                  <li>
                    Cole as chaves ao lado, selecione{" "}
                    <strong>Mercado Pago (Pix e Cartão Reais)</strong> e salve.
                  </li>
                  <li>
                    Quando publicar o site em HTTPS, cadastre o webhook:{" "}
                    <code className="font-mono break-all text-slate-800">
                      /api/webhooks/mercadopago
                    </code>{" "}
                    para confirmações em segundo plano (além da verificação
                    automática na tela do Pix).
                  </li>
                </ol>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Proof Viewer Modal */}
      {viewingProof && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-semibold text-indigo-700 uppercase">
                  Comprovante enviado • {viewingProof.receipt_code}
                </p>
                <h3 className="text-base font-bold text-slate-900">
                  {viewingProof.payer_name} —{" "}
                  {formatBRL(viewingProof.total_amount_cents)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingProof(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="text-xs text-slate-600 space-y-1">
              {viewingProof.passenger_marked_paid_at && (
                <p>
                  Enviado em:{" "}
                  <strong>
                    {formatDateTimeBR(viewingProof.passenger_marked_paid_at)}
                  </strong>
                </p>
              )}
              {viewingProof.notes && (
                <p>
                  Observação: <strong>{viewingProof.notes}</strong>
                </p>
              )}
              <p>
                Viajantes:{" "}
                {viewingProof.items
                  .map(
                    (i) =>
                      `${i.traveler_name} (${formatBRL(i.amount_cents)})`
                  )
                  .join(", ")}
              </p>
            </div>

            {viewingProof.proof_data_url && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 max-h-96 overflow-auto flex flex-col items-center">
                {viewingProof.proof_data_url.startsWith("data:application/pdf") ? (
                  <a
                    href={viewingProof.proof_data_url}
                    download={viewingProof.proof_filename || "comprovante.pdf"}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-800"
                  >
                    <Download className="h-4 w-4" />
                    Baixar Comprovante PDF ({viewingProof.proof_filename})
                  </a>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={viewingProof.proof_data_url}
                    alt="Comprovante enviado pelo passageiro"
                    className="max-h-80 rounded-xl object-contain"
                  />
                )}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setViewingProof(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Fechar
              </button>
              {viewingProof.status === "PENDING" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const id = viewingProof.id;
                    setViewingProof(null);
                    await handleConfirmPayment(id);
                  }}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  Aprovar e Dar Baixa
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Adjust Traveler Price Modal */}
      {adjustingTraveler && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">
                Ajustar Valor da Vaga
              </h3>
              <button
                type="button"
                onClick={() => setAdjustingTraveler(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Viajante: <strong>{adjustingTraveler.name}</strong> (já pago:{" "}
              {formatBRL(adjustingTraveler.confirmed_paid_cents)})
            </p>
            <form onSubmit={handleSaveAdjustDue} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Novo valor total (R$)
                </label>
                <input
                  type="text"
                  required
                  value={adjustAmountInput}
                  onChange={(e) => setAdjustAmountInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustingTraveler(null)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ReceiptModal
        payment={receiptPayment}
        excursionTitle={settings.title}
        receiverName={settings.receiver_name}
        receiverBank={settings.receiver_bank}
        pixKey={settings.pix_key}
        onClose={() => setReceiptPayment(null)}
      />
    </div>
  );
}
