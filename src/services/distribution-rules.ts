export interface ServiceAllocationRule {
  serviceSlug: string;
  mandatoryProviderEmails: readonly string[];
  optionalProviderEmails: readonly string[];
  optionalCount: number;
  totalRequired: number;
}

/**
 * Deterministic allocation rules keyed by stable service slugs and provider emails.
 * Every rule must allocate exactly 3 distinct eligible providers.
 */
export const SERVICE_ALLOCATION_RULES: Readonly<
  Record<string, ServiceAllocationRule>
> = {
  "service-1": {
    serviceSlug: "service-1",
    mandatoryProviderEmails: ["provider1@prowider.test"],
    optionalProviderEmails: [
      "provider2@prowider.test",
      "provider3@prowider.test",
      "provider4@prowider.test",
    ],
    optionalCount: 2,
    totalRequired: 3,
  },
  "service-2": {
    serviceSlug: "service-2",
    mandatoryProviderEmails: ["provider5@prowider.test"],
    optionalProviderEmails: [
      "provider6@prowider.test",
      "provider7@prowider.test",
      "provider8@prowider.test",
    ],
    optionalCount: 2,
    totalRequired: 3,
  },
  "service-3": {
    serviceSlug: "service-3",
    mandatoryProviderEmails: [
      "provider1@prowider.test",
      "provider4@prowider.test",
    ],
    optionalProviderEmails: [
      "provider2@prowider.test",
      "provider3@prowider.test",
      "provider5@prowider.test",
      "provider6@prowider.test",
      "provider7@prowider.test",
      "provider8@prowider.test",
    ],
    optionalCount: 1,
    totalRequired: 3,
  },
};

export interface UtcMonthWindow {
  periodStart: Date;
  periodEnd: Date;
  periodStartIso: string;
  periodEndIso: string;
}

/**
 * Formats a UTC date as YYYY-MM-DD for safe PostgreSQL DATE casts.
 */
export function toUtcDateString(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Returns the calendar-month quota window in UTC for the given reference date.
 */
export function getUtcMonthWindow(
  referenceDate: Date = new Date()
): UtcMonthWindow {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();

  const periodStart = new Date(Date.UTC(year, month, 1));
  const periodEnd = new Date(Date.UTC(year, month + 1, 0));

  return {
    periodStart,
    periodEnd,
    periodStartIso: toUtcDateString(periodStart),
    periodEndIso: toUtcDateString(periodEnd),
  };
}

export interface RoundRobinCandidate {
  id: string;
  eligible: boolean;
}

/**
 * Selects up to `requiredCount` eligible providers from an ordered optional pool,
 * starting immediately after `lastAssignedProviderId` and wrapping around once.
 *
 * Returns the selected provider IDs in selection order. The final element becomes
 * the new persisted rotation cursor when allocation commits.
 */
export function selectOptionalProvidersRoundRobin(
  orderedPool: readonly RoundRobinCandidate[],
  lastAssignedProviderId: string | null,
  requiredCount: number
): string[] {
  if (requiredCount <= 0 || orderedPool.length === 0) {
    return [];
  }

  const lastIndex = lastAssignedProviderId
    ? orderedPool.findIndex((item) => item.id === lastAssignedProviderId)
    : -1;
  const startIndex = lastIndex >= 0 ? (lastIndex + 1) % orderedPool.length : 0;

  const selected: string[] = [];
  const seen = new Set<string>();

  for (let offset = 0; offset < orderedPool.length; offset++) {
    if (selected.length >= requiredCount) {
      break;
    }

    const candidate = orderedPool[(startIndex + offset) % orderedPool.length];
    if (!candidate || !candidate.eligible || seen.has(candidate.id)) {
      continue;
    }

    selected.push(candidate.id);
    seen.add(candidate.id);
  }

  return selected;
}
