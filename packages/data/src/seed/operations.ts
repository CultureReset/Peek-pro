import type {
  ID,
  MaintenanceWindow,
  Resource,
  ResourceKind,
  ResourceType,
  StaffMember,
  Weekday,
  WaiverTemplate,
} from '@peek/core';
import { addDays, dateKey } from '@peek/core';
import { avatarFor, stamps, type SeedContext } from './context';

/**
 * Stage 3 — the physical and human capacity behind the catalog: the fleet, the
 * maintenance schedule, the guides, and the waivers everyone signs.
 */
export function seedOperations(ctx: SeedContext) {
  const { orgId, now, rng } = ctx;
  const created = addDays(now, -116);

  const typeSpecs: {
    id: ID;
    name: string;
    kind: ResourceKind;
    units: number;
    locationId: ID;
    turnaround: number;
    prefix: string;
    tagPool: string[];
    unitPrice: number;
  }[] = [
    { id: 'rt_0001', name: 'Beach Cruisers', kind: 'bike', units: 40, locationId: 'loc_0001', turnaround: 15, prefix: 'CR', tagPool: ['small_frame', 'medium_frame', 'large_frame', 'step_through', 'basket'], unitPrice: 38000 },
    { id: 'rt_0002', name: 'E-Bikes', kind: 'bike', units: 20, locationId: 'loc_0001', turnaround: 45, prefix: 'EB', tagPool: ['medium_frame', 'large_frame', 'step_through', 'long_range'], unitPrice: 189000 },
    { id: 'rt_0003', name: 'Surfboards', kind: 'equipment', units: 38, locationId: 'loc_0001', turnaround: 20, prefix: 'SB', tagPool: ['soft_top', 'shortboard', 'longboard', 'fish', 'beginner'], unitPrice: 54000 },
    { id: 'rt_0004', name: 'Paddleboards', kind: 'watercraft', units: 26, locationId: 'loc_0002', turnaround: 20, prefix: 'SP', tagPool: ['all_round', 'touring', 'wide_stable', 'youth'], unitPrice: 79000 },
    { id: 'rt_0005', name: 'Single Kayaks', kind: 'watercraft', units: 24, locationId: 'loc_0002', turnaround: 25, prefix: 'KS', tagPool: ['sit_on_top', 'youth', 'high_capacity'], unitPrice: 92000 },
    { id: 'rt_0006', name: 'Tandem Kayaks', kind: 'watercraft', units: 14, locationId: 'loc_0002', turnaround: 30, prefix: 'KT', tagPool: ['sit_on_top', 'family'], unitPrice: 134000 },
    { id: 'rt_0007', name: 'Helmets', kind: 'equipment', units: 45, locationId: 'loc_0001', turnaround: 10, prefix: 'HL', tagPool: ['small', 'medium', 'large'], unitPrice: 4500 },
    { id: 'rt_0008', name: 'PFDs', kind: 'equipment', units: 50, locationId: 'loc_0002', turnaround: 10, prefix: 'PF', tagPool: ['child', 'adult', 'xl'], unitPrice: 6500 },
    { id: 'rt_0009', name: 'Wetsuits', kind: 'equipment', units: 44, locationId: 'loc_0001', turnaround: 60, prefix: 'WS', tagPool: ['xs', 's', 'm', 'l', 'xl', 'youth'], unitPrice: 21000 },
    { id: 'rt_0010', name: 'Beach Gear Sets', kind: 'equipment', units: 32, locationId: 'loc_0001', turnaround: 30, prefix: 'BG', tagPool: ['standard', 'family'], unitPrice: 16000 },
  ];

  const resourceTypes: ResourceType[] = typeSpecs.map((spec) => ({
    id: spec.id,
    orgId,
    name: spec.name,
    kind: spec.kind,
    description: `Pool of ${spec.units} ${spec.name.toLowerCase()} at ${spec.locationId === 'loc_0001' ? 'Beach Street' : 'the Harbor'}.`,
    locationIds: [spec.locationId],
    totalUnits: spec.units,
    turnaroundMinutes: spec.turnaround,
    trackIndividualUnits: true,
    tags: spec.tagPool,
    active: true,
    ...stamps(created),
  }));

  const resources: Resource[] = [];
  const maintenance: MaintenanceWindow[] = [];
  let resourceIndex = 1;
  let maintenanceIndex = 1;

  for (const spec of typeSpecs) {
    for (let unit = 1; unit <= spec.units; unit += 1) {
      // A realistic fleet is mostly available with a small tail of downtime.
      const status = rng.weighted<Resource['status']>([
        ['available', 86],
        ['maintenance', 6],
        ['damaged', 3],
        ['retired', 3],
        ['lost', 2],
      ]);
      const condition = rng.weighted<Resource['condition']>([
        ['excellent', 30],
        ['good', 45],
        ['fair', 20],
        ['needs_repair', 5],
      ]);

      const id = `res_${String(resourceIndex++).padStart(4, '0')}`;
      const purchasedDaysAgo = rng.int(60, 1400);

      resources.push({
        id,
        orgId,
        resourceTypeId: spec.id,
        locationId: spec.locationId,
        name: `${spec.name.replace(/s$/, '')} ${String(unit).padStart(2, '0')}`,
        code: `${spec.prefix}-${String(unit).padStart(3, '0')}`,
        status,
        condition,
        tags: rng.sample(spec.tagPool, rng.int(1, 2)),
        attributes: {
          purchaseYear: Number(dateKey(addDays(now, -purchasedDaysAgo)).slice(0, 4)),
        },
        purchaseDate: dateKey(addDays(now, -purchasedDaysAgo)),
        purchasePrice: Math.round(spec.unitPrice * rng.float(0.9, 1.1)),
        totalBookings: rng.int(0, 480),
        lastServicedAt: addDays(now, -rng.int(3, 90)),
        nextServiceDueAt: addDays(now, rng.int(-10, 120)),
        notes: condition === 'needs_repair' ? 'Flagged by staff on last return — needs a workshop slot.' : undefined,
        ...stamps(addDays(now, -purchasedDaysAgo)),
      });

      if (status === 'maintenance') {
        maintenance.push({
          id: `mnt_${String(maintenanceIndex++).padStart(4, '0')}`,
          orgId,
          resourceId: id,
          startAt: addDays(now, -rng.int(0, 3)),
          endAt: addDays(now, rng.int(1, 6)),
          reason: rng.pick([
            'Annual service and safety check',
            'Replace worn brake pads',
            'Patch hull scratch and reseal',
            'Battery diagnostic — holding under 60%',
            'Deep clean and rewax',
          ]),
          kind: rng.pick(['routine', 'repair', 'inspection', 'cleaning'] as const),
          cost: rng.int(1500, 22000),
          createdByUserId: 'user_0002',
          ...stamps(addDays(now, -rng.int(1, 5))),
        });
      }
    }
  }

  // Recently completed service history gives the maintenance tab a past as well
  // as a present.
  for (let i = 0; i < 18; i += 1) {
    const resource = rng.pick(resources);
    const start = addDays(now, -rng.int(10, 120));
    maintenance.push({
      id: `mnt_${String(maintenanceIndex++).padStart(4, '0')}`,
      orgId,
      resourceId: resource.id,
      startAt: start,
      endAt: addDays(start, rng.int(1, 4)),
      reason: rng.pick([
        'Seasonal tune-up',
        'Fin box repair',
        'Chain and cassette replacement',
        'Zip replacement',
        'Firmware update and brake bleed',
      ]),
      kind: rng.pick(['routine', 'repair', 'inspection', 'cleaning'] as const),
      cost: rng.int(1200, 18000),
      completedAt: addDays(start, rng.int(1, 4)),
      createdByUserId: rng.pick(['user_0002', 'user_0003']),
      ...stamps(start),
    });
  }

  /* ---------------------------- staff -------------------------- */

  const staffSpecs: [string, string, string, string, ID[], ID[], string[]][] = [
    ['stf_0001', 'Theo', 'Lindqvist', 'Lead Guide', ['loc_0001', 'loc_0002'], ['prd_0007', 'prd_0008', 'prd_0009'], ['senior', 'spanish', 'first_aid']],
    ['stf_0002', 'Imani', 'Mbeki', 'Kayak Guide', ['loc_0002'], ['prd_0007'], ['kayak_certified', 'first_aid']],
    ['stf_0003', 'Beau', 'Kirby', 'Surf Instructor', ['loc_0001'], ['prd_0009'], ['isa_level_1', 'lifeguard', 'first_aid']],
    ['stf_0004', 'Hana', 'Tanaka', 'Bike Guide', ['loc_0001'], ['prd_0008'], ['mechanic', 'japanese']],
    ['stf_0005', 'Andre', 'Duarte', 'Kayak Guide', ['loc_0002'], ['prd_0007'], ['kayak_certified', 'portuguese']],
    ['stf_0006', 'Freya', 'Halvorsen', 'Surf Instructor', ['loc_0001'], ['prd_0009'], ['isa_level_2', 'lifeguard']],
    ['stf_0007', 'Omar', 'Haddad', 'Front Desk / Guide', ['loc_0001'], ['prd_0008', 'prd_0009'], ['arabic', 'mechanic']],
    ['stf_0008', 'Sadie', 'Mercer', 'Seasonal Guide', ['loc_0002'], ['prd_0007'], ['first_aid']],
    ['stf_0009', 'Luca', 'Fontaine', 'Workshop Tech', ['loc_0001'], [], ['mechanic', 'senior']],
    ['stf_0010', 'Nora', 'Ashford', 'Front Desk', ['loc_0001', 'loc_0002'], [], ['french']],
  ];

  const staff: StaffMember[] = staffSpecs.map(([id, firstName, lastName, title, locationIds, productIds, tags], index) => {
    const weekdays: Weekday[] = index % 2 === 0 ? [3, 4, 5, 6, 0] : [1, 2, 3, 4, 5];
    return {
      id,
      orgId,
      userId: id === 'stf_0001' ? 'user_0006' : undefined,
      firstName,
      lastName,
      email: `${firstName.toLowerCase()}@baysideboardandbike.com`,
      phone: `+1 (831) 555-0${300 + index}`,
      avatarUrl: avatarFor(firstName, lastName),
      title,
      locationIds,
      qualifiedProductIds: productIds,
      tags,
      certifications: tags.includes('first_aid')
        ? [
            {
              id: `cert_${id}`,
              name: 'Wilderness First Aid',
              issuer: 'NOLS',
              issuedAt: dateKey(addDays(now, -rng.int(200, 700))),
              expiresAt: dateKey(addDays(now, rng.int(-20, 500))),
            },
          ]
        : [],
      employmentType: index < 4 ? 'full_time' : index < 8 ? 'seasonal' : 'part_time',
      payRate: rng.int(2200, 3800),
      payBasis: 'hourly',
      weeklyAvailability: weekdays.map((weekday) => ({
        weekday,
        startTime: index % 3 === 0 ? '07:00' : '09:00',
        endTime: index % 3 === 0 ? '16:00' : '20:00',
      })),
      timeOff:
        index === 5
          ? [
              {
                id: 'tor_0001',
                startDate: dateKey(addDays(now, 6)),
                endDate: dateKey(addDays(now, 13)),
                reason: 'Family holiday',
                status: 'approved',
                requestedAt: addDays(now, -12),
                decidedByUserId: 'user_0002',
              },
            ]
          : index === 7
            ? [
                {
                  id: 'tor_0002',
                  startDate: dateKey(addDays(now, 3)),
                  endDate: dateKey(addDays(now, 4)),
                  reason: 'Medical appointment',
                  status: 'pending',
                  requestedAt: addDays(now, -2),
                },
              ]
            : [],
      maxHoursPerWeek: index < 4 ? 40 : 24,
      status: index === 8 ? 'on_leave' : 'active',
      tipsYtd: rng.int(12000, 340000),
      rating: Number(rng.float(4.2, 5).toFixed(1)),
      ...stamps(addDays(now, -rng.int(60, 400))),
    };
  });

  /* --------------------------- waivers ------------------------- */

  const waiverTemplates: WaiverTemplate[] = [
    {
      id: 'wvt_0001',
      orgId,
      name: 'General activity release',
      version: 3,
      body: [
        '# Assumption of Risk and Release of Liability',
        '',
        'I, **{{participant_name}}**, acknowledge that participating in **{{product_name}}** on **{{activity_date}}** involves inherent risks including but not limited to changing weather, ocean and trail conditions, equipment failure, and the acts of other participants.',
        '',
        'I confirm that I am physically able to participate, that I have disclosed any relevant medical conditions, and that I will follow all instructions given by {{company_name}} staff.',
        '',
        'I release {{company_name}}, its owners, employees and agents from all claims arising from my participation, except those caused by gross negligence.',
        '',
        'I agree that any equipment issued to me is returned in the condition received, fair wear excepted, and that I am responsible for loss or damage up to the value of the deposit held.',
      ].join('\n'),
      fields: [
        { id: 'wf_1', label: 'Emergency contact name', kind: 'text', required: true },
        { id: 'wf_2', label: 'Emergency contact phone', kind: 'text', required: true },
        { id: 'wf_3', label: 'Any medical conditions we should know about?', kind: 'text', required: false, helpText: 'Leave blank if none.' },
        { id: 'wf_4', label: 'I have read and accept the terms above', kind: 'checkbox', required: true },
        { id: 'wf_5', label: 'Signature', kind: 'signature', required: true },
      ],
      requiresGuardianForMinors: true,
      minorAgeThreshold: 18,
      signatureScope: 'per_participant',
      validityDays: 365,
      productIds: ['prd_0001', 'prd_0002', 'prd_0007', 'prd_0008', 'prd_0011'],
      status: 'active',
      publishedAt: addDays(now, -110),
      ...stamps(addDays(now, -110)),
    },
    {
      id: 'wvt_0002',
      orgId,
      name: 'Water activity release',
      version: 2,
      body: [
        '# Water Activity Waiver and Swim Declaration',
        '',
        'I, **{{participant_name}}**, confirm I am able to swim at least 50 metres unaided and am comfortable in open water.',
        '',
        'I understand that **{{product_name}}** takes place in the Monterey Bay National Marine Sanctuary, where water temperatures, currents and marine wildlife present risks that cannot be eliminated.',
        '',
        'I agree to wear the personal flotation device provided at all times while on the water, and to return to shore immediately if instructed.',
        '',
        'I release {{company_name}} from all claims arising from my participation, except those caused by gross negligence.',
      ].join('\n'),
      fields: [
        { id: 'wwf_1', label: 'Can you swim 50m unaided?', kind: 'select', required: true, options: ['Yes', 'No'] },
        { id: 'wwf_2', label: 'Emergency contact name', kind: 'text', required: true },
        { id: 'wwf_3', label: 'Emergency contact phone', kind: 'text', required: true },
        { id: 'wwf_4', label: 'Initial here to confirm you will wear a PFD', kind: 'initials', required: true },
        { id: 'wwf_5', label: 'Signature', kind: 'signature', required: true },
      ],
      requiresGuardianForMinors: true,
      minorAgeThreshold: 18,
      signatureScope: 'per_participant',
      validityDays: 365,
      productIds: ['prd_0003', 'prd_0004', 'prd_0005', 'prd_0006', 'prd_0009', 'prd_0010'],
      status: 'active',
      publishedAt: addDays(now, -108),
      ...stamps(addDays(now, -108)),
    },
    {
      id: 'wvt_0003',
      orgId,
      name: 'Water activity release (draft v3)',
      version: 3,
      body: '# Draft\n\nUpdated wording pending legal review — adds a clause covering e-foil hire.',
      fields: [{ id: 'd_1', label: 'Signature', kind: 'signature', required: true }],
      requiresGuardianForMinors: true,
      minorAgeThreshold: 18,
      signatureScope: 'per_participant',
      productIds: [],
      status: 'draft',
      ...stamps(addDays(now, -9)),
    },
  ];

  return { resourceTypes, resources, maintenance, staff, waiverTemplates };
}
