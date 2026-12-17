import {
  ExcursionSettings,
  getExcursionSettings,
  getPaymentsWithDetails,
  getTravelersWithBalances,
  PaymentWithDetails,
  TravelerWithBalance,
} from "./db";
import { listOrganizers, OrganizerSummary } from "./organizers";

export interface AdminReportData {
  settings: ExcursionSettings;
  organizers: OrganizerSummary[];
  summary: {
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
  };
  boardingBreakdown: Array<{
    boardingPoint: string;
    count: number;
    confirmedCents: number;
  }>;
  travelers: TravelerWithBalance[];
  payments: PaymentWithDetails[];
}

export async function buildAdminReport(): Promise<AdminReportData> {
  const [settings, travelers, payments, organizers] = await Promise.all([
    getExcursionSettings(),
    getTravelersWithBalances(),
    getPaymentsWithDetails(),
    listOrganizers(),
  ]);

  const totalConfirmedCents = travelers.reduce(
    (sum, t) => sum + t.confirmed_paid_cents,
    0
  );
  const totalRemainingCents = travelers.reduce(
    (sum, t) => sum + t.remaining_cents,
    0
  );
  const totalExpectedCents = totalConfirmedCents + totalRemainingCents;

  let totalPendingPaymentsCents = 0;
  let pixConfirmedCents = 0;
  let cardConfirmedCents = 0;
  let pendingTransactionsCount = 0;
  let confirmedTransactionsCount = 0;

  for (const p of payments) {
    if (p.status === "PENDING") {
      totalPendingPaymentsCents += p.total_amount_cents;
      pendingTransactionsCount += 1;
    } else if (p.status === "CONFIRMED") {
      confirmedTransactionsCount += 1;
      if (p.method === "PIX") pixConfirmedCents += p.total_amount_cents;
      if (p.method === "CARD") cardConfirmedCents += p.total_amount_cents;
    }
  }

  let quitadosCount = 0;
  let parciaisCount = 0;
  let pendentesCount = 0;
  let titularsCount = 0;
  let companionsCount = 0;
  let withdrawnCount = 0;
  let activeTravelers = 0;

  const boardingMap = new Map<
    string,
    { boardingPoint: string; count: number; confirmedCents: number }
  >();

  for (const t of travelers) {
    if (t.is_titular) titularsCount += 1;
    else companionsCount += 1;

    if (t.is_withdrawn) {
      withdrawnCount += 1;
      continue;
    }

    activeTravelers += 1;

    if (t.payment_status === "QUITADO") quitadosCount += 1;
    else if (t.payment_status === "PARCIAL") parciaisCount += 1;
    else pendentesCount += 1;

    const entry = boardingMap.get(t.boarding_point) ?? {
      boardingPoint: t.boarding_point,
      count: 0,
      confirmedCents: 0,
    };
    entry.count += 1;
    entry.confirmedCents += t.confirmed_paid_cents;
    boardingMap.set(t.boarding_point, entry);
  }

  return {
    settings,
    organizers,
    summary: {
      totalExpectedCents,
      totalConfirmedCents,
      totalRemainingCents,
      totalPendingPaymentsCents,
      pixConfirmedCents,
      cardConfirmedCents,
      totalTravelers: travelers.length,
      activeTravelers,
      withdrawnCount,
      titularsCount,
      companionsCount,
      availableSeats: Math.max(0, settings.total_seats - activeTravelers),
      quitadosCount,
      parciaisCount,
      pendentesCount,
      pendingTransactionsCount,
      confirmedTransactionsCount,
    },
    boardingBreakdown: Array.from(boardingMap.values()),
    travelers,
    payments,
  };
}
