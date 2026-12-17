"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Bus,
  CalendarDays,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Users,
  Wallet,
} from "lucide-react";
import { formatBRL, formatDateBR } from "@/lib/format";

interface ExcursionPublicInfo {
  title: string;
  destination: string;
  departure_date: string;
  return_date: string;
  departure_info: string;
  price_per_person_cents: number;
  min_deposit_cents: number;
  total_seats: number;
  occupied_seats: number;
  available_seats: number;
  boarding_points: string[];
  receiver_name: string;
  receiver_bank: string;
  payment_mode: string;
}

interface HomeClientProps {
  excursion: ExcursionPublicInfo;
  currentUser: { id: number; name: string; role: "PASSENGER" | "ADMIN" } | null;
  initialTab?: "register" | "login";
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

export default function HomeClient({
  excursion,
  currentUser,
  initialTab = "register",
}: HomeClientProps) {
  const [tab, setTab] = useState<"register" | "login">(initialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Register state
  const [name, setName] = useState("");
  const [cpf, setCpf] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [boardingPoint, setBoardingPoint] = useState(
    excursion.boarding_points[0] || ""
  );
  const [notes, setNotes] = useState("");

  // Login state
  const [loginCpf, setLoginCpf] = useState("");

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          cpf,
          email,
          phone,
          boardingPoint,
          notes,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Erro ao cadastrar.");
        return;
      }
      window.location.replace("/painel");
    } catch {
      setError("Falha de conexão ao realizar cadastro.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: loginCpf,
          scope: "PASSENGER",
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: { role: "PASSENGER" | "ADMIN" };
      };
      if (!res.ok) {
        setError(data.error || "Erro ao entrar.");
        return;
      }
      if (data.user?.role === "ADMIN") {
        window.location.replace("/admin");
      } else {
        window.location.replace("/painel");
      }
    } catch {
      setError("Falha de conexão ao entrar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white shadow-xs">
              <Bus className="h-5 w-5" />
            </div>
            <div>
              <span className="font-bold text-slate-900 tracking-tight">
                ExcursãoPay
              </span>
              <p className="text-[11px] text-slate-500 leading-none">
                Reservas &amp; Pagamentos
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {currentUser ? (
              <Link
                href={currentUser.role === "ADMIN" ? "/admin" : "/painel"}
                className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 transition"
              >
                {currentUser.role === "ADMIN"
                  ? "Ir para Painel Admin"
                  : `Minha Reserva (${currentUser.name.split(" ")[0]})`}
              </Link>
            ) : (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                Área do Organizador
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Excursion Info Column */}
          <section className="lg:col-span-6 space-y-5">
            <div className="rounded-3xl bg-gradient-to-br from-teal-800 via-teal-700 to-emerald-700 p-6 sm:p-8 text-white shadow-lg">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur-xs">
                <MapPin className="h-3.5 w-3.5" />
                {excursion.destination}
              </div>
              <h1 className="mt-4 text-2xl sm:text-3xl font-bold tracking-tight">
                {excursion.title}
              </h1>
              <p className="mt-2.5 text-sm sm:text-base text-teal-50/90 leading-relaxed">
                {excursion.departure_info}
              </p>

              <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white/10 p-3.5 backdrop-blur-xs">
                  <div className="flex items-center gap-1.5 text-xs text-teal-100">
                    <CalendarDays className="h-3.5 w-3.5" />
                    Ida e Volta
                  </div>
                  <p className="mt-1 text-sm font-semibold">
                    {formatDateBR(excursion.departure_date)} a{" "}
                    {formatDateBR(excursion.return_date)}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/10 p-3.5 backdrop-blur-xs">
                  <div className="flex items-center gap-1.5 text-xs text-teal-100">
                    <Users className="h-3.5 w-3.5" />
                    Vagas disponíveis
                  </div>
                  <p className="mt-1 text-sm font-semibold">
                    {excursion.available_seats} de {excursion.total_seats} vagas
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-2xl bg-slate-950/25 p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs text-teal-100">Valor por pessoa</p>
                    <p className="text-2xl font-bold">
                      {formatBRL(excursion.price_per_person_cents)}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-teal-100">
                      Entrada mínima para reserva
                    </p>
                    <p className="text-base font-semibold text-amber-300">
                      {formatBRL(excursion.min_deposit_cents)}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-teal-100/90 border-t border-white/10 pt-2">
                  Crianças menores de 6 anos são <strong>isentas</strong>{" "}
                  (passagem R$ 0,00).
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <h2 className="font-semibold text-slate-900 flex items-center gap-2 text-sm">
                <Wallet className="h-4 w-4 text-teal-700" />
                Como funciona sua inscrição e pagamento
              </h2>
              <ul className="space-y-2.5 text-sm text-slate-600">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                  <span>
                    <strong className="text-slate-900">Cadastro rápido:</strong>{" "}
                    crie sua conta e escolha seu ponto de embarque.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                  <span>
                    <strong className="text-slate-900">
                      Leve acompanhantes:
                    </strong>{" "}
                    adicione familiares ou amigos no seu painel e pague por
                    todos em um único Pix ou Cartão.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                  <span>
                    <strong className="text-slate-900">
                      Pagamento flexível:
                    </strong>{" "}
                    pague o valor total de uma vez ou dê uma entrada/sinal e
                    acompanhe o saldo restante.
                  </span>
                </li>
              </ul>

              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600">
                <p className="font-semibold text-slate-800">
                  Pontos de embarque disponíveis:
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {excursion.boarding_points.map((pt) => (
                    <span
                      key={pt}
                      className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-slate-700"
                    >
                      {pt}
                    </span>
                  ))}
                </div>
                <p className="mt-2.5 text-[11px] text-slate-500">
                  Recebedor: <strong>{excursion.receiver_name}</strong> (
                  {excursion.receiver_bank}) • Modo:{" "}
                  {excursion.payment_mode === "SIMULATION"
                    ? "Simulação Local"
                    : excursion.payment_mode === "DIRECT_PIX"
                      ? "Pix Direto"
                      : excursion.payment_mode === "MERCADOPAGO"
                        ? "Mercado Pago"
                        : excursion.payment_mode}
                </p>
              </div>
            </div>
          </section>

          {/* Auth Card Column */}
          <section className="lg:col-span-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 shadow-sm">
              <div className="grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab("register");
                    setError(null);
                  }}
                  className={`rounded-xl py-2.5 text-sm font-semibold transition cursor-pointer ${
                    tab === "register"
                      ? "bg-white text-teal-800 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Fazer Cadastro
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab("login");
                    setError(null);
                  }}
                  className={`rounded-xl py-2.5 text-sm font-semibold transition cursor-pointer ${
                    tab === "login"
                      ? "bg-white text-teal-800 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Já tenho conta
                </button>
              </div>

              {error && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                  {error}
                </div>
              )}

              {tab === "register" ? (
                <form onSubmit={handleRegister} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nome completo *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex: Maria Aparecida Silva"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        CPF *
                      </label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        value={cpf}
                        onChange={(e) => setCpf(maskCpfInput(e.target.value))}
                        placeholder="000.000.000-00"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        WhatsApp / Telefone *
                      </label>
                      <input
                        type="text"
                        required
                        inputMode="tel"
                        value={phone}
                        onChange={(e) =>
                          setPhone(maskPhoneInput(e.target.value))
                        }
                        placeholder="(11) 99999-9999"
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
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
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seuemail@exemplo.com"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Ponto de embarque *
                    </label>
                    <select
                      value={boardingPoint}
                      onChange={(e) => setBoardingPoint(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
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
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Ex: restrição alimentar, preferência de poltrona..."
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading || excursion.available_seats === 0}
                    className="w-full rounded-xl bg-teal-700 py-3 text-sm font-semibold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50 transition cursor-pointer"
                  >
                    {excursion.available_seats === 0
                      ? "Vagas Esgotadas"
                      : loading
                        ? "Cadastrando..."
                        : "Criar Cadastro e Ir para Pagamento"}
                  </button>
                  <p className="text-center text-xs text-slate-500">
                    Após cadastrar, você poderá adicionar acompanhantes e pagar
                    via Pix ou Cartão.
                  </p>
                </form>
              ) : (
                <form onSubmit={handleLogin} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      CPF cadastrado *
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      value={loginCpf}
                      onChange={(e) =>
                        setLoginCpf(maskCpfInput(e.target.value))
                      }
                      placeholder="000.000.000-00"
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20"
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      Não precisa de senha: basta informar o seu CPF cadastrado
                      para acessar sua reserva e pagamentos.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-teal-700 py-3 text-sm font-semibold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50 transition cursor-pointer"
                  >
                    {loading ? "Entrando..." : "Entrar na Minha Reserva"}
                  </button>
                </form>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
