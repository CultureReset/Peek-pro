import { NextResponse } from 'next/server';

/**
 * Shared API plumbing.
 *
 * Errors follow RFC 7807 (`application/problem+json`), which is what the
 * Developer Hub documents, so an integrator gets the same shape from every
 * endpoint rather than a per-route improvisation.
 */
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
  errors?: Record<string, string>;
}

export function problem(
  status: number,
  title: string,
  detail?: string,
  errors?: Record<string, string>,
): NextResponse {
  const body: Problem = {
    type: `https://docs.example.com/errors/${title.toLowerCase().replace(/\s+/g, '-')}`,
    title,
    status,
    detail,
    errors,
  };
  return NextResponse.json(body, {
    status,
    headers: { 'content-type': 'application/problem+json' },
  });
}

export function notFound(what: string): NextResponse {
  return problem(404, 'Not found', `No ${what} matches that identifier.`);
}

export function badRequest(detail: string, errors?: Record<string, string>): NextResponse {
  return problem(400, 'Bad request', detail, errors);
}

/** Cursor-style pagination shared by every list endpoint. */
export interface PageParams {
  limit: number;
  offset: number;
}

export function pageParams(url: URL, defaultLimit = 50, maxLimit = 200): PageParams {
  const limit = Math.min(maxLimit, Math.max(1, Number(url.searchParams.get('limit')) || defaultLimit));
  const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
  return { limit, offset };
}

export function csvParam(url: URL, name: string): string[] | undefined {
  const raw = url.searchParams.get(name);
  if (!raw) return undefined;
  return raw.split(',').map((value) => value.trim()).filter(Boolean);
}

export function dateParam(url: URL, name: string): string | undefined {
  const raw = url.searchParams.get(name);
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return undefined;
  return raw;
}

/**
 * Envelope every list response the same way so clients can paginate without
 * knowing which resource they are reading.
 */
export function paged<T>(items: T[], total: number, params: PageParams) {
  return NextResponse.json({
    data: items,
    meta: {
      total,
      limit: params.limit,
      offset: params.offset,
      hasMore: params.offset + items.length < total,
    },
  });
}
