import { getSessionUser } from "@/lib/auth";
import { getPaymentsWithDetails, getTravelersWithBalances } from "@/lib/db";
import { formatCpf, formatDateTimeBR, formatPhone } from "@/lib/format";

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

function formatMoneyPlain(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return new Response("Acesso restrito ao organizador.", { status: 403 });
  }

  const url = new URL(request.url);
  const type = url.searchParams.get("type") === "travelers" ? "travelers" : "payments";
  const statusFilter = url.searchParams.get("status") || "ALL";
  const methodFilter = url.searchParams.get("method") || "ALL";
  const boardingFilter = url.searchParams.get("boardingPoint") || "ALL";
  const search = (url.searchParams.get("search") || "").trim().toLowerCase();

  const csvLines: string[] = [];

  if (type === "payments") {
    let payments = await getPaymentsWithDetails();
    if (statusFilter !== "ALL") {
      payments = payments.filter((p) => p.status === statusFilter);
    }
    if (methodFilter !== "ALL") {
      payments = payments.filter((p) => p.method === methodFilter);
    }
    if (search) {
      payments = payments.filter(
        (p) =>
          p.receipt_code.toLowerCase().includes(search) ||
          p.payer_name.toLowerCase().includes(search) ||
          (p.payer_cpf || "").includes(search) ||
          p.items.some((i) => i.traveler_name.toLowerCase().includes(search))
      );
    }

    const header = [
      "Codigo Recibo",
      "Data Criacao",
      "Data Confirmacao",
      "Pagador (Titular)",
      "CPF Pagador",
      "Telefone Pagador",
      "Metodo",
      "Parcelas",
      "Status",
      "Valor Total (R$)",
      "Viajantes Contemplados",
    ];
    csvLines.push(header.map(csvCell).join(";"));

    for (const p of payments) {
      const statusLabel =
        p.status === "CONFIRMED"
          ? "Confirmado"
          : p.status === "PENDING"
            ? "Aguardando"
            : "Cancelado";
      const itemsText = p.items
        .map(
          (i) =>
            `${i.traveler_name} (R$ ${formatMoneyPlain(i.amount_cents)})`
        )
        .join(" | ");
      csvLines.push(
        [
          p.receipt_code,
          formatDateTimeBR(p.created_at),
          formatDateTimeBR(p.confirmed_at),
          p.payer_name,
          p.payer_cpf ? formatCpf(p.payer_cpf) : "",
          formatPhone(p.payer_phone),
          p.method === "PIX" ? "Pix" : "Cartão",
          `${p.installments}x`,
          statusLabel,
          formatMoneyPlain(p.total_amount_cents),
          itemsText,
        ]
          .map(csvCell)
          .join(";")
      );
    }
  } else {
    let travelers = await getTravelersWithBalances();
    if (statusFilter === "DESISTENTE") {
      travelers = travelers.filter((t) => t.is_withdrawn);
    } else if (statusFilter !== "ALL") {
      travelers = travelers.filter(
        (t) => !t.is_withdrawn && t.payment_status === statusFilter
      );
    }
    if (boardingFilter !== "ALL") {
      travelers = travelers.filter((t) => t.boarding_point === boardingFilter);
    }
    if (search) {
      travelers = travelers.filter(
        (t) =>
          t.name.toLowerCase().includes(search) ||
          t.owner_name.toLowerCase().includes(search) ||
          (t.cpf || "").includes(search)
      );
    }

    const header = [
      "Viajante",
      "Vinculo",
      "Responsavel Financeiro",
      "CPF",
      "Telefone",
      "Faixa Etaria",
      "Ponto de Embarque",
      "Valor da Vaga (R$)",
      "Pago Confirmado (R$)",
      "Saldo Restante (R$)",
      "Status Financeiro",
      "Observacoes",
    ];
    csvLines.push(header.map(csvCell).join(";"));

    for (const t of travelers) {
      csvLines.push(
        [
          t.name,
          t.is_titular ? "Titular" : "Acompanhante",
          t.owner_name,
          t.cpf ? formatCpf(t.cpf) : "",
          formatPhone(t.phone || t.owner_phone),
          t.age !== null
            ? `${t.age} anos`
            : t.age_group === "CHILD"
              ? "Criança"
              : "Adulto",
          t.boarding_point,
          formatMoneyPlain(t.total_due_cents),
          formatMoneyPlain(t.confirmed_paid_cents),
          formatMoneyPlain(t.remaining_cents),
          t.is_withdrawn
            ? "DESISTENTE"
            : t.total_due_cents === 0
              ? "ISENTO"
              : t.payment_status,
          t.notes || "",
        ]
          .map(csvCell)
          .join(";")
      );
    }
  }

  const bom = "\uFEFF";
  const csvBody = bom + csvLines.join("\r\n");
  const filename =
    type === "payments"
      ? "relatorio-pagamentos-excursao.csv"
      : "lista-viajantes-excursao.csv";

  return new Response(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
