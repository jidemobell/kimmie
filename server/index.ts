import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { sendNotification, setVapidDetails } from 'web-push';
import {
  EVIDENCE_TYPE_OPTIONS,
  SUGGESTED_TASKS,
  MEMBER_IDS,
  MEMBER_TIME_ZONES,
  type EvidenceItem,
  type EvidenceType,
  type InviteInfo,
  type MemberId,
  type MemberProfile,
  type Milestone,
  type NextVisit,
  type Session,
  type SpaceState,
} from '../shared/types';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:hello@atensai.com';
let pushEnabled = false;
if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  try {
    setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    pushEnabled = true;
  } catch (error) {
    console.error('Invalid VAPID configuration — push notifications are disabled.', error);
  }
}
const MAX_REAL_SPACES = Math.max(1, Number(process.env.MAX_SPACES) || 25);
const MAX_DEMO_SPACES = 20;
const DEMO_TTL_MS = 6 * 60 * 60 * 1000;

interface StoredEvidence {
  id: string;
  type: EvidenceType;
  title: string;
  date: string;
  note: string;
  createdAt: string;
  createdBy: MemberId;
  source?: 'milestone';
  milestoneId?: string;
  imageFile?: string;
  imageMime?: string;
}

interface StoredPushSubscription {
  member: MemberId;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: string;
  updatedAt: string;
}

interface StoredPhoto {
  file: string;
  mime: string;
  updatedAt: string;
}

interface StoredSignature {
  file: string;
  mime: string;
  updatedAt: string;
}

interface StoredSpace {
  id: string;
  inviteCode: string;
  isDemo: boolean;
  createdAt: string;
  tokens: Partial<Record<MemberId, string>>;
  members: Record<MemberId, MemberProfile>;
  nextVisit: NextVisit | null;
  milestones: Milestone[];
  evidence: StoredEvidence[];
  pushSubscriptions?: StoredPushSubscription[];
  photos?: Partial<Record<MemberId, StoredPhoto>>;
  signatures?: Partial<Record<MemberId, StoredSignature>>;
}

interface Db {
  spaces: StoredSpace[];
}

class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function normalizeSpace(raw: StoredSpace): StoredSpace {
  const space = { ...raw } as StoredSpace & { batons?: unknown };
  // The Baton feature was replaced by the planner; drop any legacy baton records.
  delete space.batons;
  let activeSeen = false;
  space.milestones = (Array.isArray(space.milestones) ? space.milestones : []).map((milestone) => {
    const active = Boolean(milestone.active) && !milestone.done && !activeSeen;
    if (active) {
      activeSeen = true;
    }
    return {
      ...milestone,
      link: typeof milestone.link === 'string' ? milestone.link : '',
      showCounter: milestone.showCounter !== false,
      startDate: typeof milestone.startDate === 'string' ? milestone.startDate : null,
      targetDate: typeof milestone.targetDate === 'string' ? milestone.targetDate : null,
      active,
    };
  });
  space.evidence = Array.isArray(space.evidence) ? space.evidence : [];
  space.pushSubscriptions = Array.isArray(space.pushSubscriptions) ? space.pushSubscriptions : [];

  // Migrate the old single shared polaroid into Jide's side of the new two-photo ring.
  const legacy = raw as StoredSpace & {
    couplePhotoFile?: string;
    couplePhotoMime?: string;
    couplePhotoUpdatedAt?: string;
  };
  const photos: Partial<Record<MemberId, StoredPhoto>> = {};
  if (raw.photos && typeof raw.photos === 'object') {
    for (const member of MEMBER_IDS) {
      const photo = raw.photos[member];
      if (
        photo &&
        typeof photo.file === 'string' &&
        typeof photo.mime === 'string' &&
        typeof photo.updatedAt === 'string'
      ) {
        photos[member] = { file: photo.file, mime: photo.mime, updatedAt: photo.updatedAt };
      }
    }
  }
  if (legacy.couplePhotoFile && !photos.dublin && !photos.hongKong) {
    photos.dublin = {
      file: legacy.couplePhotoFile,
      mime: legacy.couplePhotoMime ?? 'image/jpeg',
      updatedAt: legacy.couplePhotoUpdatedAt ?? raw.createdAt,
    };
  }
  space.photos = photos;

  const signatures: Partial<Record<MemberId, StoredSignature>> = {};
  if (raw.signatures && typeof raw.signatures === 'object') {
    for (const member of MEMBER_IDS) {
      const signature = raw.signatures[member];
      if (
        signature &&
        typeof signature.file === 'string' &&
        typeof signature.mime === 'string' &&
        typeof signature.updatedAt === 'string'
      ) {
        signatures[member] = {
          file: signature.file,
          mime: signature.mime,
          updatedAt: signature.updatedAt,
        };
      }
    }
  }
  space.signatures = signatures;
  const legacyRecord = space as unknown as Record<string, unknown>;
  delete legacyRecord.couplePhotoFile;
  delete legacyRecord.couplePhotoMime;
  delete legacyRecord.couplePhotoUpdatedAt;
  return space;
}

function loadDb(): Db {
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) as Partial<Db>;
    return {
      spaces: Array.isArray(parsed.spaces) ? parsed.spaces.map(normalizeSpace) : [],
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { spaces: [] };
    }
    throw error;
  }
}

const db = loadDb();

function saveDb(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tempPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2));
  fs.renameSync(tempPath, DB_PATH);
}

interface PushPayload {
  title: string;
  body?: string;
  url?: string;
  tag?: string;
}

/** Send a Web Push payload to every subscribed device belonging to the given members. */
async function sendPushToMembers(
  space: StoredSpace,
  members: MemberId[],
  payload: PushPayload,
): Promise<void> {
  if (!pushEnabled) {
    return;
  }
  const targets = (space.pushSubscriptions ?? []).filter((sub) => members.includes(sub.member));
  if (targets.length === 0) {
    return;
  }
  let removed = false;
  await Promise.all(
    targets.map(async (sub) => {
      try {
        await sendNotification(
          { endpoint: sub.endpoint, keys: sub.keys },
          JSON.stringify(payload),
          { TTL: 24 * 60 * 60, urgency: 'normal' },
        );
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          // The browser dropped this subscription — forget it so we stop trying.
          space.pushSubscriptions = (space.pushSubscriptions ?? []).filter(
            (candidate) => !(candidate.endpoint === sub.endpoint && candidate.member === sub.member),
          );
          removed = true;
        } else {
          console.warn(`Push notification failed (${statusCode ?? 'network'}) for ${sub.member}.`);
        }
      }
    }),
  );
  if (removed) {
    saveDb();
  }
}

/** Tell the other person about something that just happened in the space (never echoes to the actor). */
function notifyPartner(space: StoredSpace, actor: MemberId, payload: PushPayload): void {
  const recipients = MEMBER_IDS.filter((member) => member !== actor);
  void sendPushToMembers(space, recipients, payload).catch(() => {});
}

function randomToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeInviteCode(): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += INVITE_ALPHABET[crypto.randomInt(0, INVITE_ALPHABET.length)];
    }
    if (!db.spaces.some((space) => space.inviteCode === code)) {
      return code;
    }
  }
  throw new Error('Could not generate a unique invite code');
}

function isMemberId(value: unknown): value is MemberId {
  return typeof value === 'string' && (MEMBER_IDS as readonly string[]).includes(value);
}

function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function daysAgoKey(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

function daysFromNowKey(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function defaultMembers(): Record<MemberId, MemberProfile> {
  return {
    dublin: {
      id: 'dublin',
      name: 'Jide',
      city: 'Dublin',
      timeZone: MEMBER_TIME_ZONES.dublin,
      awakeStart: 7 * 60,
      awakeEnd: 23 * 60,
    },
    hongKong: {
      id: 'hongKong',
      name: 'Kimmy',
      city: 'Hong Kong',
      timeZone: MEMBER_TIME_ZONES.hongKong,
      awakeStart: 7 * 60,
      awakeEnd: 23 * 60,
    },
  };
}

function sampleMilestone(suggestionId: string): Milestone {
  const suggestion = SUGGESTED_TASKS.find((task) => task.id === suggestionId);
  if (!suggestion) {
    throw new Error(`Missing sample task suggestion: ${suggestionId}`);
  }
  return {
    id: randomId('step'),
    title: suggestion.title,
    description: suggestion.description,
    done: false,
    date: null,
    note: '',
    completedAt: null,
    link: '',
    showCounter: true,
    startDate: null,
    targetDate: null,
    active: false,
  };
}

function readTaskTitle(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Give this plan a name.');
  }
  const title = value.trim();
  if (title.length < 1 || title.length > 100) {
    throw new HttpError(400, 'Plan names need between 1 and 100 characters.');
  }
  return title;
}

function readTaskDescription(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Plan details must be text.');
  }
  const description = value.trim();
  if (description.length > 400) {
    throw new HttpError(400, 'Keep plan details under 400 characters.');
  }
  return description;
}

function readTaskLink(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, 'Plan link must be text.');
  }
  const link = value.trim();
  if (!link) {
    return '';
  }
  if (link.length > 500) {
    throw new HttpError(400, 'Keep the plan link under 500 characters.');
  }
  if (link.startsWith('/') && !link.startsWith('//')) {
    return link;
  }
  let parsed: URL;
  try {
    parsed = new URL(link);
  } catch {
    throw new HttpError(400, 'Enter a full link starting with https://');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new HttpError(400, 'Plan links need to start with https:// or http://.');
  }
  return link;
}

function readTaskShowCounter(value: unknown, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== 'boolean') {
    throw new HttpError(400, 'Choose whether this plan shows a countdown.');
  }
  return value;
}

function readOptionalDate(value: unknown, label: string): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (!isValidDateKey(value)) {
    throw new HttpError(400, `Choose a valid ${label} date.`);
  }
  return value;
}

function assertDateOrder(startDate: string | null, targetDate: string | null): void {
  if (startDate && targetDate && targetDate < startDate) {
    throw new HttpError(400, 'The target date needs to be on or after the start date.');
  }
}

function setActivePlan(space: StoredSpace, milestoneId: string): void {
  for (const candidate of space.milestones) {
    candidate.active = candidate.id === milestoneId;
  }
}

function serializeEvidence(item: StoredEvidence): EvidenceItem {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    date: item.date,
    note: item.note,
    createdAt: item.createdAt,
    createdBy: item.createdBy,
    hasImage: Boolean(item.imageFile),
    ...(item.source ? { source: item.source } : {}),
    ...(item.milestoneId ? { milestoneId: item.milestoneId } : {}),
  };
}

function serializeSpace(space: StoredSpace, viewer: MemberId): SpaceState {
  return {
    spaceId: space.id,
    isDemo: space.isDemo,
    inviteCode: space.inviteCode,
    joinedMembers: MEMBER_IDS.filter((member) => Boolean(space.tokens[member])),
    viewer,
    members: space.members,
    nextVisit: space.nextVisit,
    memberPhotos: {
      dublin: space.photos?.dublin ? { updatedAt: space.photos.dublin.updatedAt } : null,
      hongKong: space.photos?.hongKong ? { updatedAt: space.photos.hongKong.updatedAt } : null,
    },
    memberSignatures: {
      dublin: space.signatures?.dublin ? { updatedAt: space.signatures.dublin.updatedAt } : null,
      hongKong: space.signatures?.hongKong
        ? { updatedAt: space.signatures.hongKong.updatedAt }
        : null,
    },
    milestones: space.milestones,
    evidence: [...space.evidence]
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .map(serializeEvidence),
  };
}

function createSpace(member: MemberId, options: { demo?: boolean } = {}): { space: StoredSpace; token: string } {
  const token = randomToken();
  const space: StoredSpace = {
    id: randomId('space'),
    inviteCode: makeInviteCode(),
    isDemo: Boolean(options.demo),
    createdAt: new Date().toISOString(),
    tokens: { [member]: token },
    members: defaultMembers(),
    nextVisit: null,
    milestones: [],
    evidence: [],
    pushSubscriptions: [],
  };
  db.spaces.push(space);
  return { space, token };
}

function seedDemoSpace(space: StoredSpace): void {
  const now = new Date();
  const nowIso = now.toISOString();

  // No date is assumed: Days to Hug starts when a date is actually confirmed.
  space.nextVisit = null;

  // Sample plans, deliberately unordered and editable — real spaces start empty.
  space.milestones = [
    sampleMilestone('suggested-paperwork-ceremony'),
    sampleMilestone('suggested-documents'),
    sampleMilestone('suggested-celebration'),
  ];

  const paperwork = space.milestones.find(
    (milestone) => milestone.title === 'Paperwork ceremony in Hong Kong',
  );
  if (paperwork) {
    paperwork.active = true;
    paperwork.startDate = daysAgoKey(2);
    paperwork.targetDate = daysFromNowKey(12);
  }

  const documents = space.milestones.find((milestone) => milestone.title === 'Gather documents');
  if (documents) {
    documents.done = true;
    documents.date = '2026-12-20';
    documents.note = 'Sample plan — your real Hug List starts blank.';
    documents.completedAt = nowIso;
    space.evidence.push({
      id: randomId('evidence'),
      type: 'milestone',
      title: documents.title,
      date: documents.date,
      note: documents.note,
      createdAt: nowIso,
      createdBy: 'dublin',
      source: 'milestone',
      milestoneId: documents.id,
    });
  }

  space.evidence.push(
    {
      id: randomId('evidence'),
      type: 'matchmaker',
      title: 'How we met',
      date: daysAgoKey(160),
      note: 'A sample memory — replace this with the story of your first hello.',
      createdAt: nowIso,
      createdBy: 'hongKong',
    },
    {
      id: randomId('evidence'),
      type: 'visit',
      title: 'A visit worth keeping',
      date: daysAgoKey(75),
      note: 'Flights, a hotel receipt and a photograph you both love.',
      createdAt: nowIso,
      createdBy: 'dublin',
    },
    {
      id: randomId('evidence'),
      type: 'photo',
      title: 'A favourite photograph',
      date: daysAgoKey(30),
      note: 'Sample entry — attach a real photo when you add your own.',
      createdAt: nowIso,
      createdBy: 'hongKong',
    },
  );

}

const MIME_EXTENSIONS: Record<string, string> = {
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

function baseMime(mime: string): string {
  return mime.split(';')[0].trim().toLowerCase();
}

function saveUpload(file: Express.Multer.File, kind: 'audio' | 'image'): { filename: string; mime: string } {
  const mime = baseMime(file.mimetype);
  if (!mime.startsWith(`${kind}/`)) {
    throw new HttpError(400, kind === 'audio' ? 'That file is not an audio recording.' : 'That file is not an image.');
  }
  const extension = MIME_EXTENSIONS[mime] ?? `.${kind}`;
  const filename = `${randomId(kind)}${extension}`;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(path.join(UPLOAD_DIR, filename), file.buffer);
  return { filename, mime };
}

function deleteUpload(filename?: string): void {
  if (!filename) {
    return;
  }
  try {
    fs.unlinkSync(path.join(UPLOAD_DIR, filename));
  } catch {
    // Already gone; nothing to do.
  }
}

function sendUpload(res: Response, filename: string | undefined, mime: string | undefined): void {
  if (!filename) {
    throw new HttpError(404, 'No file is attached to this entry.');
  }
  const filePath = path.join(UPLOAD_DIR, filename);
  if (!fs.existsSync(filePath)) {
    throw new HttpError(404, 'That file is no longer available.');
  }
  res.sendFile(filePath, {
    headers: {
      'Content-Type': mime ?? 'application/octet-stream',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}

/** Drop stale sample spaces (and their uploads) so the public preview can't fill the disk. */
function pruneDemoSpaces(): void {
  const now = Date.now();
  const demos = db.spaces.filter((space) => space.isDemo);
  const expired = demos.filter((space) => now - Date.parse(space.createdAt) > DEMO_TTL_MS);
  const excess = demos.length - expired.length - MAX_DEMO_SPACES;
  const oldestFirst = demos
    .filter((space) => !expired.includes(space))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const removed = new Set<StoredSpace>([...expired, ...oldestFirst.slice(0, Math.max(0, excess))]);
  if (removed.size === 0) {
    return;
  }
  for (const space of removed) {
    space.evidence.forEach((item) => deleteUpload(item.imageFile));
    for (const photo of Object.values(space.photos ?? {})) {
      deleteUpload(photo?.file);
    }
    for (const signature of Object.values(space.signatures ?? {})) {
      deleteUpload(signature?.file);
    }
  }
  db.spaces = db.spaces.filter((space) => !removed.has(space));
  saveDb();
}

const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_REQUESTS = Math.max(10, Number(process.env.RATE_LIMIT_MAX) || 180);

function rateLimitApi(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
  const now = Date.now();
  const recent = (rateBuckets.get(key) ?? []).filter((time) => now - time < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    res.setHeader('Retry-After', '60');
    res.status(429).json({ error: 'Too many requests. Take a breath and try again in a minute.' });
    return;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  next();
}

interface AuthContext {
  space: StoredSpace;
  member: MemberId;
  token: string;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=()');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});
app.use('/api', rateLimitApi);
app.use(express.json({ limit: '1mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
});

function findAuth(req: Request): AuthContext | null {
  const header = req.headers.authorization;
  let token = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
  if (!token && typeof req.query.token === 'string') {
    token = req.query.token;
  }
  if (!token) {
    return null;
  }
  for (const space of db.spaces) {
    for (const member of MEMBER_IDS) {
      if (space.tokens[member] && space.tokens[member] === token) {
        return { space, member, token };
      }
    }
  }
  return null;
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const auth = findAuth(req);
  if (!auth) {
    res.status(401).json({ error: 'Your session is no longer valid. Please join the space again.' });
    return;
  }
  res.locals.auth = auth;
  next();
}

function getAuth(res: Response): AuthContext {
  return res.locals.auth as AuthContext;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/push/config', (_req, res) => {
  res.json({ enabled: pushEnabled, publicKey: pushEnabled ? VAPID_PUBLIC_KEY : null });
});

app.post('/api/spaces', (req, res) => {
  const member = (req.body as { member?: unknown } | undefined)?.member;
  if (!isMemberId(member)) {
    throw new HttpError(400, 'Choose who you are first.');
  }
  const realSpaces = db.spaces.filter((space) => !space.isDemo).length;
  if (realSpaces >= MAX_REAL_SPACES) {
    throw new HttpError(409, 'This Kimmie server is full. Ask the owner to raise the space limit.');
  }
  const { space, token } = createSpace(member);
  saveDb();
  res.status(201).json({
    member,
    token,
    state: serializeSpace(space, member),
  });
});

app.post('/api/spaces/demo', (_req, res) => {
  pruneDemoSpaces();
  const { space, token } = createSpace('dublin', { demo: true });
  const hongKongToken = randomToken();
  space.tokens.hongKong = hongKongToken;
  seedDemoSpace(space);
  saveDb();
  const demoTokens: Record<MemberId, string> = {
    dublin: token,
    hongKong: hongKongToken,
  };
  res.status(201).json({
    session: {
      member: 'dublin',
      token,
      isDemo: true,
      demoTokens,
    } satisfies Session,
    state: serializeSpace(space, 'dublin'),
  });
});

app.get('/api/invites/:code', (req, res) => {
  const code = String(req.params.code ?? '').trim().toUpperCase();
  const space = db.spaces.find((candidate) => !candidate.isDemo && candidate.inviteCode === code);
  if (!space) {
    throw new HttpError(404, 'No space matches that invite code. Check the code and try again.');
  }
  const availableMembers = MEMBER_IDS.filter((member) => !space.tokens[member]);
  if (availableMembers.length === 0) {
    throw new HttpError(
      409,
      'That invite has already been used to pair you both. To open this space on another device, copy a device link from Settings on the device that is already signed in.',
    );
  }
  const info: InviteInfo = {
    availableMembers,
    names: {
      dublin: space.members.dublin.name,
      hongKong: space.members.hongKong.name,
    },
  };
  res.json(info);
});

app.post('/api/spaces/join', (req, res) => {
  const body = req.body as { inviteCode?: unknown; member?: unknown } | undefined;
  const code = typeof body?.inviteCode === 'string' ? body.inviteCode.trim().toUpperCase() : '';
  const member = body?.member;
  if (!isMemberId(member)) {
    throw new HttpError(400, 'Choose who you are first.');
  }
  const space = db.spaces.find((candidate) => !candidate.isDemo && candidate.inviteCode === code);
  if (!space) {
    throw new HttpError(404, 'No space matches that invite code. Check the code and try again.');
  }
  if (space.tokens[member]) {
    throw new HttpError(
      409,
      'That invite has already been used for that seat. Use a device link from Settings to open this space on another device.',
    );
  }
  const token = randomToken();
  space.tokens[member] = token;
  saveDb();
  res.status(201).json({
    member,
    token,
    state: serializeSpace(space, member),
  });
});

app.get('/api/space', requireAuth, (_req, res) => {
  const auth = getAuth(res);
  res.json(serializeSpace(auth.space, auth.member));
});

app.patch('/api/space', requireAuth, (req, res) => {
  const auth = getAuth(res);
  const body = req.body as
    | {
        members?: Partial<Record<MemberId, Partial<Pick<MemberProfile, 'name' | 'awakeStart' | 'awakeEnd'>>>>;
        nextVisit?: unknown;
      }
    | undefined;

  if (body?.members && typeof body.members === 'object') {
    for (const member of MEMBER_IDS) {
      const patch = body.members[member];
      if (!patch) {
        continue;
      }
      const profile = auth.space.members[member];
      if (patch.name !== undefined) {
        if (typeof patch.name !== 'string') {
          throw new HttpError(400, 'Names must be text.');
        }
        const name = patch.name.trim();
        if (name.length < 1 || name.length > 40) {
          throw new HttpError(400, 'Names need between 1 and 40 characters.');
        }
        profile.name = name;
      }
      if (patch.awakeStart !== undefined || patch.awakeEnd !== undefined) {
        const start = patch.awakeStart ?? profile.awakeStart;
        const end = patch.awakeEnd ?? profile.awakeEnd;
        if (
          !Number.isInteger(start) ||
          !Number.isInteger(end) ||
          start < 0 ||
          end > 1440 ||
          end - start < 30 ||
          start % 15 !== 0 ||
          end % 15 !== 0
        ) {
          throw new HttpError(400, 'Awake hours need at least 30 minutes and should use 15-minute steps.');
        }
        profile.awakeStart = start;
        profile.awakeEnd = end;
      }
    }
  }

  const previousNextVisit = auth.space.nextVisit
    ? `${auth.space.nextVisit.date}|${auth.space.nextVisit.label}`
    : '';
  if (body && 'nextVisit' in body) {
    if (body.nextVisit === null) {
      auth.space.nextVisit = null;
    } else if (body.nextVisit && typeof body.nextVisit === 'object') {
      const candidate = body.nextVisit as { date?: unknown; label?: unknown };
      if (!isValidDateKey(candidate.date)) {
        throw new HttpError(400, 'Choose a valid date for Days to Hug.');
      }
      const label = typeof candidate.label === 'string' ? candidate.label.trim() : '';
      if (label.length > 60) {
        throw new HttpError(400, 'Keep the Days to Hug note under 60 characters.');
      }
      auth.space.nextVisit = { date: candidate.date, label: label || 'Days to Hug' };
    } else {
      throw new HttpError(400, 'That visit could not be saved.');
    }
  }

  const nextVisitNow = auth.space.nextVisit
    ? `${auth.space.nextVisit.date}|${auth.space.nextVisit.label}`
    : '';
  saveDb();
  if (nextVisitNow && nextVisitNow !== previousNextVisit && auth.space.nextVisit) {
    notifyPartner(auth.space, auth.member, {
      title: `${auth.space.members[auth.member].name} set Days to Hug`,
      body: `${auth.space.nextVisit.date} · ${auth.space.nextVisit.label}`,
      url: '/#home',
      tag: 'days-to-hug',
    });
  }
  res.json(serializeSpace(auth.space, auth.member));
});

app.post('/api/space/push/subscribe', requireAuth, (req, res) => {
  const auth = getAuth(res);
  if (!pushEnabled) {
    throw new HttpError(503, 'Push notifications are not configured on this server yet.');
  }
  const body = req.body as
    | { subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } }
    | undefined;
  const endpoint = typeof body?.subscription?.endpoint === 'string' ? body.subscription.endpoint.trim() : '';
  const p256dh = typeof body?.subscription?.keys?.p256dh === 'string' ? body.subscription.keys.p256dh.trim() : '';
  const authKey = typeof body?.subscription?.keys?.auth === 'string' ? body.subscription.keys.auth.trim() : '';
  if (!endpoint || !/^https?:\/\//i.test(endpoint) || endpoint.length > 2048 || !p256dh || !authKey) {
    throw new HttpError(400, 'That notification subscription could not be read.');
  }
  const now = new Date().toISOString();
  const list = (auth.space.pushSubscriptions ??= []);
  const existing = list.find((sub) => sub.endpoint === endpoint);
  if (existing) {
    existing.member = auth.member;
    existing.keys = { p256dh, auth: authKey };
    existing.updatedAt = now;
  } else {
    list.push({ member: auth.member, endpoint, keys: { p256dh, auth: authKey }, createdAt: now, updatedAt: now });
    while (list.length > 12) {
      list.shift();
    }
  }
  saveDb();
  res.status(201).json({ ok: true, subscriptions: list.filter((sub) => sub.member === auth.member).length });
});

app.post('/api/space/push/unsubscribe', requireAuth, (req, res) => {
  const auth = getAuth(res);
  const endpoint = typeof (req.body as { endpoint?: unknown } | undefined)?.endpoint === 'string'
    ? (req.body as { endpoint: string }).endpoint.trim()
    : '';
  auth.space.pushSubscriptions = (auth.space.pushSubscriptions ?? []).filter(
    (sub) => !(sub.endpoint === endpoint && sub.member === auth.member),
  );
  saveDb();
  res.json({ ok: true });
});

app.post('/api/space/push/test', requireAuth, async (_req, res) => {
  const auth = getAuth(res);
  if (!pushEnabled) {
    throw new HttpError(503, 'Push notifications are not configured on this server yet.');
  }
  const count = (auth.space.pushSubscriptions ?? []).filter((sub) => sub.member === auth.member).length;
  if (count === 0) {
    throw new HttpError(400, 'Turn on notifications on this device first.');
  }
  await sendPushToMembers(auth.space, [auth.member], {
    title: 'Kimmie',
    body: 'Test notification — Kimmie can reach this device.',
    url: '/#home',
    tag: 'kimmie-test',
  });
  res.json({ ok: true });
});

app.post('/api/space/push/nudge', requireAuth, async (_req, res) => {
  const auth = getAuth(res);
  if (!pushEnabled) {
    throw new HttpError(503, 'Push notifications are not configured on this server yet.');
  }
  const partner: MemberId = auth.member === 'dublin' ? 'hongKong' : 'dublin';
  const partnerName = auth.space.members[partner].name;
  const devices = (auth.space.pushSubscriptions ?? []).filter((sub) => sub.member === partner).length;
  if (devices === 0) {
    throw new HttpError(
      400,
      `${partnerName} hasn’t turned on notifications yet. On that phone, reopen the latest Kimmie → Settings → Notifications → Enable notifications.`,
    );
  }
  await sendPushToMembers(auth.space, [partner], {
    title: `${auth.space.members[auth.member].name} sent a nudge`,
    body: 'Open Kimmie — there’s something new for us.',
    url: '/#home',
    tag: 'kimmie-nudge',
  });
  res.json({ ok: true, devices });
});

app.post('/api/space/milestones', requireAuth, (req, res) => {
  const auth = getAuth(res);
  const body = req.body as
    | {
        title?: unknown;
        description?: unknown;
        link?: unknown;
        showCounter?: unknown;
        startDate?: unknown;
        targetDate?: unknown;
        active?: unknown;
      }
    | undefined;
  const title = readTaskTitle(body?.title);
  const description = readTaskDescription(body?.description);
  const link = readTaskLink(body?.link);
  const showCounter = readTaskShowCounter(body?.showCounter, false);
  const startDate = readOptionalDate(body?.startDate, 'start');
  const targetDate = readOptionalDate(body?.targetDate, 'target');
  assertDateOrder(startDate, targetDate);

  const plan: Milestone = {
    id: randomId('step'),
    title,
    description,
    done: false,
    date: null,
    note: '',
    completedAt: null,
    link,
    showCounter,
    startDate,
    targetDate,
    active: false,
  };
  auth.space.milestones.push(plan);
  if (body?.active === true) {
    setActivePlan(auth.space, plan.id);
  }
  saveDb();
  notifyPartner(auth.space, auth.member, {
    title: `${auth.space.members[auth.member].name} added a plan`,
    body: title,
    url: '/#journey',
    tag: `plan-${plan.id}`,
  });
  res.status(201).json(serializeSpace(auth.space, auth.member));
});

app.delete('/api/space/milestones/:id', requireAuth, (req, res) => {
  const auth = getAuth(res);
  const index = auth.space.milestones.findIndex((candidate) => candidate.id === req.params.id);
  if (index < 0) {
    throw new HttpError(404, 'That plan could not be found.');
  }
  const [removed] = auth.space.milestones.splice(index, 1);
  const relatedEvidence = auth.space.evidence.find(
    (item) => item.source === 'milestone' && item.milestoneId === removed.id,
  );
  if (relatedEvidence) {
    deleteUpload(relatedEvidence.imageFile);
    auth.space.evidence = auth.space.evidence.filter((item) => item.id !== relatedEvidence.id);
  }
  saveDb();
  res.json(serializeSpace(auth.space, auth.member));
});

app.patch('/api/space/milestones/:id', requireAuth, (req, res) => {
  const auth = getAuth(res);
  const milestone = auth.space.milestones.find((candidate) => candidate.id === req.params.id);
  if (!milestone) {
    throw new HttpError(404, 'That plan could not be found.');
  }
  const wasDone = milestone.done;
  let becameDone = false;
  const body = req.body as
    | {
        done?: unknown;
        date?: unknown;
        note?: unknown;
        title?: unknown;
        description?: unknown;
        link?: unknown;
        showCounter?: unknown;
        startDate?: unknown;
        targetDate?: unknown;
        active?: unknown;
      }
    | undefined;

  if (body?.title !== undefined) {
    milestone.title = readTaskTitle(body.title);
  }
  if (body?.description !== undefined) {
    milestone.description = readTaskDescription(body.description);
  }
  if (body?.link !== undefined) {
    milestone.link = readTaskLink(body.link);
  }
  if (body?.showCounter !== undefined) {
    milestone.showCounter = readTaskShowCounter(body.showCounter, milestone.showCounter);
  }

  const nextStart =
    body && 'startDate' in body
      ? readOptionalDate(body.startDate, 'start')
      : milestone.startDate;
  const nextTarget =
    body && 'targetDate' in body
      ? readOptionalDate(body.targetDate, 'target')
      : milestone.targetDate;
  assertDateOrder(nextStart, nextTarget);

  const previousEvidence = auth.space.evidence.find(
    (item) => item.source === 'milestone' && item.milestoneId === milestone.id,
  );

  if (body && 'done' in body) {
    if (body.done === true) {
      if (!isValidDateKey(body.date)) {
        throw new HttpError(400, 'Choose a valid date for this plan.');
      }
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
      becameDone = !wasDone;
      milestone.done = true;
      milestone.date = body.date;
      milestone.note = note;
      milestone.completedAt = milestone.completedAt ?? new Date().toISOString();
      milestone.active = false;

      if (previousEvidence) {
        previousEvidence.title = milestone.title;
        previousEvidence.date = milestone.date;
        previousEvidence.note = note;
        previousEvidence.createdBy = auth.member;
      } else {
        auth.space.evidence.push({
          id: randomId('evidence'),
          type: 'milestone',
          title: milestone.title,
          date: milestone.date,
          note,
          createdAt: new Date().toISOString(),
          createdBy: auth.member,
          source: 'milestone',
          milestoneId: milestone.id,
        });
      }
    } else if (body.done === false) {
      milestone.done = false;
      milestone.date = null;
      milestone.note = '';
      milestone.completedAt = null;
      milestone.active = false;
      if (previousEvidence) {
        deleteUpload(previousEvidence.imageFile);
        auth.space.evidence = auth.space.evidence.filter((item) => item.id !== previousEvidence.id);
      }
    } else {
      throw new HttpError(400, 'That plan update could not be read.');
    }
  } else if (previousEvidence) {
    previousEvidence.title = milestone.title;
  }

  milestone.startDate = nextStart;
  milestone.targetDate = nextTarget;

  if (body && 'active' in body) {
    if (body.active === true) {
      if (milestone.done) {
        throw new HttpError(400, 'Reopen this plan before making it active.');
      }
      setActivePlan(auth.space, milestone.id);
    } else if (body.active === false) {
      milestone.active = false;
    } else {
      throw new HttpError(400, 'That plan update could not be read.');
    }
  }

  saveDb();
  if (becameDone) {
    notifyPartner(auth.space, auth.member, {
      title: `${auth.space.members[auth.member].name} ticked off a plan`,
      body: milestone.title,
      url: '/#journey',
      tag: `plan-done-${milestone.id}`,
    });
  }
  res.json(serializeSpace(auth.space, auth.member));
});

const manualEvidenceTypes = new Set<string>(EVIDENCE_TYPE_OPTIONS.map((option) => option.value));

app.post('/api/space/evidence', requireAuth, upload.single('image'), (req, res) => {
  const auth = getAuth(res);
  const body = req.body as Record<string, unknown>;
  const type = body.type;
  if (typeof type !== 'string' || !manualEvidenceTypes.has(type)) {
    throw new HttpError(400, 'Choose a type for this memory.');
  }
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (title.length < 1 || title.length > 120) {
    throw new HttpError(400, 'Give this memory a title between 1 and 120 characters.');
  }
  const date = body.date;
  if (!isValidDateKey(date)) {
    throw new HttpError(400, 'Choose a valid date for this memory.');
  }
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';
  const saved = req.file ? saveUpload(req.file, 'image') : null;

  const item: StoredEvidence = {
    id: randomId('evidence'),
    type: type as EvidenceType,
    title,
    date,
    note,
    createdAt: new Date().toISOString(),
    createdBy: auth.member,
    ...(saved ? { imageFile: saved.filename, imageMime: saved.mime } : {}),
  };
  auth.space.evidence.push(item);
  saveDb();
  notifyPartner(auth.space, auth.member, {
    title: `${auth.space.members[auth.member].name} added a memory`,
    body: title,
    url: '/#evidence',
    tag: `evidence-${item.id}`,
  });
  res.status(201).json(serializeSpace(auth.space, auth.member));
});

app.delete('/api/space/evidence/:id', requireAuth, (req, res) => {
  const auth = getAuth(res);
  const item = auth.space.evidence.find((candidate) => candidate.id === req.params.id);
  if (!item) {
    throw new HttpError(404, 'That memory could not be found.');
  }
  if (item.source === 'milestone') {
    throw new HttpError(400, 'This entry comes from the Hug List. Reopen the step to remove it.');
  }
  deleteUpload(item.imageFile);
  auth.space.evidence = auth.space.evidence.filter((candidate) => candidate.id !== item.id);
  saveDb();
  res.json(serializeSpace(auth.space, auth.member));
});

app.get('/api/space/evidence/:id/image', requireAuth, (req, res) => {
  const auth = getAuth(res);
  const item = auth.space.evidence.find((candidate) => candidate.id === req.params.id);
  sendUpload(res, item?.imageFile, item?.imageMime);
});

app.post('/api/space/photos/:member', requireAuth, upload.single('image'), (req, res) => {
  const auth = getAuth(res);
  if (req.params.member !== auth.member) {
    throw new HttpError(403, 'You can only change your own photo.');
  }
  if (!req.file) {
    throw new HttpError(400, 'Choose a photo of you first.');
  }
  const saved = saveUpload(req.file, 'image');
  const photos = (auth.space.photos ??= {});
  const previous = photos[auth.member];
  if (previous && previous.file !== saved.filename) {
    deleteUpload(previous.file);
  }
  photos[auth.member] = {
    file: saved.filename,
    mime: saved.mime,
    updatedAt: new Date().toISOString(),
  };
  saveDb();
  notifyPartner(auth.space, auth.member, {
    title: `${auth.space.members[auth.member].name} added a photo`,
    body: 'Open Kimmie to see it on Our day.',
    url: '/#home',
    tag: `photo-${auth.member}`,
  });
  res.json(serializeSpace(auth.space, auth.member));
});

app.get('/api/space/photos/:member', requireAuth, (req, res) => {
  const auth = getAuth(res);
  const member = req.params.member;
  if (!isMemberId(member)) {
    throw new HttpError(404, 'That photo could not be found.');
  }
  const photo = auth.space.photos?.[member];
  if (!photo) {
    throw new HttpError(404, 'That photo has not been added yet.');
  }
  sendUpload(res, photo.file, photo.mime);
});

app.delete('/api/space/photos/:member', requireAuth, (req, res) => {
  const auth = getAuth(res);
  if (req.params.member !== auth.member) {
    throw new HttpError(403, 'You can only remove your own photo.');
  }
  const photo = auth.space.photos?.[auth.member];
  if (photo) {
    deleteUpload(photo.file);
    delete auth.space.photos?.[auth.member];
  }
  saveDb();
  res.json(serializeSpace(auth.space, auth.member));
});

app.post('/api/space/signatures/:member', requireAuth, upload.single('image'), (req, res) => {
  const auth = getAuth(res);
  if (req.params.member !== auth.member) {
    throw new HttpError(403, 'You can only sign your own signature.');
  }
  if (!req.file) {
    throw new HttpError(400, 'Draw your signature first.');
  }
  if (baseMime(req.file.mimetype) !== 'image/png') {
    throw new HttpError(400, 'Signature images need to be PNG.');
  }
  const saved = saveUpload(req.file, 'image');
  const signatures = (auth.space.signatures ??= {});
  const previous = signatures[auth.member];
  if (previous && previous.file !== saved.filename) {
    deleteUpload(previous.file);
  }
  signatures[auth.member] = {
    file: saved.filename,
    mime: saved.mime,
    updatedAt: new Date().toISOString(),
  };
  saveDb();
  notifyPartner(auth.space, auth.member, {
    title: `${auth.space.members[auth.member].name} added their signature`,
    body: 'Open Kimmie to download it.',
    url: '/#signatures',
    tag: `signature-${auth.member}`,
  });
  res.json(serializeSpace(auth.space, auth.member));
});

app.get('/api/space/signatures/:member', requireAuth, (req, res) => {
  const auth = getAuth(res);
  const member = req.params.member;
  if (!isMemberId(member)) {
    throw new HttpError(404, 'That signature could not be found.');
  }
  const signature = auth.space.signatures?.[member];
  if (!signature) {
    throw new HttpError(404, 'That signature has not been added yet.');
  }
  const filePath = path.join(UPLOAD_DIR, signature.file);
  if (!fs.existsSync(filePath)) {
    throw new HttpError(404, 'That signature is no longer available.');
  }
  const headers: Record<string, string> = {
    'Content-Type': signature.mime,
    'Cache-Control': 'private, max-age=3600',
  };
  if (req.query.download === '1') {
    const name = auth.space.members[member].name;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || member;
    headers['Content-Disposition'] = `attachment; filename="${slug}-signature.png"`;
  }
  res.sendFile(filePath, { headers });
});

app.delete('/api/space/signatures/:member', requireAuth, (req, res) => {
  const auth = getAuth(res);
  if (req.params.member !== auth.member) {
    throw new HttpError(403, 'You can only remove your own signature.');
  }
  const signature = auth.space.signatures?.[auth.member];
  if (signature) {
    deleteUpload(signature.file);
    delete auth.space.signatures?.[auth.member];
  }
  saveDb();
  res.json(serializeSpace(auth.space, auth.member));
});

/** Private plan page: only served to a valid member token, never as a public static file. */
function sendPlanPage(_req: Request, res: Response): void {
  const planPath = path.join(DIST_DIR, 'plan.html');
  if (!fs.existsSync(planPath)) {
    throw new HttpError(404, 'The plan page is not available in this build.');
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
  );
  res.sendFile(planPath);
}

app.get('/api/plan', requireAuth, sendPlanPage);
app.get('/plan.html', requireAuth, sendPlanPage);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'That API route does not exist.' });
});

if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(
    express.static(DIST_DIR, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(DIST_DIR, 'index.html'));
      return;
    }
    next();
  });
}

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String((error as { code?: unknown }).code ?? '');
    if (code.startsWith('LIMIT_')) {
      res.status(413).json({ error: 'That file is too large. Keep uploads under 8 MB.' });
      return;
    }
  }
  console.error(error);
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
});

const demoCleanupTimer = setInterval(pruneDemoSpaces, 30 * 60 * 1000);
demoCleanupTimer.unref();

app.listen(PORT, HOST, () => {
  console.log(`Kimmie server listening on http://${HOST}:${PORT}`);
});
