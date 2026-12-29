import {
  MEMBER_IDS,
  type InviteInfo,
  type MemberId,
  type NextVisit,
  type Session,
  type SpaceState,
} from '../../shared/types';

const SESSION_KEY = 'kimmie-session-v1';
const STATE_CACHE_KEY = 'kimmie-state-cache-v1';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function isMemberId(value: unknown): value is MemberId {
  return typeof value === 'string' && (MEMBER_IDS as readonly string[]).includes(value);
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (typeof parsed.token !== 'string' || !isMemberId(parsed.member)) {
      return null;
    }
    return {
      member: parsed.member,
      token: parsed.token,
      isDemo: Boolean(parsed.isDemo),
      ...(parsed.demoTokens ? { demoTokens: parsed.demoTokens } : {}),
    };
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

export function loadCachedState(): SpaceState | null {
  try {
    const raw = localStorage.getItem(STATE_CACHE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<SpaceState>;
    if (
      !parsed ||
      typeof parsed.spaceId !== 'string' ||
      !parsed.members ||
      !Array.isArray(parsed.milestones) ||
      !Array.isArray(parsed.evidence)
    ) {
      return null;
    }
    return parsed as SpaceState;
  } catch {
    return null;
  }
}

export function saveCachedState(state: SpaceState): void {
  try {
    localStorage.setItem(STATE_CACHE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be full or disabled (private mode). The app still works online.
  }
}

export function clearCachedState(): void {
  localStorage.removeItem(STATE_CACHE_KEY);
}

export function tokenFor(session: Session, member: MemberId): string {
  if (session.isDemo && session.demoTokens?.[member]) {
    return session.demoTokens[member] as string;
  }
  return session.token;
}

async function apiRequest<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  const isJson = response.headers.get('content-type')?.includes('application/json') ?? false;
  let data: unknown = null;
  if (isJson) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Something went wrong (${response.status}).`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export interface SessionResponse {
  member: MemberId;
  token: string;
  state: SpaceState;
}

export interface SpacePatch {
  members?: Partial<Record<MemberId, { name?: string; awakeStart?: number; awakeEnd?: number }>>;
  nextVisit?: NextVisit | null;
}

export interface PushConfig {
  enabled: boolean;
  publicKey: string | null;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface MilestonePayload {
  title?: string;
  description?: string;
  link?: string;
  showCounter?: boolean;
  startDate?: string | null;
  targetDate?: string | null;
  active?: boolean;
  done?: boolean;
  date?: string;
  note?: string;
}

const api = {
  async createSpace(member: MemberId): Promise<SessionResponse> {
    return apiRequest<SessionResponse>('/api/spaces', null, {
      method: 'POST',
      body: JSON.stringify({ member }),
    });
  },

  async createDemo(): Promise<{ session: Session; state: SpaceState }> {
    return apiRequest<{ session: Session; state: SpaceState }>('/api/spaces/demo', null, {
      method: 'POST',
    });
  },

  async getInvite(code: string): Promise<InviteInfo> {
    return apiRequest<InviteInfo>(`/api/invites/${encodeURIComponent(code)}`, null);
  },

  async joinSpace(inviteCode: string, member: MemberId): Promise<SessionResponse> {
    return apiRequest<SessionResponse>('/api/spaces/join', null, {
      method: 'POST',
      body: JSON.stringify({ inviteCode, member }),
    });
  },

  async getState(token: string): Promise<SpaceState> {
    return apiRequest<SpaceState>('/api/space', token);
  },

  async updateSpace(token: string, patch: SpacePatch): Promise<SpaceState> {
    return apiRequest<SpaceState>('/api/space', token, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  async createMilestone(
    token: string,
    payload: { title: string; description: string } & MilestonePayload,
  ): Promise<SpaceState> {
    return apiRequest<SpaceState>('/api/space/milestones', token, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateMilestone(
    token: string,
    milestoneId: string,
    payload: MilestonePayload,
  ): Promise<SpaceState> {
    return apiRequest<SpaceState>(`/api/space/milestones/${encodeURIComponent(milestoneId)}`, token, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async deleteMilestone(token: string, milestoneId: string): Promise<SpaceState> {
    return apiRequest<SpaceState>(`/api/space/milestones/${encodeURIComponent(milestoneId)}`, token, {
      method: 'DELETE',
    });
  },

  async createEvidence(
    token: string,
    payload: { type: string; title: string; date: string; note: string; image?: File | null },
  ): Promise<SpaceState> {
    const form = new FormData();
    form.append('type', payload.type);
    form.append('title', payload.title);
    form.append('date', payload.date);
    form.append('note', payload.note);
    if (payload.image) {
      form.append('image', payload.image, payload.image.name);
    }
    return apiRequest<SpaceState>('/api/space/evidence', token, {
      method: 'POST',
      body: form,
    });
  },

  async deleteEvidence(token: string, evidenceId: string): Promise<SpaceState> {
    return apiRequest<SpaceState>(`/api/space/evidence/${encodeURIComponent(evidenceId)}`, token, {
      method: 'DELETE',
    });
  },

  evidenceImageUrl(token: string, evidenceId: string): string {
    return `/api/space/evidence/${encodeURIComponent(evidenceId)}/image?token=${encodeURIComponent(token)}`;
  },

  async uploadMemberPhoto(token: string, member: MemberId, image: File): Promise<SpaceState> {
    const form = new FormData();
    form.append('image', image, image.name);
    return apiRequest<SpaceState>(`/api/space/photos/${encodeURIComponent(member)}`, token, {
      method: 'POST',
      body: form,
    });
  },

  async removeMemberPhoto(token: string, member: MemberId): Promise<SpaceState> {
    return apiRequest<SpaceState>(`/api/space/photos/${encodeURIComponent(member)}`, token, {
      method: 'DELETE',
    });
  },

  memberPhotoUrl(token: string, member: MemberId, updatedAt: string): string {
    return `/api/space/photos/${encodeURIComponent(member)}?token=${encodeURIComponent(token)}&v=${encodeURIComponent(updatedAt)}`;
  },

  async saveMemberSignature(
    token: string,
    member: MemberId,
    image: Blob,
    filename = 'signature.png',
  ): Promise<SpaceState> {
    const form = new FormData();
    form.append('image', image, filename);
    return apiRequest<SpaceState>(`/api/space/signatures/${encodeURIComponent(member)}`, token, {
      method: 'POST',
      body: form,
    });
  },

  async removeMemberSignature(token: string, member: MemberId): Promise<SpaceState> {
    return apiRequest<SpaceState>(`/api/space/signatures/${encodeURIComponent(member)}`, token, {
      method: 'DELETE',
    });
  },

  memberSignatureUrl(token: string, member: MemberId, updatedAt: string): string {
    return `/api/space/signatures/${encodeURIComponent(member)}?token=${encodeURIComponent(token)}&v=${encodeURIComponent(updatedAt)}`;
  },

  memberSignatureDownloadUrl(token: string, member: MemberId, updatedAt: string): string {
    return `/api/space/signatures/${encodeURIComponent(member)}?token=${encodeURIComponent(token)}&v=${encodeURIComponent(updatedAt)}&download=1`;
  },

  async getPushConfig(): Promise<PushConfig> {
    return apiRequest<PushConfig>('/api/push/config', null);
  },

  async subscribePush(
    token: string,
    subscription: PushSubscriptionPayload,
  ): Promise<{ ok: boolean; subscriptions: number }> {
    return apiRequest<{ ok: boolean; subscriptions: number }>('/api/space/push/subscribe', token, {
      method: 'POST',
      body: JSON.stringify({ subscription }),
    });
  },

  async unsubscribePush(token: string, endpoint: string): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>('/api/space/push/unsubscribe', token, {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    });
  },

  async sendTestPush(token: string): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>('/api/space/push/test', token, {
      method: 'POST',
      body: '{}',
    });
  },

  async nudgePartner(token: string): Promise<{ ok: boolean; devices: number }> {
    return apiRequest<{ ok: boolean; devices: number }>('/api/space/push/nudge', token, {
      method: 'POST',
      body: '{}',
    });
  },
};

export default api;
