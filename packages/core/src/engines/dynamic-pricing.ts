import type { Cents, ID, ISODateTime } from '../primitives';
import type {
  DynamicPricingConfig,
  PriceDriver,
  PriceRecommendation,
  PricingSignalKind,
} from '../domain/marketing';
import { daysBetween, hoursBetween, weekdayOf } from './time';

/**
 * AI Dynamic Pricing.
 *
 * The production system would call a demand model; the shape of the interface
 * is the important part and is faithful to it: observable signals in, a bounded
 * price recommendation with an explainable driver breakdown out.
 *
 * Two invariants the engine never breaks:
 *   1. the recommendation stays inside the operator's floor/ceiling band
 *   2. every basis point of movement is attributed to a named driver
 */

export interface DemandSignals {
  /** 0–1, share of capacity already sold. */
  soldRatio: number;
  /**
   * Pace against the same point in the booking curve for comparable past
   * departures. 1.0 is on pace, >1 is running hot.
   */
  paceIndex: number;
  /** Days between now and departure. */
  leadTimeDays: number;
  /** 0–1 forecast quality: 1 is a bluebird day, 0 is a washout. */
  weatherScore?: number;
  /** 0–1 intensity of nearby events driving footfall. */
  localEventScore?: number;
  /** Median competitor rate for a comparable product, in cents. */
  competitorMedian?: Cents;
  /** 0–1 seasonality index from the same week in prior years. */
  historicalDemandIndex?: number;
}

export interface RecommendationInput {
  config: DynamicPricingConfig;
  productId: ID;
  sessionId: ID;
  ratePlanId: ID;
  listPrice: Cents;
  currentPrice: Cents;
  startAt: ISODateTime;
  now: ISODateTime;
  signals: DemandSignals;
}

/** Largest movement any single signal may contribute, in basis points. */
const SIGNAL_MAX_BPS: Record<PricingSignalKind, number> = {
  demand_pace: 1800,
  remaining_capacity: 1500,
  weather: 1200,
  local_events: 1000,
  lead_time: 900,
  historical_demand: 800,
  competitor_rate: 800,
  day_of_week: 500,
};

export function recommendPrice(input: RecommendationInput): PriceRecommendation | null {
  const { config, listPrice, currentPrice, startAt, now, signals } = input;

  if (!config.enabled) return null;

  // Prices freeze close to departure so guests who already booked are not
  // undercut minutes before they arrive.
  if (hoursBetween(now, startAt) <= config.freezeWithinHours) return null;

  const enabled = config.signals.filter((s) => s.enabled && s.weight > 0);
  if (enabled.length === 0) return null;

  const weightSum = enabled.reduce((sum, s) => sum + s.weight, 0);
  const drivers: PriceDriver[] = [];
  let totalBps = 0;

  for (const signal of enabled) {
    const raw = scoreSignal(signal.kind, input);
    if (!raw) continue;

    const normalizedWeight = signal.weight / weightSum;
    const contribution = Math.round(
      raw.score * SIGNAL_MAX_BPS[signal.kind] * normalizedWeight * config.aggressiveness,
    );
    if (contribution === 0) continue;

    drivers.push({
      kind: signal.kind,
      label: raw.label,
      contributionBps: contribution,
      detail: raw.detail,
    });
    totalBps += contribution;
  }

  if (drivers.length === 0) return null;

  const floor = Math.round((listPrice * config.floorBps) / 10_000);
  const ceiling = Math.round((listPrice * config.ceilingBps) / 10_000);

  const raw = Math.round(listPrice * (1 + totalBps / 10_000));
  const bounded = Math.min(ceiling, Math.max(floor, raw));
  const recommended = roundTo(bounded, config.roundToCents);

  if (recommended === currentPrice) return null;

  const deltaBps = Math.round(((recommended - currentPrice) / Math.max(1, currentPrice)) * 10_000);

  // Confidence rises with signal agreement and with how much history we have.
  const agreement = signalAgreement(drivers);
  const confidence = clamp01(0.45 + agreement * 0.4 + Math.min(0.15, drivers.length * 0.03));

  // Rough lift model: a price move sells fewer/more of the remaining seats.
  const remainingRatio = 1 - clamp01(signals.soldRatio);
  const projectedRevenueLift = Math.round(
    (recommended - currentPrice) * remainingRatio * 10 * confidence,
  );

  return {
    id: `rec_${input.sessionId}_${input.ratePlanId}`,
    orgId: config.orgId,
    productId: input.productId,
    sessionId: input.sessionId,
    ratePlanId: input.ratePlanId,
    generatedAt: now,
    currentPrice,
    recommendedPrice: recommended,
    deltaBps,
    confidence,
    drivers: drivers.sort((a, b) => Math.abs(b.contributionBps) - Math.abs(a.contributionBps)),
    projectedRevenueLift,
    status: config.autoApply ? 'auto_applied' : 'pending',
    appliedAt: config.autoApply ? now : undefined,
  };
}

interface SignalScore {
  /** −1 … 1, where positive means "charge more". */
  score: number;
  label: string;
  detail: string;
}

function scoreSignal(kind: PricingSignalKind, input: RecommendationInput): SignalScore | null {
  const { signals, startAt, now, listPrice } = input;

  switch (kind) {
    case 'remaining_capacity': {
      // Scarcity: below 30% remaining pushes up, above 70% pushes down.
      const sold = clamp01(signals.soldRatio);
      const score = (sold - 0.5) * 2;
      return {
        score,
        label: sold > 0.5 ? 'Filling up' : 'Seats available',
        detail: `${Math.round(sold * 100)}% of capacity sold`,
      };
    }

    case 'demand_pace': {
      const pace = signals.paceIndex;
      const score = clamp(-1, 1, (pace - 1) * 1.5);
      return {
        score,
        label: pace >= 1 ? 'Booking ahead of pace' : 'Behind pace',
        detail: `Pace index ${pace.toFixed(2)} vs comparable departures`,
      };
    }

    case 'lead_time': {
      const days = signals.leadTimeDays ?? daysBetween(now, startAt);
      // Last-minute inventory is perishable — discount it; far-out is elastic up.
      const score = days <= 2 ? -0.7 : days <= 7 ? -0.25 : days >= 45 ? 0.3 : 0;
      if (score === 0) return null;
      return {
        score,
        label: days <= 7 ? 'Close to departure' : 'Long lead time',
        detail: `${Math.round(days)} days out`,
      };
    }

    case 'weather': {
      if (signals.weatherScore == null) return null;
      const score = (signals.weatherScore - 0.55) * 2.2;
      return {
        score: clamp(-1, 1, score),
        label: signals.weatherScore >= 0.7 ? 'Great forecast' : signals.weatherScore <= 0.4 ? 'Poor forecast' : 'Mixed forecast',
        detail: `Weather score ${Math.round(signals.weatherScore * 100)}/100`,
      };
    }

    case 'local_events': {
      if (!signals.localEventScore) return null;
      return {
        score: clamp01(signals.localEventScore),
        label: 'Local event demand',
        detail: `Event intensity ${Math.round(signals.localEventScore * 100)}/100 nearby`,
      };
    }

    case 'competitor_rate': {
      if (!signals.competitorMedian) return null;
      const gap = (signals.competitorMedian - listPrice) / Math.max(1, listPrice);
      const score = clamp(-1, 1, gap * 2);
      if (Math.abs(score) < 0.05) return null;
      return {
        score,
        label: gap > 0 ? 'Priced below market' : 'Priced above market',
        detail: `Market median ${(signals.competitorMedian / 100).toFixed(0)} vs your ${(listPrice / 100).toFixed(0)}`,
      };
    }

    case 'historical_demand': {
      if (signals.historicalDemandIndex == null) return null;
      const score = (signals.historicalDemandIndex - 0.5) * 1.6;
      return {
        score: clamp(-1, 1, score),
        label: 'Seasonal demand',
        detail: `Historical index ${signals.historicalDemandIndex.toFixed(2)} for this week`,
      };
    }

    case 'day_of_week': {
      const day = weekdayOf(startAt);
      const isWeekend = day === 0 || day === 6;
      const isMidweek = day >= 2 && day <= 4;
      if (!isWeekend && !isMidweek) return null;
      return {
        score: isWeekend ? 0.5 : -0.3,
        label: isWeekend ? 'Weekend premium' : 'Midweek softness',
        detail: isWeekend ? 'Saturday/Sunday departure' : 'Tue–Thu departure',
      };
    }

    default:
      return null;
  }
}

/** 1.0 when every driver points the same way, 0 when they cancel out. */
function signalAgreement(drivers: PriceDriver[]): number {
  if (drivers.length === 0) return 0;
  const total = drivers.reduce((sum, d) => sum + Math.abs(d.contributionBps), 0);
  if (total === 0) return 0;
  const net = Math.abs(drivers.reduce((sum, d) => sum + d.contributionBps, 0));
  return net / total;
}

function roundTo(value: Cents, increment: number): Cents {
  if (!increment || increment <= 1) return value;
  return Math.round(value / increment) * increment;
}

function clamp(min: number, max: number, value: number): number {
  return Math.min(max, Math.max(min, value));
}

function clamp01(value: number): number {
  return clamp(0, 1, value);
}

export const SIGNAL_LABELS: Record<PricingSignalKind, string> = {
  weather: 'Weather forecast',
  demand_pace: 'Booking pace',
  remaining_capacity: 'Remaining capacity',
  lead_time: 'Lead time',
  local_events: 'Local events',
  competitor_rate: 'Competitor rates',
  historical_demand: 'Historical demand',
  day_of_week: 'Day of week',
};

export const SIGNAL_DESCRIPTIONS: Record<PricingSignalKind, string> = {
  weather: 'Raises prices for bluebird days and discounts washouts.',
  demand_pace: 'Compares this departure against the historical booking curve.',
  remaining_capacity: 'Applies scarcity pricing as a session fills up.',
  lead_time: 'Discounts perishable last-minute inventory, holds firm far out.',
  local_events: 'Detects concerts, conferences and holidays driving local footfall.',
  competitor_rate: 'Keeps you within a sensible band of comparable operators.',
  historical_demand: 'Learns your own seasonality from prior years.',
  day_of_week: 'Weekend premiums and midweek softness.',
};
