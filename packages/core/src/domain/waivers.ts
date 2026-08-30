import type { ID, ISODate, ISODateTime, TenantScoped, Timestamped } from '../primitives';

/**
 * A versioned liability document. Signatures reference the exact version they
 * were shown, which is what makes the record legally useful.
 */
export interface WaiverTemplate extends TenantScoped, Timestamped {
  id: ID;
  name: string;
  version: number;
  /** Markdown, rendered with `{{merge_tags}}` substituted at sign time. */
  body: string;
  /** Extra structured questions asked alongside the signature. */
  fields: WaiverField[];
  /** Minors need a guardian signature block. */
  requiresGuardianForMinors: boolean;
  minorAgeThreshold: number;
  /** Whether every participant signs, or one signer covers the party. */
  signatureScope: 'per_participant' | 'per_booking';
  /** Days a signature stays valid before a re-sign is required. */
  validityDays?: number;
  productIds: ID[];
  status: 'draft' | 'active' | 'retired';
  publishedAt?: ISODateTime;
}

export interface WaiverField {
  id: ID;
  label: string;
  kind: 'text' | 'number' | 'date' | 'checkbox' | 'select' | 'initials' | 'signature';
  required: boolean;
  options?: string[];
  helpText?: string;
}

/** One executed signature. Immutable once created. */
export interface WaiverSignature extends TenantScoped, Timestamped {
  id: ID;
  templateId: ID;
  templateVersion: number;
  bookingId?: ID;
  participantId?: ID;
  customerId?: ID;
  signerName: string;
  signerEmail?: string;
  signerDateOfBirth?: ISODate;
  guardianName?: string;
  /** Base64 or stored asset URL of the drawn signature. */
  signatureImageUrl: string;
  answers: Record<string, string | number | boolean>;
  signedAt: ISODateTime;
  ipAddress: string;
  userAgent: string;
  /** How the guest reached the form. */
  channel: 'pre_arrival_email' | 'portal' | 'kiosk' | 'staff_device' | 'qr';
  expiresAt?: ISODateTime;
  voidedAt?: ISODateTime;
}
