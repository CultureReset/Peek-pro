import type {
  Agent,
  AgentRun,
  AgentTask,
  ApiKey,
  AppInstall,
  AuditEvent,
  Automation,
  Booking,
  Channel,
  ChannelListing,
  Customer,
  ID,
  MessageTemplate,
  Message,
  Notification,
  Product,
  SyncEvent,
  Thread,
  WebhookEndpoint,
  Workflow,
  WorkflowRun,
} from '@peek/core';
import { addDays, addMinutes, dateKey } from '@peek/core';
import { stamps, type SeedContext } from './context';

/**
 * Stage 6 — connectivity, the digital workforce, and guest communications.
 */
export function seedConnect(
  ctx: SeedContext,
  input: { products: Product[]; bookings: Booking[]; customers: Customer[] },
) {
  const { orgId, now, rng } = ctx;
  const distributable = input.products.filter((p) => p.channelsEnabled && p.status === 'active');

  /* --------------------------- channels ------------------------ */

  const channelSpecs: [ID, Channel['key'], string, Channel['status'], number, Channel['protocol']][] = [
    ['chn_0001', 'viator', 'Viator', 'connected', 2500, 'octo'],
    ['chn_0002', 'getyourguide', 'GetYourGuide', 'connected', 2200, 'octo'],
    ['chn_0003', 'airbnb_experiences', 'Airbnb Experiences', 'connected', 2000, 'native_api'],
    ['chn_0004', 'expedia', 'Expedia Local Expert', 'error', 2800, 'octo'],
    ['chn_0005', 'klook', 'Klook', 'pending_review', 2400, 'octo'],
    ['chn_0006', 'google_things_to_do', 'Google Things to do', 'connected', 0, 'octo'],
    ['chn_0007', 'tripadvisor', 'Tripadvisor Experiences', 'not_connected', 2500, 'octo'],
    ['chn_0008', 'civitatis', 'Civitatis', 'not_connected', 2000, 'octo'],
  ];

  const channels: Channel[] = channelSpecs.map(([id, key, name, status, commissionBps, protocol]) => {
    const connected = status === 'connected';
    const bookings30d = connected ? rng.int(12, 180) : 0;
    return {
      id,
      orgId,
      key,
      name,
      protocol,
      status,
      commissionBps,
      paymentModel: key === 'google_things_to_do' ? 'operator_collects' : 'ota_collects',
      connectedAt: status === 'not_connected' ? undefined : addDays(now, -rng.int(40, 300)),
      lastSyncAt: connected ? addMinutes(now, -rng.int(1, 25)) : status === 'error' ? addMinutes(now, -rng.int(120, 900)) : undefined,
      syncErrors: status === 'error' ? rng.int(3, 18) : 0,
      syncIntervalMinutes: 15,
      settings: {
        allocationPercent: connected ? rng.pick([60, 75, 80, 100]) : 100,
        rateUpliftBps: commissionBps > 0 ? Math.round(commissionBps * 0.8) : 0,
        cutoffHours: 4,
        autoAcceptBookings: true,
        productIds: connected ? distributable.map((p) => p.id) : [],
        realtimeAvailability: protocol === 'octo',
      },
      stats: {
        bookings30d,
        revenue30d: bookings30d * rng.int(7000, 16000),
        commission30d: Math.round(bookings30d * rng.int(7000, 16000) * (commissionBps / 10_000)),
        cancellationRate: rng.float(0.03, 0.14),
        averageLeadTimeDays: rng.float(4, 26),
      },
      ...stamps(addDays(now, -rng.int(60, 320))),
    };
  });

  const channelListings: ChannelListing[] = [];
  let listingIndex = 0;
  for (const channel of channels.filter((c) => c.status === 'connected' || c.status === 'error')) {
    for (const product of distributable) {
      channelListings.push({
        id: `chl_${String(++listingIndex).padStart(4, '0')}`,
        orgId,
        channelId: channel.id,
        productId: product.id,
        externalProductId: `${channel.key.toUpperCase().slice(0, 3)}-${rng.int(10000, 99999)}`,
        externalOptionIds: {},
        status: rng.weighted([['live', 8], ['submitted', 1], ['paused', 1]] as const),
        lastPushedAt: addMinutes(now, -rng.int(2, 400)),
        ...stamps(addDays(now, -rng.int(20, 200))),
      });
    }
  }

  const syncEvents: SyncEvent[] = [];
  let syncIndex = 0;
  for (const channel of channels.filter((c) => c.connectedAt)) {
    for (let i = 0; i < 22; i += 1) {
      const failed = channel.status === 'error' && i < 4;
      syncEvents.push({
        id: `syn_${String(++syncIndex).padStart(5, '0')}`,
        orgId,
        channelId: channel.id,
        at: addMinutes(now, -(i * rng.int(14, 40) + rng.int(1, 12))),
        direction: rng.bool(0.7) ? 'push' : 'pull',
        kind: rng.weighted([['availability', 6], ['booking', 3], ['rates', 2], ['cancellation', 1], ['product', 1]] as const),
        status: failed ? 'failed' : rng.weighted([['success', 18], ['partial', 1]] as const),
        recordCount: rng.int(1, 480),
        durationMs: rng.int(120, 4200),
        message: failed
          ? 'HTTP 401 from supplier endpoint — credentials rejected. Reconnect the channel to refresh the token.'
          : undefined,
      });
    }
  }

  /* -------------------------- app installs --------------------- */

  const installSpecs: [ID, string, AppInstall['status']][] = [
    ['app_0001', 'mailchimp', 'installed'],
    ['app_0002', 'klaviyo', 'installed'],
    ['app_0003', 'quickbooks', 'installed'],
    ['app_0004', 'slack', 'installed'],
    ['app_0005', 'n8n', 'installed'],
    ['app_0006', 'whatsapp', 'installed'],
    ['app_0007', 'stripe_terminal', 'installed'],
    ['app_0008', 'google_analytics', 'needs_auth'],
    ['app_0009', 'weather_signal', 'installed'],
    ['app_0010', 'podium', 'error'],
  ];

  const appInstalls: AppInstall[] = installSpecs.map(([id, appKey, status]) => ({
    id,
    orgId,
    appKey,
    status,
    installedByUserId: rng.pick(['user_0001', 'user_0002']),
    config: {},
    lastRunAt: status === 'installed' ? addMinutes(now, -rng.int(1, 600)) : undefined,
    runCount: status === 'installed' ? rng.int(200, 24000) : rng.int(0, 40),
    errorCount: status === 'error' ? rng.int(4, 30) : rng.int(0, 3),
    lastError: status === 'error' ? 'Review invite rejected: recipient opted out of SMS at the provider level.' : undefined,
    ...stamps(addDays(now, -rng.int(20, 260))),
  }));

  /* ------------------------ developer hub ---------------------- */

  const apiKeys: ApiKey[] = [
    {
      id: 'key_0001', orgId, label: 'Website booking widget', prefix: 'pk_live_9fTx',
      scopes: ['products:read', 'availability:read', 'bookings:write'],
      environment: 'live', lastUsedAt: addMinutes(now, -3), createdByUserId: 'user_0001',
      requests24h: 18_432, ...stamps(addDays(now, -104)),
    },
    {
      id: 'key_0002', orgId, label: 'Data warehouse export', prefix: 'sk_live_2Kq8',
      scopes: ['bookings:read', 'payments:read', 'customers:read', 'reports:read'],
      environment: 'live', lastUsedAt: addMinutes(now, -62), createdByUserId: 'user_0007',
      requests24h: 96, ...stamps(addDays(now, -58)),
    },
    {
      id: 'key_0003', orgId, label: 'OCTO supplier endpoint', prefix: 'sk_live_7Bm4',
      scopes: ['octo:read', 'octo:write'],
      environment: 'live', lastUsedAt: addMinutes(now, -1), createdByUserId: 'user_0002',
      requests24h: 4_218, ...stamps(addDays(now, -180)),
    },
    {
      id: 'key_0004', orgId, label: 'Staging playground', prefix: 'sk_test_1Zc9',
      scopes: ['*'], environment: 'sandbox', lastUsedAt: addDays(now, -12),
      createdByUserId: 'user_0002', requests24h: 0, ...stamps(addDays(now, -40)),
    },
    {
      id: 'key_0005', orgId, label: 'Old kiosk build (revoked)', prefix: 'pk_live_4Hn1',
      scopes: ['bookings:write'], environment: 'live', createdByUserId: 'user_0001',
      revokedAt: addDays(now, -22), requests24h: 0, ...stamps(addDays(now, -220)),
    },
  ];

  const webhooks: WebhookEndpoint[] = [
    {
      id: 'whk_0001', orgId, url: 'https://ops.baysideboardandbike.com/hooks/peek',
      description: 'Internal ops dashboard', events: ['booking.created', 'booking.cancelled', 'booking.rescheduled', 'payment.succeeded'],
      status: 'active', secretPrefix: 'whsec_8Kd2', successCount24h: 412, failureCount24h: 0,
      lastDeliveryAt: addMinutes(now, -4), ...stamps(addDays(now, -90)),
    },
    {
      id: 'whk_0002', orgId, url: 'https://hooks.n8n.cloud/webhook/bayside-guest-flow',
      description: 'n8n guest messaging flow', events: ['booking.created', 'waiver.signed', 'booking.completed'],
      status: 'active', secretPrefix: 'whsec_3Pq7', successCount24h: 289, failureCount24h: 2,
      lastDeliveryAt: addMinutes(now, -11), lastFailureReason: 'Timeout after 10s', ...stamps(addDays(now, -46)),
    },
    {
      id: 'whk_0003', orgId, url: 'https://legacy.baysiderentals.net/peek-listener',
      description: 'Legacy inventory mirror — scheduled for removal', events: ['resource.assigned', 'resource.returned'],
      status: 'failing', secretPrefix: 'whsec_5Rt1', successCount24h: 3, failureCount24h: 148,
      lastDeliveryAt: addMinutes(now, -9), lastFailureReason: 'HTTP 502 Bad Gateway', ...stamps(addDays(now, -300)),
    },
  ];

  /* ------------------------ digital workforce ------------------ */

  const agents: Agent[] = [
    {
      id: 'agt_0001', orgId, name: 'Rosters', role: 'scheduling', avatarEmoji: '🗓️',
      description: 'Builds next week\'s shift plan from confirmed departures, staff availability and qualifications, then chases the gaps.',
      status: 'active', autonomy: 'approve',
      allowedTools: ['shifts.read', 'shifts.write', 'staff.read', 'sessions.read', 'messages.send'],
      guardrails: { maxMonetaryImpact: 0, maxActionsPerRun: 60, deniedEntities: ['payments', 'bookings'], approvalThresholdRecords: 20, activeHours: { start: '06:00', end: '22:00' } },
      triggers: [
        { id: 'atr_1', kind: 'schedule', spec: '0 6 * * 1', enabled: true, description: 'Every Monday at 06:00' },
        { id: 'atr_2', kind: 'event', spec: 'shift.unfilled', enabled: true, description: 'When a shift goes unfilled inside 72 hours' },
      ],
      instructions: 'Never roster anyone outside their declared availability or over their weekly hour cap. Prefer staff who have run the product before. Leave at least one qualified guide unassigned each day as float.',
      stats: { runs: 143, tasksCompleted: 612, tasksAwaitingApproval: 4, minutesSaved: 4_820, revenueInfluenced: 0, errorRate: 0.012, successRate: 0.97 },
      lastRunAt: addMinutes(now, -rng.int(30, 300)),
      ...stamps(addDays(now, -120)),
    },
    {
      id: 'agt_0002', orgId, name: 'Concierge', role: 'guest_messaging', avatarEmoji: '💬',
      description: 'Answers routine guest questions on WhatsApp and SMS, escalating anything about money or safety to a human.',
      status: 'active', autonomy: 'auto',
      allowedTools: ['messages.read', 'messages.send', 'bookings.read', 'products.read', 'availability.read'],
      guardrails: { maxMonetaryImpact: 0, maxActionsPerRun: 40, deniedEntities: ['payments', 'refunds'], approvalThresholdRecords: 1 },
      triggers: [{ id: 'atr_3', kind: 'event', spec: 'message.received', enabled: true, description: 'On every inbound guest message' }],
      instructions: 'Answer in the guest\'s language. Never quote a refund, never promise an exception to policy, never discuss another guest\'s booking. Hand off to a human within one reply if the guest is unhappy.',
      stats: { runs: 3_914, tasksCompleted: 3_602, tasksAwaitingApproval: 0, minutesSaved: 12_070, revenueInfluenced: 184_500, errorRate: 0.004, successRate: 0.99 },
      lastRunAt: addMinutes(now, -rng.int(1, 20)),
      ...stamps(addDays(now, -96)),
    },
    {
      id: 'agt_0003', orgId, name: 'Yield', role: 'revenue', avatarEmoji: '📈',
      description: 'Reviews dynamic pricing recommendations, applies the confident ones and flags the rest for a human.',
      status: 'active', autonomy: 'suggest',
      allowedTools: ['pricing.read', 'pricing.write', 'sessions.read', 'reports.read'],
      guardrails: { maxMonetaryImpact: 50_000, maxActionsPerRun: 30, deniedEntities: ['bookings', 'refunds'], approvalThresholdRecords: 10 },
      triggers: [{ id: 'atr_4', kind: 'schedule', spec: '0 */4 * * *', enabled: true, description: 'Every four hours' }],
      instructions: 'Never move a price more than 10% in a single step. Do not touch anything inside the freeze window. Explain each change in one sentence a non-technical owner can follow.',
      stats: { runs: 486, tasksCompleted: 1_204, tasksAwaitingApproval: 7, minutesSaved: 2_960, revenueInfluenced: 1_842_000, errorRate: 0.008, successRate: 0.98 },
      lastRunAt: addMinutes(now, -rng.int(10, 240)),
      ...stamps(addDays(now, -78)),
    },
    {
      id: 'agt_0004', orgId, name: 'Triage', role: 'inbox_triage', avatarEmoji: '📥',
      description: 'Summarizes long guest threads, tags them and routes each to the right person.',
      status: 'active', autonomy: 'auto',
      allowedTools: ['threads.read', 'threads.write', 'messages.read', 'users.read'],
      guardrails: { maxMonetaryImpact: 0, maxActionsPerRun: 100, deniedEntities: ['payments'], approvalThresholdRecords: 50 },
      triggers: [{ id: 'atr_5', kind: 'schedule', spec: '*/15 * * * *', enabled: true, description: 'Every 15 minutes' }],
      instructions: 'Summarize in under 40 words. Tag by intent: booking change, refund, gear question, complaint, partnership. Route refunds and complaints to a manager.',
      stats: { runs: 2_180, tasksCompleted: 5_940, tasksAwaitingApproval: 0, minutesSaved: 6_310, revenueInfluenced: 0, errorRate: 0.006, successRate: 0.99 },
      lastRunAt: addMinutes(now, -rng.int(1, 15)),
      ...stamps(addDays(now, -64)),
    },
    {
      id: 'agt_0005', orgId, name: 'Standby', role: 'waitlist', avatarEmoji: '🎟️',
      description: 'Watches for cancellations and works the waitlist in waves until the seat is resold.',
      status: 'active', autonomy: 'auto',
      allowedTools: ['waitlist.read', 'waitlist.write', 'sessions.read', 'messages.send'],
      guardrails: { maxMonetaryImpact: 0, maxActionsPerRun: 50, deniedEntities: ['payments'], approvalThresholdRecords: 25 },
      triggers: [{ id: 'atr_6', kind: 'event', spec: 'booking.cancelled', enabled: true, description: 'The moment a seat frees up' }],
      instructions: 'Offer to the batch size configured on the product. Give each wave the full offer window before moving on. Stop entirely inside 3 hours of departure.',
      stats: { runs: 892, tasksCompleted: 1_046, tasksAwaitingApproval: 2, minutesSaved: 1_740, revenueInfluenced: 624_800, errorRate: 0.01, successRate: 0.98 },
      lastRunAt: addMinutes(now, -rng.int(5, 90)),
      ...stamps(addDays(now, -52)),
    },
    {
      id: 'agt_0006', orgId, name: 'Fleet', role: 'inventory', avatarEmoji: '🛠️',
      description: 'Watches condition reports and utilization, and books workshop slots before something fails on a guest.',
      status: 'paused', autonomy: 'suggest',
      allowedTools: ['resources.read', 'maintenance.read', 'maintenance.write', 'reports.read'],
      guardrails: { maxMonetaryImpact: 25_000, maxActionsPerRun: 25, deniedEntities: ['bookings', 'payments'], approvalThresholdRecords: 5 },
      triggers: [{ id: 'atr_7', kind: 'schedule', spec: '0 7 * * *', enabled: false, description: 'Daily at 07:00' }],
      instructions: 'Only schedule downtime on days where the pool has spare capacity. Never take a unit out of service inside 24 hours of an existing assignment.',
      stats: { runs: 61, tasksCompleted: 148, tasksAwaitingApproval: 3, minutesSaved: 640, revenueInfluenced: 0, errorRate: 0.02, successRate: 0.95 },
      lastRunAt: addDays(now, -9),
      ...stamps(addDays(now, -40)),
    },
    {
      id: 'agt_0007', orgId, name: 'Daily Brief', role: 'reporting', avatarEmoji: '📊',
      description: 'Writes the morning summary: yesterday against plan, today\'s risks, and the one thing to fix.',
      status: 'active', autonomy: 'auto',
      allowedTools: ['reports.read', 'bookings.read', 'sessions.read', 'messages.send'],
      guardrails: { maxMonetaryImpact: 0, maxActionsPerRun: 5, deniedEntities: [], approvalThresholdRecords: 100 },
      triggers: [{ id: 'atr_8', kind: 'schedule', spec: '30 6 * * *', enabled: true, description: 'Daily at 06:30' }],
      instructions: 'Lead with the number that changed most. Keep it under 150 words. Always name one concrete action.',
      stats: { runs: 118, tasksCompleted: 118, tasksAwaitingApproval: 0, minutesSaved: 1_180, revenueInfluenced: 0, errorRate: 0, successRate: 1 },
      lastRunAt: addMinutes(now, -rng.int(60, 700)),
      ...stamps(addDays(now, -118)),
    },
  ];

  const agentRuns: AgentRun[] = [];
  const agentTasks: AgentTask[] = [];
  let runIndex = 0;
  let taskIndex = 0;

  for (const agent of agents) {
    const runCount = agent.status === 'paused' ? 3 : 9;
    for (let i = 0; i < runCount; i += 1) {
      const startedAt = addMinutes(now, -(i * rng.int(180, 900) + rng.int(5, 90)));
      const durationMs = rng.int(1_400, 42_000);
      const awaiting = i === 0 && agent.stats.tasksAwaitingApproval > 0;
      const status: AgentRun['status'] = awaiting
        ? 'awaiting_approval'
        : rng.weighted([['succeeded', 17], ['failed', 1]] as const);

      const runId = `arn_${String(++runIndex).padStart(5, '0')}`;
      const steps = buildSteps(agent.role, startedAt, rng);

      agentRuns.push({
        id: runId,
        orgId,
        agentId: agent.id,
        startedAt,
        finishedAt: addMinutes(startedAt, Math.ceil(durationMs / 60_000)),
        triggeredBy: agent.triggers[0]?.kind ?? 'manual',
        triggerDetail: agent.triggers[0]?.description ?? 'Run manually',
        status,
        steps,
        tasks: [],
        summary: runSummary(agent.role, rng),
        error: status === 'failed' ? 'Upstream provider returned 503; run aborted after 2 retries.' : undefined,
        durationMs,
        tokensUsed: rng.int(1_200, 28_000),
      });

      const taskCount = status === 'failed' ? 0 : rng.int(1, 5);
      for (let t = 0; t < taskCount; t += 1) {
        const proposal = buildTask(agent, rng);
        agentTasks.push({
          id: `atk_${String(++taskIndex).padStart(5, '0')}`,
          orgId,
          runId,
          agentId: agent.id,
          createdAt: addMinutes(startedAt, rng.int(1, 8)),
          title: proposal.title,
          description: proposal.description,
          targetEntity: proposal.targetEntity,
          targetId: proposal.targetId,
          proposedChange: proposal.change,
          monetaryImpact: proposal.impact,
          status: awaiting
            ? 'proposed'
            : agent.autonomy === 'auto'
              ? 'executed'
              : rng.weighted([['executed', 6], ['approved', 2], ['rejected', 1], ['expired', 1]] as const),
          decidedByUserId: agent.autonomy === 'auto' ? undefined : rng.pick(['user_0001', 'user_0002']),
          decidedAt: awaiting ? undefined : addMinutes(startedAt, rng.int(10, 400)),
          executedAt: awaiting ? undefined : addMinutes(startedAt, rng.int(11, 420)),
          result: awaiting ? undefined : 'Applied successfully.',
        });
      }
    }
  }

  /* -------------------------- workflows ------------------------ */

  const workflows: Workflow[] = [
    {
      id: 'wfl_0001', orgId, name: 'New booking → Slack + Klaviyo',
      description: 'Announce every booking in #bookings and push the guest into the post-trip flow.',
      status: 'active',
      trigger: { kind: 'event', spec: 'booking.created', filters: [] },
      nodes: [
        { id: 'n1', kind: 'action', app: 'slack', operation: 'post_message', label: 'Post to #bookings', config: { channel: '#bookings' }, position: { x: 0, y: 0 } },
        { id: 'n2', kind: 'action', app: 'klaviyo', operation: 'upsert_profile', label: 'Upsert Klaviyo profile', config: {}, position: { x: 240, y: 0 } },
      ],
      edges: [{ from: 'n1', to: 'n2' }],
      stats: { runs: 4_182, successes: 4_170, failures: 12, lastRunAt: addMinutes(now, -6) },
      createdByUserId: 'user_0002',
      ...stamps(addDays(now, -88)),
    },
    {
      id: 'wfl_0002', orgId, name: 'Weather call → cancel and refund',
      description: 'When the marine forecast drops below threshold, cancel affected departures and notify everyone.',
      status: 'active',
      trigger: { kind: 'schedule', spec: '0 5 * * *', filters: [] },
      nodes: [
        { id: 'n1', kind: 'action', app: 'weather_signal', operation: 'get_forecast', label: 'Fetch marine forecast', config: { locationId: 'loc_0002' }, position: { x: 0, y: 0 } },
        { id: 'n2', kind: 'condition', app: 'peek', operation: 'compare', label: 'Wind over 25kt?', config: { field: 'windKt', op: 'gt', value: 25 }, position: { x: 240, y: 0 } },
        { id: 'n3', kind: 'action', app: 'peek', operation: 'cancel_sessions', label: 'Cancel today\'s paddles', config: { productIds: ['prd_0007'] }, position: { x: 480, y: -60 } },
        { id: 'n4', kind: 'action', app: 'peek', operation: 'send_message', label: 'Notify affected guests', config: { templateId: 'mtp_0006' }, position: { x: 720, y: -60 } },
      ],
      edges: [
        { from: 'n1', to: 'n2' },
        { from: 'n2', to: 'n3', branch: 'true' },
        { from: 'n3', to: 'n4' },
      ],
      stats: { runs: 118, successes: 117, failures: 1, lastRunAt: addMinutes(now, -rng.int(200, 900)) },
      createdByUserId: 'user_0002',
      templateKey: 'weather-call',
      ...stamps(addDays(now, -61)),
    },
    {
      id: 'wfl_0003', orgId, name: 'Waiver outstanding → WhatsApp nudge',
      description: 'Chase unsigned waivers 18 hours before departure on WhatsApp, falling back to SMS.',
      status: 'active',
      trigger: { kind: 'schedule', spec: '0 * * * *', filters: [{ field: 'waiverStatus', operator: 'in', value: 'pending,partial' }] },
      nodes: [
        { id: 'n1', kind: 'action', app: 'peek', operation: 'find_bookings', label: 'Find unsigned waivers', config: { withinHours: 18 }, position: { x: 0, y: 0 } },
        { id: 'n2', kind: 'action', app: 'whatsapp', operation: 'send_template', label: 'WhatsApp nudge', config: { templateId: 'mtp_0004' }, position: { x: 240, y: 0 } },
        { id: 'n3', kind: 'condition', app: 'peek', operation: 'compare', label: 'Delivered?', config: { field: 'delivered', op: 'eq', value: true }, position: { x: 480, y: 0 } },
        { id: 'n4', kind: 'action', app: 'twilio', operation: 'send_sms', label: 'SMS fallback', config: {}, position: { x: 720, y: 60 } },
        { id: 'n5', kind: 'action', app: 'peek', operation: 'tag_customer', label: 'Tag as nudged', config: { tag: 'waiver-nudged' }, position: { x: 720, y: -60 } },
      ],
      edges: [
        { from: 'n1', to: 'n2' },
        { from: 'n2', to: 'n3' },
        { from: 'n3', to: 'n5', branch: 'true' },
        { from: 'n3', to: 'n4', branch: 'false' },
      ],
      stats: { runs: 2_640, successes: 2_601, failures: 39, lastRunAt: addMinutes(now, -rng.int(5, 60)) },
      createdByUserId: 'user_0003',
      ...stamps(addDays(now, -44)),
    },
    {
      id: 'wfl_0004', orgId, name: 'Damage report → QuickBooks expense',
      description: 'Logs any charged damage as an expense line and files the photos.',
      status: 'paused',
      trigger: { kind: 'event', spec: 'damage_report.charged', filters: [] },
      nodes: [
        { id: 'n1', kind: 'action', app: 'quickbooks', operation: 'create_expense', label: 'Create expense', config: {}, position: { x: 0, y: 0 } },
      ],
      edges: [],
      stats: { runs: 46, successes: 44, failures: 2, lastRunAt: addDays(now, -18) },
      createdByUserId: 'user_0007',
      ...stamps(addDays(now, -30)),
    },
    {
      id: 'wfl_0005', orgId, name: 'Five-star review → ask for a Google review',
      description: 'Only route genuinely happy guests to public review platforms.',
      status: 'active',
      trigger: { kind: 'event', spec: 'review.created', filters: [{ field: 'rating', operator: 'gte', value: 5 }] },
      nodes: [
        { id: 'n1', kind: 'delay', app: 'peek', operation: 'wait', label: 'Wait 2 hours', config: { minutes: 120 }, position: { x: 0, y: 0 } },
        { id: 'n2', kind: 'action', app: 'podium', operation: 'send_invite', label: 'Send Google review invite', config: {}, position: { x: 240, y: 0 } },
      ],
      edges: [{ from: 'n1', to: 'n2' }],
      stats: { runs: 612, successes: 598, failures: 14, lastRunAt: addMinutes(now, -rng.int(60, 600)) },
      createdByUserId: 'user_0002',
      ...stamps(addDays(now, -55)),
    },
  ];

  const workflowRuns: WorkflowRun[] = [];
  let workflowRunIndex = 0;
  for (const workflow of workflows) {
    for (let i = 0; i < 8; i += 1) {
      const startedAt = addMinutes(now, -(i * rng.int(40, 400) + rng.int(2, 40)));
      const status = rng.weighted<WorkflowRun['status']>([['succeeded', 16], ['failed', 1], ['filtered', 3]]);
      workflowRuns.push({
        id: `wfr_${String(++workflowRunIndex).padStart(5, '0')}`,
        orgId,
        workflowId: workflow.id,
        startedAt,
        finishedAt: addMinutes(startedAt, 1),
        status,
        triggerPayload: { event: workflow.trigger.spec },
        nodeResults: workflow.nodes.map((node) => ({
          nodeId: node.id,
          status: status === 'failed' ? 'failed' : 'succeeded',
          durationMs: rng.int(60, 2400),
          output: status === 'failed' ? 'Connection reset by peer' : 'ok',
        })),
        error: status === 'failed' ? 'Node "n2" failed after 3 retries.' : undefined,
      });
    }
  }

  /* ---------------------- communications ----------------------- */

  const templateSpecs: [ID, string, MessageTemplate['channel'], MessageTemplate['kind'], string | undefined, string][] = [
    ['mtp_0001', 'Booking confirmation', 'email', 'booking_confirmation', 'Your {{product_name}} is confirmed — {{activity_date}}', 'Hi {{first_name}},\n\nYou are all set for **{{product_name}}** on **{{activity_date}}** at **{{activity_time}}**.\n\n**Where:** {{meeting_point}}\n**Reference:** {{booking_code}}\n\n{{waiver_link_block}}\n\nSee you on the coast,\n{{company_name}}'],
    ['mtp_0002', 'Reminder — 24 hours', 'email', 'reminder', 'Tomorrow: {{product_name}} at {{activity_time}}', 'Hi {{first_name}},\n\nQuick reminder that **{{product_name}}** is tomorrow at **{{activity_time}}**.\n\nWhat to bring: {{what_to_bring}}\n\nNeed to change it? {{reschedule_link}}'],
    ['mtp_0003', 'Reminder — 2 hours (SMS)', 'sms', 'reminder', undefined, '{{company_name}}: see you at {{activity_time}} today for {{product_name}}. We are at {{meeting_point}}. Ref {{booking_code}}.'],
    ['mtp_0004', 'Waiver request', 'email', 'waiver_request', 'One thing left before {{activity_date}}', 'Hi {{first_name}},\n\nEveryone in your party needs to sign the waiver before we can hand over gear. It takes about 90 seconds:\n\n{{waiver_link}}\n\nThanks!'],
    ['mtp_0005', 'Pre-arrival details', 'email', 'pre_arrival', 'Getting to {{meeting_point}}', 'Hi {{first_name}},\n\nHere is everything you need for **{{activity_date}}**.\n\n**Meeting point:** {{meeting_point}}\n**Parking:** {{parking_notes}}\n**What is included:** {{whats_included}}'],
    ['mtp_0006', 'Weather cancellation', 'email', 'cancellation', 'We have had to cancel {{activity_date}}', 'Hi {{first_name}},\n\nThe forecast has turned and we are not comfortable running **{{product_name}}** on **{{activity_date}}**. Safety first.\n\nYou have two options: {{reschedule_link}} or a full refund, no questions asked. Reply and tell us which.'],
    ['mtp_0007', 'Review request', 'email', 'review_request', 'How was {{product_name}}?', 'Hi {{first_name}},\n\nThanks for coming out. If you have 30 seconds, how did we do?\n\n{{review_link}}'],
    ['mtp_0008', 'Tip request', 'sms', 'tip_request', undefined, 'Hope you had a great time with {{guide_name}}! If you would like to leave a tip, here is the link: {{tip_link}}'],
    ['mtp_0009', 'Abandoned booking — touch 1', 'email', 'abandoned_cart', 'Still thinking about {{product_name}}?', 'Hi {{first_name}},\n\nYour spot for **{{product_name}}** on **{{activity_date}}** is still available, but we cannot hold it forever.\n\n{{resume_link}}'],
    ['mtp_0010', 'Abandoned booking — touch 2 (SMS)', 'sms', 'abandoned_cart', undefined, '{{company_name}}: your {{product_name}} booking is one tap from done. {{resume_link}}'],
    ['mtp_0011', 'Abandoned booking — touch 3 with offer', 'email', 'abandoned_cart', 'Here is 15% to finish your booking', 'Hi {{first_name}},\n\nWe would love to see you out there. Use **{{promo_code}}** for 15% off if you book in the next 48 hours.\n\n{{resume_link}}'],
    ['mtp_0012', 'Waitlist spot open', 'sms', 'waitlist_offer', undefined, 'A spot just opened on {{product_name}} at {{activity_time}}. It is yours for the next {{offer_window}} minutes: {{claim_link}}'],
    ['mtp_0013', 'Post-trip upsell', 'email', 'upsell', 'Come back at 20% off', 'Hi {{first_name}},\n\nSince you liked **{{product_name}}**, you would probably enjoy {{recommended_product}}. Members get 20% off.'],
    ['mtp_0014', 'Refund confirmation', 'email', 'refund', 'Your refund is on the way', 'Hi {{first_name}},\n\nWe have refunded **{{refund_amount}}** to the card ending {{card_last4}}. Most banks show it within 5–10 business days.'],
    ['mtp_0015', 'Reschedule confirmed', 'email', 'reschedule', 'Moved to {{activity_date}}', 'Hi {{first_name}},\n\nDone — **{{product_name}}** is now on **{{activity_date}}** at **{{activity_time}}**. Reference {{booking_code}} is unchanged.'],
  ];

  const mergeTags = [
    'first_name', 'last_name', 'booking_code', 'product_name', 'activity_date', 'activity_time',
    'meeting_point', 'company_name', 'guide_name', 'waiver_link', 'reschedule_link', 'review_link',
    'resume_link', 'claim_link', 'tip_link', 'promo_code', 'refund_amount', 'card_last4',
    'whats_included', 'what_to_bring', 'parking_notes', 'offer_window', 'recommended_product',
  ];

  const messageTemplates: MessageTemplate[] = templateSpecs.map(([id, name, channel, kind, subject, body]) => ({
    id,
    orgId,
    name,
    channel,
    kind,
    subject,
    body,
    availableMergeTags: mergeTags,
    productIds: [],
    system: true,
    active: true,
    stats: {
      sent: rng.int(400, 9000),
      delivered: rng.int(390, 8900),
      opened: rng.int(120, 5200),
      clicked: rng.int(20, 1400),
    },
    ...stamps(addDays(now, -110)),
  }));

  const automations: Automation[] = [
    { id: 'aut_0001', orgId, name: 'Confirmation on booking', templateId: 'mtp_0001', channel: 'email', trigger: 'booking_created', offsetMinutes: 0, productIds: [], active: true, stats: { sent30d: 1_842, openRate: 0.71, clickRate: 0.28 }, ...stamps(addDays(now, -110)) },
    { id: 'aut_0002', orgId, name: 'Reminder 24 hours before', templateId: 'mtp_0002', channel: 'email', trigger: 'before_start', offsetMinutes: -1440, productIds: [], active: true, stats: { sent30d: 1_610, openRate: 0.68, clickRate: 0.19 }, ...stamps(addDays(now, -110)) },
    { id: 'aut_0003', orgId, name: 'SMS 2 hours before', templateId: 'mtp_0003', channel: 'sms', trigger: 'before_start', offsetMinutes: -120, productIds: [], active: true, stats: { sent30d: 1_204, openRate: 0.94, clickRate: 0.11 }, ...stamps(addDays(now, -96)) },
    { id: 'aut_0004', orgId, name: 'Waiver chase 36 hours before', templateId: 'mtp_0004', channel: 'email', trigger: 'waiver_outstanding', offsetMinutes: -2160, productIds: [], active: true, stats: { sent30d: 486, openRate: 0.62, clickRate: 0.48 }, ...stamps(addDays(now, -90)) },
    { id: 'aut_0005', orgId, name: 'Pre-arrival details', templateId: 'mtp_0005', channel: 'email', trigger: 'before_start', offsetMinutes: -4320, productIds: ['prd_0007', 'prd_0008', 'prd_0009'], active: true, stats: { sent30d: 402, openRate: 0.74, clickRate: 0.22 }, ...stamps(addDays(now, -70)) },
    { id: 'aut_0006', orgId, name: 'Review request 3 hours after', templateId: 'mtp_0007', channel: 'email', trigger: 'after_end', offsetMinutes: 180, productIds: [], active: true, stats: { sent30d: 1_388, openRate: 0.58, clickRate: 0.24 }, ...stamps(addDays(now, -88)) },
    { id: 'aut_0007', orgId, name: 'Tip request after guided trips', templateId: 'mtp_0008', channel: 'sms', trigger: 'after_end', offsetMinutes: 30, productIds: ['prd_0007', 'prd_0008', 'prd_0009'], active: true, stats: { sent30d: 344, openRate: 0.91, clickRate: 0.37 }, ...stamps(addDays(now, -52)) },
    { id: 'aut_0008', orgId, name: 'Refund confirmation', templateId: 'mtp_0014', channel: 'email', trigger: 'booking_cancelled', offsetMinutes: 0, productIds: [], active: true, stats: { sent30d: 142, openRate: 0.82, clickRate: 0.06 }, ...stamps(addDays(now, -100)) },
    { id: 'aut_0009', orgId, name: 'Balance due reminder', templateId: 'mtp_0002', channel: 'email', trigger: 'balance_due', offsetMinutes: -2880, productIds: [], active: false, stats: { sent30d: 0, openRate: 0, clickRate: 0 }, ...stamps(addDays(now, -30)) },
  ];

  /* ------------------------ inbox threads ---------------------- */

  const threads: Thread[] = [];
  const messages: Message[] = [];
  let threadIndex = 0;
  let messageIndex = 0;

  const inboundSamples = [
    'Hi — can we move our Saturday paddle to Sunday? Weather looks better.',
    'Do you have a tandem kayak available tomorrow morning for two adults and a 6 year old?',
    'We are running about 20 minutes late from Highway 1, will you still be there?',
    'One of our party has a knee injury. Is the e-bike tour still doable?',
    'Can I get a copy of the waiver we signed for our insurance?',
    'The board we hired had a soft spot near the tail — just so you know.',
    'Is parking free at the harbor kiosk or do we need quarters?',
    'We would like to book for a group of 14 for a company offsite in September.',
    'Hi, I never received the confirmation email. Booking is under Alvarez.',
    'Could we add a GoPro to our booking on Friday?',
  ];

  for (let i = 0; i < 26; i += 1) {
    const customer = rng.pick(input.customers);
    const booking = rng.bool(0.65) ? rng.pick(input.bookings.filter((b) => b.customerId === customer.id)) ?? undefined : undefined;
    const channel = rng.weighted<Thread['channel']>([['email', 5], ['sms', 3], ['whatsapp', 2]]);
    const lastMessageAt = addMinutes(now, -rng.int(3, 8000));
    const preview = rng.pick(inboundSamples);
    const threadId = `thr_${String(++threadIndex).padStart(4, '0')}`;
    const unread = rng.bool(0.35) ? rng.int(1, 3) : 0;

    threads.push({
      id: threadId,
      orgId,
      customerId: customer.id,
      bookingId: booking?.id,
      channel,
      subject: channel === 'email' ? rng.pick(['Booking question', 'Change of plan', 'Group enquiry', 'Waiver copy']) : undefined,
      lastMessageAt,
      lastMessagePreview: preview,
      unreadCount: unread,
      status: unread > 0 ? 'open' : rng.weighted([['closed', 5], ['open', 3], ['snoozed', 1]] as const),
      assignedUserId: rng.bool(0.5) ? rng.pick(['user_0002', 'user_0004', 'user_0005']) : undefined,
      agentSummary: rng.bool(0.7)
        ? rng.pick([
            'Guest wants to move a Saturday paddle to Sunday. No fee applies — inside the free window.',
            'Group enquiry for 14 people in September. Needs a custom quote; routed to a manager.',
            'Reports a soft spot on a returned board. Fleet flagged, no charge requested.',
            'Missing confirmation email. Address had a typo; resent and corrected on the profile.',
          ])
        : undefined,
      tags: rng.sample(['booking_change', 'refund', 'gear_question', 'complaint', 'partnership'], rng.int(1, 2)),
      ...stamps(addMinutes(lastMessageAt, -rng.int(60, 3000))),
    });

    const turns = rng.int(2, 5);
    for (let t = 0; t < turns; t += 1) {
      const inbound = t % 2 === 0;
      const at = addMinutes(lastMessageAt, -(turns - t) * rng.int(8, 200));
      messages.push({
        id: `msg_${String(++messageIndex).padStart(5, '0')}`,
        orgId,
        threadId,
        channel,
        direction: inbound ? 'inbound' : 'outbound',
        bookingId: booking?.id,
        customerId: customer.id,
        toAddress: inbound ? 'hello@baysideboardandbike.com' : customer.email,
        fromAddress: inbound ? customer.email : 'hello@baysideboardandbike.com',
        subject: channel === 'email' ? 'Re: your booking' : undefined,
        body: inbound
          ? t === 0
            ? preview
            : rng.pick(['That works, thank you!', 'Perfect — see you then.', 'Great, appreciate the quick reply.'])
          : rng.pick([
              'Absolutely — I have moved you to Sunday at the same time. No charge, your reference stays the same.',
              'Yes, we have availability. I have held two spots for the next 30 minutes so you can complete it here.',
              'No problem at all, we will be there. Just come straight to the blue kiosk when you arrive.',
              'Thanks for flagging that — we have pulled the board for repair and there is no charge to you.',
            ]),
        status: inbound ? 'received' : rng.weighted([['delivered', 5], ['opened', 4], ['sent', 1]] as const),
        queuedAt: at,
        sentAt: inbound ? undefined : at,
        deliveredAt: inbound ? undefined : addMinutes(at, 1),
        openedAt: inbound ? undefined : rng.bool(0.6) ? addMinutes(at, rng.int(2, 200)) : undefined,
        sentBy: inbound ? 'system' : rng.weighted([['user', 5], ['agent', 4], ['automation', 1]] as const),
        sentByUserId: inbound ? undefined : rng.pick(['user_0004', 'user_0005']),
      });
    }
  }

  /* ------------------------ notifications ---------------------- */

  const notifications: Notification[] = [];
  const upcomingSoldOut = input.bookings.filter((b) => b.status === 'confirmed' && b.startAt > now).slice(0, 4);

  const notificationSpecs: [Notification['kind'], Notification['severity'], string, string, string][] = [
    ['agent_approval', 'warning', 'Rosters needs your approval', '4 shift assignments for next week are waiting on a decision.', '/workforce/approvals'],
    ['price_recommendation', 'info', '7 price recommendations pending', 'Yield found $1,240 of projected uplift across Sunset Kayak Tour.', '/pricing/recommendations'],
    ['channel_error', 'critical', 'Expedia sync is failing', 'Credentials rejected on the last 12 attempts. Reconnect to restore availability.', '/channels'],
    ['shift_unfilled', 'warning', '6 shifts still open', 'Next 14 days have unfilled guide shifts at both locations.', '/staff/schedule'],
    ['waiver_outstanding', 'warning', 'Waivers outstanding for tomorrow', '11 guests arriving tomorrow have not signed yet.', '/waivers'],
    ['low_inventory', 'warning', 'E-Bikes nearly sold out Saturday', 'Only 2 of 20 units free on Saturday afternoon.', '/resources'],
    ['dispute', 'critical', 'New chargeback opened', 'A $214.50 charge is disputed. Evidence is due in 6 days.', '/payments/disputes'],
    ['payment_failed', 'warning', 'Balance payment failed', 'Card declined on booking BK-4TR2QP. Balance of $84.00 outstanding.', '/bookings'],
    ['review_received', 'info', 'New 5-star review', 'Ava N. left five stars for Coastal E-Bike Tour.', '/customers/reviews'],
    ['waitlist_offer', 'success', 'Waitlist converted', 'A cancelled seat on Sunset Kayak Tour was resold in 11 minutes.', '/waitlists'],
    ['new_booking', 'success', 'Large group booking', 'A party of 12 booked Coastal E-Bike Tour for next Saturday.', '/bookings'],
    ['system', 'info', 'Peek Pro 9 is live', 'Abandoned Bookings 2.0, Affiliate Hub and the Digital Workforce are now available.', '/apps'],
  ];

  notificationSpecs.forEach(([kind, severity, title, body, href], index) => {
    notifications.push({
      id: `ntf_${String(index + 1).padStart(4, '0')}`,
      orgId,
      at: addMinutes(now, -(index * rng.int(20, 260) + rng.int(2, 40))),
      kind,
      severity,
      title,
      body,
      href,
      read: index > 5,
      entityType: upcomingSoldOut[index]?.id ? 'booking' : undefined,
      entityId: upcomingSoldOut[index]?.id,
    });
  });

  /* --------------------------- audit --------------------------- */

  const auditEvents: AuditEvent[] = [];
  const auditSpecs: [string, string, string, AuditEvent['actorType'], string][] = [
    ['booking.refunded', 'booking', 'Refunded $89.00 to the original card', 'user', 'Marcus Okafor'],
    ['pricing.rule_updated', 'pricing_schedule', 'Changed weekend premium from 8% to 10%', 'user', 'Dana Whitfield'],
    ['agent.task_approved', 'agent_task', 'Approved 4 shift assignments proposed by Rosters', 'user', 'Marcus Okafor'],
    ['channel.reconnected', 'channel', 'Refreshed GetYourGuide credentials', 'user', 'Priya Ramachandran'],
    ['product.published', 'product', 'Published Weekly Surfboard Hire', 'user', 'Dana Whitfield'],
    ['booking.created', 'booking', 'Booking created from Viator', 'channel', 'Viator'],
    ['pricing.auto_applied', 'price_recommendation', 'Raised Sunset Kayak Tour by $6 on demand signals', 'agent', 'Yield'],
    ['waiver.signed', 'waiver_signature', 'Waiver signed at the kiosk', 'guest', 'Liam Bennett'],
    ['user.invited', 'user', 'Invited nina@sorensenbooks.com as Accountant', 'user', 'Dana Whitfield'],
    ['resource.retired', 'resource', 'Retired Cruiser 27 after frame crack', 'user', 'Marcus Okafor'],
    ['api_key.revoked', 'api_key', 'Revoked the old kiosk build key', 'user', 'Dana Whitfield'],
    ['workflow.paused', 'workflow', 'Paused "Damage report → QuickBooks expense"', 'user', 'Nina Sorensen'],
    ['deposit.released', 'payment', 'Released a $150.00 security hold', 'system', 'System'],
    ['agent.run_failed', 'agent_run', 'Fleet run aborted — provider returned 503', 'system', 'System'],
  ];

  auditSpecs.forEach(([action, entityType, summary, actorType, actorName], index) => {
    auditEvents.push({
      id: `aud_${String(index + 1).padStart(4, '0')}`,
      orgId,
      at: addMinutes(now, -(index * rng.int(35, 400) + rng.int(5, 60))),
      actorId: actorType === 'user' ? rng.pick(['user_0001', 'user_0002', 'user_0003']) : 'system',
      actorName,
      actorType,
      action,
      entityType,
      entityId: rng.pick(input.bookings).id,
      summary,
    });
  });

  return {
    channels,
    channelListings,
    syncEvents,
    appInstalls,
    apiKeys,
    webhooks,
    agents,
    agentRuns,
    agentTasks,
    workflows,
    workflowRuns,
    messageTemplates,
    automations,
    threads,
    messages,
    notifications,
    auditEvents,
  };
}

/* ------------------------------------------------------------------ *
 * Agent run detail
 * ------------------------------------------------------------------ */

function buildSteps(
  role: Agent['role'],
  startedAt: string,
  rng: { pick: <T>(items: readonly T[]) => T; int: (min: number, max: number) => number },
): AgentRun['steps'] {
  const scripts: Record<string, [AgentRun['steps'][number]['kind'], string, string?][]> = {
    scheduling: [
      ['thought', 'Reading confirmed departures for the next 7 days'],
      ['tool_call', 'sessions.list', 'range=next_7_days status=scheduled'],
      ['tool_result', 'Found 41 departures needing 47 guide slots'],
      ['tool_call', 'staff.read', 'includeAvailability=true includeTimeOff=true'],
      ['tool_result', '9 active staff, 1 on approved leave'],
      ['decision', 'Matched 43 of 47 slots inside declared availability'],
      ['tool_call', 'shifts.write', '43 assignments drafted'],
      ['decision', '4 slots left open — no qualified staff free, escalating for approval'],
    ],
    guest_messaging: [
      ['thought', 'New inbound WhatsApp message from a guest'],
      ['tool_call', 'bookings.read', 'lookup by phone'],
      ['tool_result', 'Matched booking BK-7QW2ZM, Sunset Kayak Tour tomorrow'],
      ['decision', 'Question is about parking — safe to answer without escalation'],
      ['tool_call', 'messages.send', 'channel=whatsapp'],
      ['tool_result', 'Delivered'],
    ],
    revenue: [
      ['thought', 'Pulling upcoming sessions with dynamic pricing enabled'],
      ['tool_call', 'pricing.read', 'horizon=21d'],
      ['tool_result', '86 sessions in scope, 34 with a recommendation'],
      ['decision', 'Filtered to 12 recommendations above 0.75 confidence'],
      ['decision', 'Held 7 back — projected impact exceeds the $500 auto-apply guard rail'],
    ],
    inbox_triage: [
      ['thought', 'Scanning threads updated in the last 15 minutes'],
      ['tool_call', 'threads.read', 'updatedSince=15m'],
      ['tool_result', '6 threads updated'],
      ['decision', 'Tagged 4 as booking_change, 1 refund, 1 partnership'],
      ['tool_call', 'threads.write', 'summaries + routing applied'],
    ],
    waitlist: [
      ['thought', 'Cancellation detected on a sold-out departure'],
      ['tool_call', 'waitlist.read', 'sessionId + status=waiting'],
      ['tool_result', '5 entries waiting, batch size 3'],
      ['tool_call', 'messages.send', 'SMS offer to positions 1–3'],
      ['tool_result', 'Sent; offer window 45 minutes'],
    ],
    inventory: [
      ['thought', 'Reviewing condition reports and service due dates'],
      ['tool_call', 'resources.read', 'condition=fair,needs_repair'],
      ['tool_result', '14 units flagged'],
      ['decision', 'Proposed 6 workshop slots on low-demand days'],
    ],
    reporting: [
      ['thought', 'Comparing yesterday against the same weekday last week'],
      ['tool_call', 'reports.read', 'metric=revenue basis=booked'],
      ['tool_result', 'Revenue +12.4%, utilization 71%, 3 unfilled shifts'],
      ['tool_call', 'messages.send', 'Daily brief emailed to owners'],
    ],
  };

  const script = scripts[role] ?? scripts.reporting;
  return script.map(([kind, label, detail], index) => ({
    index,
    at: addMinutes(startedAt, index),
    kind,
    label,
    detail,
    toolName: kind === 'tool_call' ? label : undefined,
    durationMs: rng.int(80, 3200),
  }));
}

function runSummary(role: Agent['role'], rng: { pick: <T>(items: readonly T[]) => T }): string {
  const summaries: Record<string, string[]> = {
    scheduling: [
      'Drafted 43 of 47 guide assignments for next week. 4 slots need a human — no qualified staff are free.',
      'Filled every shift for the next 7 days. Two guides are within 2 hours of their weekly cap.',
    ],
    guest_messaging: [
      'Answered 6 guest questions on WhatsApp. One complaint escalated to Marcus within a minute.',
      'Handled 11 inbound messages; 9 fully resolved, 2 handed to the front desk.',
    ],
    revenue: [
      'Applied 5 price changes and held 7 for approval. Projected uplift $1,240 over the next 21 days.',
      'No changes made — every candidate session was inside the 6-hour freeze window.',
    ],
    inbox_triage: [
      'Summarized and routed 6 threads. Refund and complaint threads went to a manager.',
      'Tagged 14 threads; inbox backlog down from 22 to 8.',
    ],
    waitlist: [
      'Offered 3 waitlist spots after a cancellation. One converted in 11 minutes, $178 recovered.',
      'Worked two waves on a sold-out sunset paddle. Both seats resold.',
    ],
    inventory: [
      'Proposed 6 workshop slots on low-demand days. None conflict with existing assignments.',
      'Flagged 3 units for immediate inspection based on repeat condition reports.',
    ],
    reporting: [
      'Revenue up 12.4% on the same weekday last week. Utilization at 71%. Fix: 3 unfilled shifts on Saturday.',
      'Bookings on the books for next month are 8% ahead of last year. Watch the Harbor kiosk — down 14%.',
    ],
  };
  return rng.pick(summaries[role] ?? summaries.reporting);
}

function buildTask(
  agent: Agent,
  rng: { pick: <T>(items: readonly T[]) => T; int: (min: number, max: number) => number },
): { title: string; description: string; targetEntity: string; targetId?: ID; change?: Record<string, unknown>; impact: number } {
  switch (agent.role) {
    case 'scheduling':
      return {
        title: `Assign ${rng.pick(['Theo Lindqvist', 'Imani Mbeki', 'Beau Kirby', 'Hana Tanaka'])} to a ${rng.pick(['sunset paddle', 'morning e-bike tour', 'surf lesson'])}`,
        description: 'Qualified, inside declared availability, and under their weekly hour cap.',
        targetEntity: 'shift',
        change: { staffId: 'stf_0002', status: 'assigned' },
        impact: 0,
      };
    case 'revenue':
      return {
        title: `Raise Sunset Kayak Tour by $${rng.int(4, 12)} on ${rng.pick(['Saturday', 'Friday', 'Sunday'])}`,
        description: 'Booking pace is 1.34× comparable departures and the forecast is clear.',
        targetEntity: 'price_recommendation',
        change: { from: 8900, to: 9500 },
        impact: rng.int(8000, 46000),
      };
    case 'waitlist':
      return {
        title: 'Offer a freed seat to the next three on the waitlist',
        description: 'A cancellation opened one seat on a sold-out departure. Offer window is 45 minutes.',
        targetEntity: 'waitlist_entry',
        impact: rng.int(6500, 18000),
      };
    case 'inventory':
      return {
        title: `Book a workshop slot for ${rng.pick(['E-Bike 14', 'Surfboard 22', 'Single Kayak 09'])}`,
        description: 'Two consecutive returns reported the same issue and demand is low that day.',
        targetEntity: 'maintenance_window',
        impact: rng.int(2000, 18000),
      };
    case 'guest_messaging':
      return {
        title: 'Reply to a guest question about parking',
        description: 'Answered from the location meeting instructions; no policy or money involved.',
        targetEntity: 'message',
        impact: 0,
      };
    case 'inbox_triage':
      return {
        title: 'Route a refund request to a manager',
        description: 'Thread tagged `refund` and assigned to Marcus Okafor with a 32-word summary.',
        targetEntity: 'thread',
        impact: 0,
      };
    default:
      return {
        title: 'Send the daily operations brief',
        description: 'Yesterday against plan, today\'s risks, and one concrete action.',
        targetEntity: 'message',
        impact: 0,
      };
  }
}
