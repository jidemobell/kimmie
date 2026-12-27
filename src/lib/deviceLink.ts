import { MEMBER_IDS, type MemberId } from '../../shared/types';

const RESUME_KEY = 'resume';

export interface ResumeLink {
  member: MemberId;
  token: string;
}

/**
 * A private link that opens the same space — as this member — in another browser.
 * It carries the member's bearer token in the URL fragment (never sent to the server
 * as part of the page request). Treat it like a password and keep it to your own devices.
 */
export function deviceLinkFor(
  member: MemberId,
  token: string,
  origin: string = window.location.origin,
  pathname: string = window.location.pathname,
): string {
  return `${origin}${pathname}#${RESUME_KEY}=${encodeURIComponent(`${member}.${token}`)}`;
}

export function parseResumeLink(raw: string): ResumeLink | null {
  let value = raw.trim();
  try {
    value = decodeURIComponent(value);
  } catch {
    // keep the raw value
  }
  const dot = value.indexOf('.');
  if (dot < 1) {
    return null;
  }
  const member = value.slice(0, dot);
  const token = value.slice(dot + 1);
  if (!(MEMBER_IDS as readonly string[]).includes(member)) {
    return null;
  }
  if (!/^[a-f0-9]{24,}$/i.test(token)) {
    return null;
  }
  return { member: member as MemberId, token };
}

export function readResumeFromLocation(): string | null {
  try {
    const hash = window.location.hash.replace(/^#/, '');
    if (hash.startsWith(`${RESUME_KEY}=`)) {
      return hash.slice(RESUME_KEY.length + 1);
    }
    const query = new URLSearchParams(window.location.search).get(RESUME_KEY);
    if (query) {
      return query;
    }
  } catch {
    // ignore malformed URLs
  }
  return null;
}

export function clearResumeFromLocation(): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete(RESUME_KEY);
    url.hash = '';
    window.history.replaceState(null, '', `${url.pathname}${url.search}`);
  } catch {
    // ignore
  }
}
