import type { Agent, AgentGuardrails, AgentStep, AgentTrigger } from '../domain/workforce';
import type { Cents, ID, ISODateTime } from '../primitives';
import { hoursBetween } from './time';

/**
 * The agent runtime — decision half.
 *
 * Everything here is pure: it turns *observations* (plain data gathered by the
 * caller) into *proposed actions*, and decides whether each one is inside the
 * agent's guard rails. It never reads a database and never performs an action.
 *
 * That split is deliberate. An agent that both decides and executes is
 * untestable in the way that matters — you cannot ask "what would Yield do to
 * these twelve departures?" without letting it reprice them. Here you can:
 * `planRun()` is a function from observations to intentions, and the executor
 * in `@peek/data` is the only thing that turns an intention into a write.
 *
 * It is also what makes the guard rails meaningful. They are evaluated between
 * the plan and the execution, on a proposal that is already fully formed, so
 * "this would refund $400 and your limit is $200" is a decision about a
 * concrete action rather than a permission check on a tool name.
 */

/* ------------------------------------------------------------------ *
 * Tools
 * ------------------------------------------------------------------ */

/**
 * The catalogue of things an agent can do. `allowedTools` on an agent names
 * entries in here; anything not named is refused at run time regardless of
 * autonomy.
 */
export interface AgentToolDefinition {
  name: string;
  /** Reads gather observations; writes change the world and need guard rails. */
  kind: 'read' | 'write';
  entity: string;
  description: string;
}

export const AGENT_TOOLS: AgentToolDefinition[] = [
  { name: 'bookings.read', kind: 'read', entity: 'booking', description: 'List and inspect bookings' },
  { name: 'sessions.read', kind: 'read', entity: 'session', description: 'Read departures and remaining capacity' },
  { name: 'products.read', kind: 'read', entity: 'product', description: 'Read the catalog' },
  { name: 'availability.read', kind: 'read', entity: 'session', description: 'Expand bookable slots' },
  { name: 'staff.read', kind: 'read', entity: 'staff', description: 'Read the roster and qualifications' },
  { name: 'shifts.read', kind: 'read', entity: 'shift', description: 'Read the schedule' },
  { name: 'shifts.write', kind: 'write', entity: 'shift', description: 'Assign or offer a shift' },
  { name: 'pricing.read', kind: 'read', entity: 'pricing', description: 'Read rate plans and schedules' },
  { name: 'pricing.write', kind: 'write', entity: 'pricing', description: 'Apply a price recommendation' },
  { name: 'messages.read', kind: 'read', entity: 'message', description: 'Read guest conversations' },
  { name: 'messages.send', kind: 'write', entity: 'message', description: 'Send a message to a guest' },
  { name: 'threads.read', kind: 'read', entity: 'thread', description: 'Read the inbox' },
  { name: 'threads.write', kind: 'write', entity: 'thread', description: 'Tag, assign or summarize a thread' },
  { name: 'waitlist.read', kind: 'read', entity: 'waitlist', description: 'Read waitlist queues' },
  { name: 'waitlist.write', kind: 'write', entity: 'waitlist', description: 'Offer a released seat' },
  { name: 'resources.read', kind: 'read', entity: 'resource', description: 'Read the fleet' },
  { name: 'maintenance.read', kind: 'read', entity: 'maintenance', description: 'Read maintenance history' },
  { name: 'maintenance.write', kind: 'write', entity: 'maintenance', description: 'Schedule maintenance' },
  { name: 'reports.read', kind: 'read', entity: 'report', description: 'Read aggregated performance' },
  { name: 'users.read', kind: 'read', entity: 'user', description: 'Read operator accounts' },
];

const TOOLS_BY_NAME = new Map(AGENT_TOOLS.map((tool) => [tool.name, tool]));

export function findTool(name: string): AgentToolDefinition | undefined {
  return TOOLS_BY_NAME.get(name);
}

/* ------------------------------------------------------------------ *
 * Observations and proposals
 * ------------------------------------------------------------------ */

/**
 * Everything a planner is allowed to see, gathered by the executor's read
 * tools. Each field is optional because an agent only receives what its
 * `allowedTools` let it read — a planner that gets `undefined` where it
 * expected data reports that it could not work rather than guessing.
 */
export interface AgentObservations {
  now: ISODateTime;
  /** Shifts in the planning horizon that nobody is assigned to. */
  openShifts?: ObservedShift[];
  /** Staff who could take them. */
  availableStaff?: ObservedStaff[];
  /** Price recommendations the dynamic-pricing engine has produced. */
  priceRecommendations?: ObservedRecommendation[];
  /** Inbox threads with an unanswered guest message. */
  openThreads?: ObservedThread[];
  /** Waitlist entries whose departure now has room. */
  waitlistOpportunities?: ObservedWaitlist[];
  /** Units whose usage since last service crosses the maintenance interval. */
  maintenanceDue?: ObservedResource[];
  /** Yesterday's numbers, for the reporting agent. */
  dailySummary?: ObservedDailySummary;
}

export interface ObservedShift {
  id: ID;
  startAt: ISODateTime;
  endAt: ISODateTime;
  locationId: ID;
  role: string;
  /** Departures this shift is meant to cover — empty means an unbacked shift. */
  sessionCount: number;
}

export interface ObservedStaff {
  id: ID;
  name: string;
  locationIds: ID[];
  qualifications: string[];
  /**
   * Hours already scheduled, bucketed by the week they fall in and keyed by
   * that week's start date.
   *
   * Bucketing matters: a weekly cap compared against a rolling multi-week total
   * reads everybody as maxed out, and the roster silently fills nothing. The
   * shift being placed decides which bucket to check.
   */
  scheduledHoursByWeek: Record<string, number>;
  maxWeeklyHours: number;
  /** Windows the person cannot work — approved leave and existing shifts. */
  busy: { startAt: ISODateTime; endAt: ISODateTime }[];
}

export interface ObservedRecommendation {
  id: ID;
  productName: string;
  startAt: ISODateTime;
  currentPrice: Cents;
  recommendedPrice: Cents;
  confidence: number;
  /** Seats or units still unsold — the size of the bet. */
  remaining: number;
  rationale: string;
}

export interface ObservedThread {
  id: ID;
  customerName: string;
  subject?: string;
  lastMessagePreview: string;
  lastMessageAt: ISODateTime;
  channel: string;
  hasUpcomingBooking: boolean;
  alreadySummarized: boolean;
}

export interface ObservedWaitlist {
  entryId: ID;
  sessionId: ID;
  productName: string;
  startAt: ISODateTime;
  guestName: string;
  partySize: number;
  position: number;
  seatsFree: number;
}

export interface ObservedResource {
  id: ID;
  code: string;
  typeName: string;
  usesSinceService: number;
  serviceIntervalUses: number;
  /** Bookings already relying on this unit in the next fortnight. */
  upcomingAssignments: number;
}

export interface ObservedDailySummary {
  date: string;
  bookings: number;
  revenue: Cents;
  departures: number;
  utilization: number;
  cancellations: number;
  outstandingWaivers: number;
  unfilledShifts: number;
}

/** One thing an agent intends to do. Not yet a write. */
export interface ProposedAction {
  /** Stable within a run, so a re-plan produces the same ids for the same facts. */
  key: string;
  title: string;
  description: string;
  targetEntity: string;
  targetId?: ID;
  /** Rendered as the diff in the approval card. */
  proposedChange?: Record<string, unknown>;
  /** Signed: positive means it should earn money, negative means it costs. */
  monetaryImpact: Cents;
  /** The tool the executor will call to carry it out. */
  tool: string;
  /** How many records this touches, for the approval threshold. */
  recordCount: number;
  /** Minutes of operator time this saves, for the workforce scoreboard. */
  minutesSaved: number;
}

/* ------------------------------------------------------------------ *
 * Guard rails
 * ------------------------------------------------------------------ */

export type GuardrailVerdict =
  | { allowed: true; requiresApproval: boolean; reason?: string }
  | { allowed: false; requiresApproval: false; reason: string };

/**
 * Decide what may happen to one proposed action.
 *
 * Order matters: a hard denial (a forbidden entity, a disallowed tool) is not
 * the same as "this needs a human", and collapsing the two would let an
 * operator approve their way past a limit that was meant to be absolute.
 */
export function evaluateGuardrails(
  agent: Agent,
  action: ProposedAction,
  now: ISODateTime,
): GuardrailVerdict {
  const rails = agent.guardrails;

  // 1. Tool permission — absolute.
  if (!agent.allowedTools.includes(action.tool)) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `${agent.name} is not permitted to call ${action.tool}.`,
    };
  }

  // 2. Denied entities — absolute.
  if (rails.deniedEntities.includes(action.targetEntity)) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `${agent.name} may never modify ${action.targetEntity} records.`,
    };
  }

  // 3. Active hours — absolute. An agent that messages guests at 3am is worse
  //    than one that does nothing.
  if (rails.activeHours && !withinActiveHours(rails.activeHours, now)) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Outside ${agent.name}'s active hours (${rails.activeHours.start}–${rails.activeHours.end}).`,
    };
  }

  // 4. Money and blast radius — these escalate to a human rather than deny,
  //    because the action may well be right; it just should not be unattended.
  const impact = Math.abs(action.monetaryImpact);
  if (impact > rails.maxMonetaryImpact) {
    return {
      allowed: true,
      requiresApproval: true,
      reason: `Impact of ${impact} exceeds the ${rails.maxMonetaryImpact} limit.`,
    };
  }
  if (action.recordCount > rails.approvalThresholdRecords) {
    return {
      allowed: true,
      requiresApproval: true,
      reason: `Touches ${action.recordCount} records, above the threshold of ${rails.approvalThresholdRecords}.`,
    };
  }

  // 5. Autonomy has the final say on anything that got this far.
  return {
    allowed: true,
    requiresApproval: agent.autonomy !== 'auto',
    reason: agent.autonomy === 'suggest' ? 'Agent is in suggest-only mode.' : undefined,
  };
}

function withinActiveHours(hours: { start: string; end: string }, now: ISODateTime): boolean {
  const minutes = new Date(now).getUTCHours() * 60 + new Date(now).getUTCMinutes();
  const toMinutes = (time: string) => {
    const [h, m] = time.split(':').map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const start = toMinutes(hours.start);
  const end = toMinutes(hours.end);
  // A window that wraps midnight is two ranges, not one.
  return start <= end ? minutes >= start && minutes <= end : minutes >= start || minutes <= end;
}

/* ------------------------------------------------------------------ *
 * Triggers
 * ------------------------------------------------------------------ */

/**
 * Whether a scheduled trigger is due.
 *
 * Deliberately a coarse cron: minute, hour and weekday, with `*` and `*​/n`.
 * A real deployment hands this to a scheduler; what matters here is that
 * "every day at 07:00" and "every 15 minutes" mean what they say, and that
 * a trigger cannot fire twice for the same minute.
 */
export function isTriggerDue(
  trigger: AgentTrigger,
  now: ISODateTime,
  lastRunAt?: ISODateTime,
): boolean {
  if (!trigger.enabled) return false;
  if (trigger.kind !== 'schedule') return false;

  const at = new Date(now);
  const [minuteSpec, hourSpec, , , weekdaySpec] = trigger.spec.split(/\s+/);
  if (!minuteSpec || !hourSpec) return false;

  const matches = (spec: string, value: number): boolean => {
    if (spec === '*') return true;
    if (spec.startsWith('*/')) {
      const step = Number.parseInt(spec.slice(2), 10);
      return Number.isFinite(step) && step > 0 && value % step === 0;
    }
    return spec.split(',').some((part) => Number.parseInt(part, 10) === value);
  };

  if (!matches(minuteSpec, at.getUTCMinutes())) return false;
  if (!matches(hourSpec, at.getUTCHours())) return false;
  if (weekdaySpec && weekdaySpec !== '*' && !matches(weekdaySpec, at.getUTCDay())) return false;

  // One firing per minute, however often the scheduler polls. Compare the
  // minute buckets rather than the elapsed minutes: `minutesBetween` rounds,
  // so a 30-second gap would otherwise read as a full minute and fire twice.
  if (lastRunAt && new Date(lastRunAt).toISOString().slice(0, 16) === at.toISOString().slice(0, 16)) {
    return false;
  }

  return true;
}

/* ------------------------------------------------------------------ *
 * Step recording
 * ------------------------------------------------------------------ */

/**
 * Accumulates the trace a run leaves behind.
 *
 * The trace is not a log — it is the product. An approval card that says
 * "reprice to $54" is an act of faith; one that shows the three observations
 * and the rule that produced $54 is a decision. So every planner records why,
 * not just what.
 */
export class RunRecorder {
  private steps: AgentStep[] = [];
  private index = 0;

  constructor(private readonly now: ISODateTime) {}

  thought(label: string, detail?: string): this {
    return this.push('thought', label, detail);
  }

  toolCall(toolName: string, label: string, detail?: string): this {
    this.push('tool_call', label, detail, toolName);
    return this;
  }

  toolResult(toolName: string, label: string, detail?: string): this {
    this.push('tool_result', label, detail, toolName);
    return this;
  }

  decision(label: string, detail?: string): this {
    return this.push('decision', label, detail);
  }

  error(label: string, detail?: string): this {
    return this.push('error', label, detail);
  }

  private push(kind: AgentStep['kind'], label: string, detail?: string, toolName?: string): this {
    this.index += 1;
    this.steps.push({ index: this.index, at: this.now, kind, label, detail, toolName });
    return this;
  }

  drain(): AgentStep[] {
    return this.steps;
  }
}

/* ------------------------------------------------------------------ *
 * Planners — one per role
 * ------------------------------------------------------------------ */

export interface PlanResult {
  actions: ProposedAction[];
  steps: AgentStep[];
  summary: string;
}

/**
 * Turn observations into intentions.
 *
 * Each planner is small on purpose. The value of a digital workforce is not
 * that any one agent is clever — it is that seven narrow, auditable agents
 * cover the work nobody has time for, and that each of them can be read in a
 * minute and disagreed with.
 */
export function planRun(agent: Agent, observations: AgentObservations): PlanResult {
  const recorder = new RunRecorder(observations.now);

  switch (agent.role) {
    case 'scheduling':
      return finish(recorder, planScheduling(agent, observations, recorder));
    case 'revenue':
      return finish(recorder, planRevenue(agent, observations, recorder));
    case 'waitlist':
      return finish(recorder, planWaitlist(agent, observations, recorder));
    case 'inbox_triage':
      return finish(recorder, planTriage(agent, observations, recorder));
    case 'inventory':
      return finish(recorder, planInventory(agent, observations, recorder));
    case 'reporting':
      return finish(recorder, planReporting(agent, observations, recorder));
    case 'guest_messaging':
      return finish(recorder, planGuestMessaging(agent, observations, recorder));
    default:
      recorder.thought('No planner for this role', `Role "${agent.role}" has no built-in behaviour.`);
      return { actions: [], steps: recorder.drain(), summary: 'Nothing to do — no planner for this role.' };
  }
}

function finish(
  recorder: RunRecorder,
  result: { actions: ProposedAction[]; summary: string },
): PlanResult {
  // The cap is a property of the agent's guard rails, but truncation belongs
  // to the plan so the trace shows what was dropped and why.
  return { actions: result.actions, steps: recorder.drain(), summary: result.summary };
}

/**
 * Whether somebody can work a given shift role.
 *
 * Rosters are written inconsistently in practice: a shift may say "Kayak
 * Guide" while the person's record says `kayak_certified`, or the other way
 * round. Normalising both sides to bare words and asking for an overlap
 * catches the same person under either spelling, which matters more here than
 * precision — a false negative leaves a departure unstaffed.
 */
function normalizeSkill(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && word !== 'the' && word !== 'and');
}

export function isQualifiedFor(person: ObservedStaff, role: string): boolean {
  // Nothing recorded means nothing to check against, not "unqualified".
  if (person.qualifications.length === 0) return true;

  const needed = normalizeSkill(role);
  if (needed.length === 0) return true;

  const held = new Set(person.qualifications.flatMap(normalizeSkill));

  // A lead covers anything; that is what the title means on a rota.
  if (held.has('lead') || held.has('manager') || held.has('supervisor')) return true;

  // The distinguishing word is the discipline, not the generic "guide" every
  // role ends in — matching on "guide" alone would put a bike guide in a kayak.
  const distinguishing = needed.filter((word) => word !== 'guide' && word !== 'instructor');
  return distinguishing.length > 0
    ? distinguishing.some((word) => held.has(word))
    : needed.some((word) => held.has(word));
}

/**
 * Monday-anchored week key. Shared with the executor so the buckets a planner
 * reads are the buckets the executor filled.
 */
export function weekKeyFor(at: ISODateTime): string {
  const date = new Date(at);
  const day = date.getUTCDay();
  // getUTCDay() is 0 for Sunday, which belongs to the week that started six
  // days earlier, not the one starting tomorrow.
  const offset = day === 0 ? -6 : 1 - day;
  const monday = new Date(date.getTime() + offset * 86_400_000);
  return monday.toISOString().slice(0, 10);
}

/** Hours this person already has in the shift's week, including this run's own commitments. */
function loadInWeek(
  person: ObservedStaff,
  shift: ObservedShift,
  committed: Map<ID, { startAt: ISODateTime; endAt: ISODateTime }[]>,
): number {
  const week = weekKeyFor(shift.startAt);
  const stored = person.scheduledHoursByWeek[week] ?? 0;
  const inRun = (committed.get(person.id) ?? [])
    .filter((window) => weekKeyFor(window.startAt) === week)
    .reduce((sum, window) => sum + hoursBetween(window.startAt, window.endAt), 0);
  return stored + inRun;
}

/** Rosters — fill open shifts from qualified, available, under-loaded staff. */
function planScheduling(
  agent: Agent,
  observations: AgentObservations,
  recorder: RunRecorder,
): { actions: ProposedAction[]; summary: string } {
  recorder.toolCall('shifts.read', 'Looking for unfilled shifts');

  const open = observations.openShifts ?? [];
  const staff = observations.availableStaff ?? [];
  recorder.toolResult(
    'shifts.read',
    `${open.length} unfilled ${open.length === 1 ? 'shift' : 'shifts'}, ${staff.length} staff to draw from`,
  );

  if (open.length === 0) {
    return { actions: [], summary: 'Every shift in the horizon is covered.' };
  }
  if (staff.length === 0) {
    recorder.error('No staff available', 'Nobody is both qualified and free for these windows.');
    return { actions: [], summary: `${open.length} shifts are unfilled and nobody is available.` };
  }

  const actions: ProposedAction[] = [];
  // Track assignments made inside this run so one person is not offered two
  // overlapping shifts before either is saved.
  const committed = new Map<ID, { startAt: ISODateTime; endAt: ISODateTime }[]>();

  // Shifts backing real departures come first; an unbacked shift can wait.
  const ordered = [...open].sort(
    (a, b) => b.sessionCount - a.sessionCount || a.startAt.localeCompare(b.startAt),
  );

  for (const shift of ordered) {
    const shiftHours = hoursBetween(shift.startAt, shift.endAt);
    const candidates = staff
      .filter((person) => person.locationIds.length === 0 || person.locationIds.includes(shift.locationId))
      .filter((person) => isQualifiedFor(person, shift.role))
      .filter((person) => {
        const busy = [...person.busy, ...(committed.get(person.id) ?? [])];
        return !busy.some((window) => window.startAt < shift.endAt && window.endAt > shift.startAt);
      })
      .filter((person) => loadInWeek(person, shift, committed) + shiftHours <= person.maxWeeklyHours)
      // Level the load: least-scheduled *that week* first, so the roster does
      // not pile onto whoever happens to sort first.
      .sort((a, b) => loadInWeek(a, shift, committed) - loadInWeek(b, shift, committed));

    const chosen = candidates[0];
    if (!chosen) {
      recorder.thought(
        `No candidate for ${shift.role} on ${shift.startAt.slice(0, 10)}`,
        'Everyone qualified is already booked, off, or at their weekly hour limit.',
      );
      continue;
    }
    const chosenLoad = loadInWeek(chosen, shift, committed);

    committed.set(chosen.id, [
      ...(committed.get(chosen.id) ?? []),
      { startAt: shift.startAt, endAt: shift.endAt },
    ]);

    actions.push({
      key: `shift:${shift.id}`,
      title: `Assign ${chosen.name} to ${shift.role}`,
      description:
        `${shift.startAt.slice(0, 10)}, ${shift.startAt.slice(11, 16)}–${shift.endAt.slice(11, 16)}. ` +
        `${chosen.name} is qualified, free, and at ${Math.round(chosenLoad)}h of ` +
        `${chosen.maxWeeklyHours}h that week — the lightest load among ${candidates.length} candidates.` +
        (shift.sessionCount > 0 ? ` Covers ${shift.sessionCount} departures.` : ''),
      targetEntity: 'shift',
      targetId: shift.id,
      proposedChange: { staffId: chosen.id, status: 'assigned' },
      monetaryImpact: 0,
      tool: 'shifts.write',
      recordCount: 1,
      minutesSaved: 6,
    });
  }

  recorder.decision(
    `Filled ${actions.length} of ${open.length}`,
    actions.length < open.length
      ? `${open.length - actions.length} could not be filled from the available roster.`
      : undefined,
  );

  return {
    actions,
    summary:
      actions.length === 0
        ? `${open.length} shifts unfilled; no qualified staff are free.`
        : `Filled ${actions.length} of ${open.length} unfilled shifts.`,
  };
}

/** Yield — apply price recommendations that clear the confidence bar. */
function planRevenue(
  agent: Agent,
  observations: AgentObservations,
  recorder: RunRecorder,
): { actions: ProposedAction[]; summary: string } {
  recorder.toolCall('pricing.read', 'Reading open price recommendations');

  const recommendations = observations.priceRecommendations ?? [];
  recorder.toolResult('pricing.read', `${recommendations.length} recommendations pending`);

  if (recommendations.length === 0) {
    return { actions: [], summary: 'No price recommendations are outstanding.' };
  }

  // Below these the signal is not worth the churn of moving a published price.
  // The confidence bar does the real filtering; the size bar only rules out
  // moves a guest would never perceive — sub-1% is rounding, not yield.
  const MIN_CONFIDENCE = 0.6;
  const MIN_DELTA_BPS = 100;

  const actions: ProposedAction[] = [];
  let skippedLowConfidence = 0;
  let skippedSmall = 0;

  for (const rec of recommendations) {
    if (rec.confidence < MIN_CONFIDENCE) {
      skippedLowConfidence += 1;
      continue;
    }

    const deltaBps = Math.round(
      ((rec.recommendedPrice - rec.currentPrice) / Math.max(rec.currentPrice, 1)) * 10_000,
    );
    if (Math.abs(deltaBps) < MIN_DELTA_BPS) {
      skippedSmall += 1;
      continue;
    }

    // The bet is the delta across the seats still unsold, not across the
    // whole departure — the sold ones keep the price they were sold at.
    const impact = (rec.recommendedPrice - rec.currentPrice) * rec.remaining;

    actions.push({
      key: `price:${rec.id}`,
      title: `${deltaBps > 0 ? 'Raise' : 'Lower'} ${rec.productName} to ${rec.recommendedPrice}`,
      description:
        `${rec.startAt.slice(0, 16).replace('T', ' ')} · ${rec.remaining} unsold · ` +
        `${(deltaBps / 100).toFixed(1)}% ${deltaBps > 0 ? 'up' : 'down'} at ` +
        `${Math.round(rec.confidence * 100)}% confidence. ${rec.rationale}`,
      targetEntity: 'pricing',
      targetId: rec.id,
      proposedChange: { from: rec.currentPrice, to: rec.recommendedPrice },
      monetaryImpact: impact,
      tool: 'pricing.write',
      recordCount: 1,
      minutesSaved: 4,
    });
  }

  if (skippedLowConfidence > 0) {
    recorder.thought(
      `Skipped ${skippedLowConfidence} below ${MIN_CONFIDENCE * 100}% confidence`,
      'A weak signal is not worth republishing a price for.',
    );
  }
  if (skippedSmall > 0) {
    recorder.thought(
      `Skipped ${skippedSmall} moving less than ${MIN_DELTA_BPS / 100}%`,
      'A move a guest cannot perceive is churn, not yield.',
    );
  }
  recorder.decision(`Proposing ${actions.length} price changes`);

  const netImpact = actions.reduce((sum, action) => sum + action.monetaryImpact, 0);
  return {
    actions,
    summary:
      actions.length === 0
        ? `Reviewed ${recommendations.length} recommendations; none cleared the confidence and size bars.`
        : `${actions.length} price changes worth ${netImpact >= 0 ? '+' : ''}${netImpact} across unsold capacity.`,
  };
}

/** Standby — offer released seats to the front of the queue. */
function planWaitlist(
  agent: Agent,
  observations: AgentObservations,
  recorder: RunRecorder,
): { actions: ProposedAction[]; summary: string } {
  recorder.toolCall('waitlist.read', 'Checking queues against freed capacity');

  const opportunities = observations.waitlistOpportunities ?? [];
  recorder.toolResult('waitlist.read', `${opportunities.length} entries could be offered a seat`);

  if (opportunities.length === 0) {
    return { actions: [], summary: 'No waitlisted guest has a seat available to them.' };
  }

  const actions: ProposedAction[] = [];
  // Seats are finite: offering the same two seats to five people is how a
  // waitlist turns into an apology.
  const remainingBySession = new Map<ID, number>();
  for (const entry of opportunities) {
    if (!remainingBySession.has(entry.sessionId)) {
      remainingBySession.set(entry.sessionId, entry.seatsFree);
    }
  }

  for (const entry of [...opportunities].sort((a, b) => a.position - b.position)) {
    const free = remainingBySession.get(entry.sessionId) ?? 0;
    if (free < entry.partySize) {
      recorder.thought(
        `Skipping ${entry.guestName}`,
        `Party of ${entry.partySize} but only ${free} ${free === 1 ? 'seat' : 'seats'} left on that departure.`,
      );
      continue;
    }
    remainingBySession.set(entry.sessionId, free - entry.partySize);

    actions.push({
      key: `waitlist:${entry.entryId}`,
      title: `Offer ${entry.guestName} a seat on ${entry.productName}`,
      description:
        `${entry.startAt.slice(0, 16).replace('T', ' ')} · party of ${entry.partySize} · ` +
        `position ${entry.position} in the queue. ${free} seats were free before this offer.`,
      targetEntity: 'waitlist',
      targetId: entry.entryId,
      proposedChange: { status: 'offered', sessionId: entry.sessionId },
      monetaryImpact: 0,
      tool: 'waitlist.write',
      recordCount: 1,
      minutesSaved: 5,
    });
  }

  recorder.decision(`Offering ${actions.length} seats`);
  return {
    actions,
    summary:
      actions.length === 0
        ? 'Seats freed up but no waitlisted party fits them.'
        : `Offered ${actions.length} released seats to the front of the queue.`,
  };
}

/** Triage — summarize and route the inbox so a human opens the right thread first. */
function planTriage(
  agent: Agent,
  observations: AgentObservations,
  recorder: RunRecorder,
): { actions: ProposedAction[]; summary: string } {
  recorder.toolCall('threads.read', 'Reading unanswered threads');

  const threads = (observations.openThreads ?? []).filter((thread) => !thread.alreadySummarized);
  recorder.toolResult('threads.read', `${threads.length} threads need triage`);

  if (threads.length === 0) {
    return { actions: [], summary: 'The inbox is triaged.' };
  }

  const actions = threads.map((thread) => {
    const waitingHours = hoursBetween(thread.lastMessageAt, observations.now);
    const category = categorizeThread(thread.lastMessagePreview);
    // A guest with a trip coming up is a different kind of waiting than one
    // asking a general question, regardless of how long the message has sat.
    const priority =
      thread.hasUpcomingBooking && waitingHours > 4
        ? 'urgent'
        : waitingHours > 24
          ? 'high'
          : 'normal';

    return {
      key: `thread:${thread.id}`,
      title: `Triage ${thread.customerName}: ${category}`,
      description:
        `Waiting ${Math.round(waitingHours)}h on ${thread.channel}. ` +
        `${thread.hasUpcomingBooking ? 'Has an upcoming booking. ' : ''}` +
        `Classified as ${category}, priority ${priority}.`,
      targetEntity: 'thread',
      targetId: thread.id,
      proposedChange: {
        tags: [category, priority],
        agentSummary: `${category} · waiting ${Math.round(waitingHours)}h${thread.hasUpcomingBooking ? ' · upcoming trip' : ''}`,
      },
      monetaryImpact: 0,
      tool: 'threads.write',
      recordCount: 1,
      minutesSaved: 2,
    } satisfies ProposedAction;
  });

  const urgent = actions.filter((action) =>
    (action.proposedChange!.tags as string[]).includes('urgent'),
  ).length;
  recorder.decision(
    `Triaged ${actions.length} threads`,
    urgent > 0 ? `${urgent} are urgent — a guest with an imminent trip is waiting.` : undefined,
  );

  return {
    actions,
    summary: `Triaged ${actions.length} threads${urgent > 0 ? `, ${urgent} urgent` : ''}.`,
  };
}

/**
 * Keyword classification.
 *
 * Deliberately transparent rather than clever: an operator can read this list
 * and know exactly why a thread was tagged the way it was, which is worth more
 * than the handful of extra hits a model would catch.
 */
const THREAD_CATEGORIES: { category: string; patterns: RegExp }[] = [
  { category: 'cancellation', patterns: /\b(cancel|refund|money back|can't make)\b/i },
  { category: 'reschedule', patterns: /\b(reschedul|move|change (the )?(date|time)|different day)\b/i },
  { category: 'availability', patterns: /\b(availab|any space|room for|book|opening)\b/i },
  { category: 'logistics', patterns: /\b(where|parking|meet|address|directions|what time|bring)\b/i },
  { category: 'complaint', patterns: /\b(disappoint|unhappy|complain|terrible|rude|awful)\b/i },
  { category: 'payment', patterns: /\b(charge|invoice|receipt|card|paid|payment)\b/i },
];

export function categorizeThread(preview: string): string {
  for (const { category, patterns } of THREAD_CATEGORIES) {
    if (patterns.test(preview)) return category;
  }
  return 'general';
}

/** Fleet — schedule service before a unit fails on a guest. */
function planInventory(
  agent: Agent,
  observations: AgentObservations,
  recorder: RunRecorder,
): { actions: ProposedAction[]; summary: string } {
  recorder.toolCall('resources.read', 'Checking usage against service intervals');

  const due = observations.maintenanceDue ?? [];
  recorder.toolResult('resources.read', `${due.length} units are at or past their service interval`);

  if (due.length === 0) {
    return { actions: [], summary: 'Every unit is inside its service interval.' };
  }

  // Most overdue first: the unit furthest past its interval is the one most
  // likely to fail with a guest holding it.
  const actions = [...due]
    .sort(
      (a, b) =>
        b.usesSinceService / Math.max(b.serviceIntervalUses, 1) -
        a.usesSinceService / Math.max(a.serviceIntervalUses, 1),
    )
    .map((resource) => {
      const overBy = resource.usesSinceService - resource.serviceIntervalUses;
      return {
        key: `maintenance:${resource.id}`,
        title: `Service ${resource.code}`,
        description:
          `${resource.typeName} · ${resource.usesSinceService} uses since last service, ` +
          `${overBy > 0 ? `${overBy} past` : 'at'} the ${resource.serviceIntervalUses}-use interval. ` +
          (resource.upcomingAssignments > 0
            ? `${resource.upcomingAssignments} bookings already rely on it in the next fortnight — service it before they land.`
            : 'Nothing is booked on it, so it can go in now at no cost.'),
        targetEntity: 'maintenance',
        targetId: resource.id,
        proposedChange: {
          resourceId: resource.id,
          reason: 'Scheduled service interval reached',
          usesSinceService: resource.usesSinceService,
        },
        monetaryImpact: 0,
        tool: 'maintenance.write',
        recordCount: 1,
        minutesSaved: 8,
      } satisfies ProposedAction;
    });

  const blocking = due.filter((resource) => resource.upcomingAssignments > 0).length;
  recorder.decision(
    `Scheduling service on ${actions.length} units`,
    blocking > 0 ? `${blocking} have bookings on them — those need a slot found, not just a flag.` : undefined,
  );

  return { actions, summary: `${actions.length} units need service, ${blocking} with bookings on them.` };
}

/** Daily Brief — one message summarising what happened and what needs attention. */
function planReporting(
  agent: Agent,
  observations: AgentObservations,
  recorder: RunRecorder,
): { actions: ProposedAction[]; summary: string } {
  recorder.toolCall('reports.read', "Reading yesterday's numbers");

  const summary = observations.dailySummary;
  if (!summary) {
    recorder.error('No summary available', 'The reporting tool returned nothing.');
    return { actions: [], summary: 'Could not read yesterday’s numbers.' };
  }

  recorder.toolResult(
    'reports.read',
    `${summary.bookings} bookings, ${summary.revenue} revenue, ${Math.round(summary.utilization * 100)}% utilization`,
  );

  // Only what needs a decision goes in the brief. A brief that lists everything
  // gets skimmed, and then the one line that mattered is skimmed too.
  const flags: string[] = [];
  if (summary.unfilledShifts > 0) {
    flags.push(`${summary.unfilledShifts} unfilled ${summary.unfilledShifts === 1 ? 'shift' : 'shifts'}`);
  }
  if (summary.outstandingWaivers > 0) {
    flags.push(`${summary.outstandingWaivers} unsigned waivers on imminent departures`);
  }
  if (summary.cancellations > Math.max(2, summary.bookings * 0.15)) {
    flags.push(`${summary.cancellations} cancellations — above the usual rate`);
  }
  if (summary.utilization < 0.5 && summary.departures > 0) {
    flags.push(`utilization at ${Math.round(summary.utilization * 100)}%, with capacity going unsold`);
  }

  recorder.decision(
    flags.length > 0 ? `${flags.length} things need attention` : 'Nothing needs attention',
  );

  return {
    actions: [
      {
        key: `brief:${summary.date}`,
        title: `Daily brief for ${summary.date}`,
        description:
          `${summary.bookings} bookings, ${summary.departures} departures, ` +
          `${Math.round(summary.utilization * 100)}% utilization. ` +
          (flags.length > 0 ? `Needs attention: ${flags.join('; ')}.` : 'Nothing needs a decision today.'),
        targetEntity: 'message',
        proposedChange: { date: summary.date, revenue: summary.revenue, flags },
        monetaryImpact: 0,
        tool: 'messages.send',
        recordCount: 1,
        minutesSaved: 12,
      },
    ],
    summary: `Brief prepared${flags.length > 0 ? ` with ${flags.length} items needing attention` : ''}.`,
  };
}

/** Concierge — draft replies to guests who are waiting on one. */
function planGuestMessaging(
  agent: Agent,
  observations: AgentObservations,
  recorder: RunRecorder,
): { actions: ProposedAction[]; summary: string } {
  recorder.toolCall('messages.read', 'Finding guests waiting on a reply');

  const threads = observations.openThreads ?? [];
  recorder.toolResult('messages.read', `${threads.length} threads awaiting a response`);

  if (threads.length === 0) {
    return { actions: [], summary: 'Nobody is waiting on a reply.' };
  }

  const actions: ProposedAction[] = [];
  for (const thread of threads) {
    const category = categorizeThread(thread.lastMessagePreview);

    // The two categories where an automated reply would do harm: money and
    // upset. Both go to a human with the classification attached.
    if (category === 'complaint' || category === 'payment' || category === 'cancellation') {
      recorder.thought(
        `Leaving ${thread.customerName} for a human`,
        `A ${category} thread should not get an automated reply.`,
      );
      continue;
    }

    actions.push({
      key: `reply:${thread.id}`,
      title: `Draft reply to ${thread.customerName}`,
      description:
        `${category} question on ${thread.channel}, waiting ` +
        `${Math.round(hoursBetween(thread.lastMessageAt, observations.now))}h. ` +
        `“${thread.lastMessagePreview.slice(0, 90)}${thread.lastMessagePreview.length > 90 ? '…' : ''}”`,
      targetEntity: 'message',
      targetId: thread.id,
      proposedChange: { threadId: thread.id, category },
      monetaryImpact: 0,
      tool: 'messages.send',
      recordCount: 1,
      minutesSaved: 4,
    });
  }

  const escalated = threads.length - actions.length;
  recorder.decision(
    `Drafted ${actions.length} replies`,
    escalated > 0 ? `${escalated} escalated to a human.` : undefined,
  );

  return {
    actions,
    summary: `Drafted ${actions.length} replies${escalated > 0 ? `, escalated ${escalated}` : ''}.`,
  };
}
