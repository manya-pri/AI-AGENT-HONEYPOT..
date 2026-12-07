import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import express, {type NextFunction, type Request, type Response} from 'express';
import {createServer as createViteServer} from 'vite';
import type {
  AdminOverviewResponse,
  AttemptResult,
  DecoyAccountRow,
  DocumentAccessEvent,
  DocumentItem,
  GeoLocationData,
  LocationSource,
  LoginAttempt,
  RiskLevel,
  Role,
  StudentOverviewResponse,
  UserSession,
} from './src/types.ts';

dotenv.config();

const PORT = 3000;
const BLOCK_THRESHOLD = 5;
const BLOCK_DURATION_MS = 15 * 60 * 1000;
const DATA_FILE = path.resolve(process.cwd(), '.honeytrap-state.json');

interface AccountRecord {
  slNo: number;
  name: string;
  usernameNorm: string;
  password: string;
  role: Role;
  sapId: string;
  team: string;
  project: string;
}

interface StoredDocument {
  id: string;
  fileName: string;
  sizeBytes: number;
  mimeType: string | null;
  ownerNorm: string;
  ownerName: string;
  ownerRole: Role;
  createdAt: string;
  contentBase64: string;
}

interface PersistedState {
  attempts: LoginAttempt[];
  sessions: UserSession[];
  blockedUsernames: Record<string, string>;
  blockedIps: Record<string, string>;
  documents: StoredDocument[];
  documentAccess: DocumentAccessEvent[];
}

const ACCOUNTS: AccountRecord[] = [
  {
    slNo: 1,
    name: 'manyashree mk',
    usernameNorm: 'manyashree mk',
    password: '123456789',
    role: 'student',
    sapId: '500112041',
    team: 'Sentinel Core',
    project: 'Decoy Door Sentinel — Intrusion & Location Telemetry',
  },
  {
    slNo: 2,
    name: 'aarav sharma',
    usernameNorm: 'aarav sharma',
    password: '123456789',
    role: 'student',
    sapId: '500112042',
    team: 'Sentinel Core',
    project: 'Anomaly Scoring & Logistic Risk Classifier',
  },
  {
    slNo: 3,
    name: 'diya nair',
    usernameNorm: 'diya nair',
    password: '123456789',
    role: 'student',
    sapId: '500112043',
    team: 'Perimeter Mesh',
    project: 'Credential Stuffing Trap & Rate Limiter',
  },
  {
    slNo: 4,
    name: 'rohan desai',
    usernameNorm: 'rohan desai',
    password: '123456789',
    role: 'student',
    sapId: '500112044',
    team: 'Perimeter Mesh',
    project: 'Session Fingerprinting & Watchlist',
  },
  {
    slNo: 5,
    name: 'ananya rao',
    usernameNorm: 'ananya rao',
    password: '123456789',
    role: 'student',
    sapId: '500112045',
    team: 'HoneyNet Ops',
    project: 'Reverse Geo-Telemetry & Map Clustering',
  },
  {
    slNo: 6,
    name: 'karthik menon',
    usernameNorm: 'karthik menon',
    password: '123456789',
    role: 'student',
    sapId: '500112046',
    team: 'HoneyNet Ops',
    project: 'Document Canary Token Monitoring',
  },
  {
    slNo: 0,
    name: 'shalini kv',
    usernameNorm: 'shalini kv',
    password: 'SHAMITHA',
    role: 'admin',
    sapId: 'ADMIN-01',
    team: 'Security Operations',
    project: 'HoneyTrap Admin Console',
  },
];

function createDefaultDocuments(): StoredDocument[] {
  const briefText =
    'HoneyTrap Decoy Layer Protocol\n\nAll authentication events on both Student and Admin portals capture timestamp, IP address, and client geolocation for threat scoring.\n';
  const syllabusText =
    'Project Guidelines — Decoy Door Sentinel\n\n1. Monitor failed login bursts (>5 tries triggers 15-minute cooldown).\n2. Review session geolocation pins in Admin Threat Intel.\n';
  return [
    {
      id: 'doc-protocol-1',
      fileName: 'HoneyTrap_Security_Brief.txt',
      sizeBytes: Buffer.byteLength(briefText, 'utf8'),
      mimeType: 'text/plain',
      ownerNorm: 'shalini kv',
      ownerName: 'shalini kv',
      ownerRole: 'admin',
      createdAt: new Date(Date.now() - 86400_000).toISOString(),
      contentBase64: Buffer.from(briefText, 'utf8').toString('base64'),
    },
    {
      id: 'doc-guidelines-2',
      fileName: 'Sentinel_Project_Guidelines.txt',
      sizeBytes: Buffer.byteLength(syllabusText, 'utf8'),
      mimeType: 'text/plain',
      ownerNorm: 'shalini kv',
      ownerName: 'shalini kv',
      ownerRole: 'admin',
      createdAt: new Date(Date.now() - 43200_000).toISOString(),
      contentBase64: Buffer.from(syllabusText, 'utf8').toString('base64'),
    },
  ];
}

function loadState(): PersistedState {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) as PersistedState;
      return {
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        blockedUsernames: parsed.blockedUsernames ?? {},
        blockedIps: parsed.blockedIps ?? {},
        documents:
          Array.isArray(parsed.documents) && parsed.documents.length > 0
            ? parsed.documents
            : createDefaultDocuments(),
        documentAccess: Array.isArray(parsed.documentAccess) ? parsed.documentAccess : [],
      };
    }
  } catch (err) {
    console.error('Failed to read persisted HoneyTrap state:', err);
  }
  return {
    attempts: [],
    sessions: [],
    blockedUsernames: {},
    blockedIps: {},
    documents: createDefaultDocuments(),
    documentAccess: [],
  };
}

let state: PersistedState = loadState();

function saveState(): void {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist HoneyTrap state:', err);
  }
}

function normalizeUsername(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ');
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim().length > 0) {
    return xff.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim().length > 0) {
    return realIp.trim();
  }
  const addr = req.socket.remoteAddress || '127.0.0.1';
  return addr.replace(/^::ffff:/, '');
}

function isPrivateOrLocalIp(ip: string): boolean {
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip.startsWith('10.') ||
    ip.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
  );
}

async function resolveIpGeolocation(ip: string): Promise<GeoLocationData> {
  try {
    const targetUrl = isPrivateOrLocalIp(ip)
      ? 'https://ipapi.co/json/'
      : `https://ipapi.co/${encodeURIComponent(ip)}/json/`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(targetUrl, {
      signal: controller.signal,
      headers: {'User-Agent': 'HoneyTrap-Sentinel/1.0'},
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        latitude?: number;
        longitude?: number;
        city?: string;
        region?: string;
        country_name?: string;
        error?: boolean;
      };
      if (!data.error && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        const city = data.city || data.region || null;
        const country = data.country_name || null;
        return {
          latitude: data.latitude,
          longitude: data.longitude,
          accuracy: 5000,
          city,
          country,
          formattedAddress: [city, country].filter(Boolean).join(', ') || null,
          source: 'ip',
        };
      }
    }
  } catch {
    // Fall through to unavailable
  }
  return {
    latitude: null,
    longitude: null,
    accuracy: null,
    city: null,
    country: null,
    formattedAddress: null,
    source: 'unavailable',
  };
}

function extractCityCountryFromAddressComponents(
  components: Array<{longText?: string; shortText?: string; types?: string[]}> | undefined,
): {city: string | null; country: string | null} {
  if (!components || !Array.isArray(components)) {
    return {city: null, country: null};
  }
  let city: string | null = null;
  let country: string | null = null;
  for (const comp of components) {
    const types = comp.types ?? [];
    if (!city && (types.includes('locality') || types.includes('administrative_area_level_2'))) {
      city = comp.longText ?? comp.shortText ?? null;
    }
    if (!country && types.includes('country')) {
      country = comp.longText ?? comp.shortText ?? null;
    }
  }
  return {city, country};
}

async function reverseGeocodeServer(
  lat: number,
  lng: number,
): Promise<{
  city: string | null;
  country: string | null;
  formattedAddress: string | null;
  quotaExceeded: boolean;
}> {
  const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY;
  let quotaExceeded = false;

  if (apiKey) {
    try {
      const url = new URL('https://geocode.googleapis.com/v4/geocode/location');
      url.searchParams.append('location.latitude', String(lat));
      url.searchParams.append('location.longitude', String(lng));
      url.searchParams.append('languageCode', 'en');

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.addressComponents',
          'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        },
      });

      if (response.status === 429) {
        quotaExceeded = true;
      } else {
        const payload = (await response.json()) as {
          error?: {status?: string};
          results?: Array<{
            formattedAddress?: string;
            addressComponents?: Array<{longText?: string; shortText?: string; types?: string[]}>;
          }>;
        };
        if (payload.error?.status === 'RESOURCE_EXHAUSTED') {
          quotaExceeded = true;
        } else if (response.ok && payload.results && payload.results.length > 0) {
          const top = payload.results[0];
          const {city, country} = extractCityCountryFromAddressComponents(top.addressComponents);
          return {
            city,
            country,
            formattedAddress: top.formattedAddress ?? null,
            quotaExceeded: false,
          };
        }
      }
    } catch {
      // Fall through to OpenStreetMap Nominatim backup
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
      {
        signal: controller.signal,
        headers: {'User-Agent': 'HoneyTrap-Sentinel/1.0'},
      },
    );
    clearTimeout(timer);
    if (nomRes.ok) {
      const nom = (await nomRes.json()) as {
        display_name?: string;
        address?: {
          city?: string;
          town?: string;
          village?: string;
          state_district?: string;
          state?: string;
          country?: string;
        };
      };
      const city =
        nom.address?.city ||
        nom.address?.town ||
        nom.address?.village ||
        nom.address?.state_district ||
        nom.address?.state ||
        null;
      const country = nom.address?.country || null;
      return {
        city,
        country,
        formattedAddress: nom.display_name ?? null,
        quotaExceeded,
      };
    }
  } catch {
    // Ignore backup error
  }

  return {city: null, country: null, formattedAddress: null, quotaExceeded};
}

function pruneExpiredBlocks(): void {
  const now = Date.now();
  let changed = false;
  for (const [key, until] of Object.entries(state.blockedUsernames)) {
    if (Date.parse(until) <= now) {
      delete state.blockedUsernames[key];
      changed = true;
    }
  }
  for (const [key, until] of Object.entries(state.blockedIps)) {
    if (Date.parse(until) <= now) {
      delete state.blockedIps[key];
      changed = true;
    }
  }
  if (changed) saveState();
}

function computeRiskScore(params: {
  result: AttemptResult;
  knownAccount: boolean;
  priorFailuresForUser: number;
  priorFailuresForIp: number;
  portalMismatch: boolean;
  locationSource: LocationSource;
}): {riskScore: number; riskLevel: RiskLevel; attackProbability: number | null} {
  let score = 8;
  if (!params.knownAccount) score += 28;
  if (params.portalMismatch) score += 18;
  if (params.result === 'failed') score += 22;
  if (params.result === 'blocked') score += 45;
  score += Math.min(30, params.priorFailuresForUser * 7);
  score += Math.min(20, params.priorFailuresForIp * 5);
  if (params.locationSource === 'unavailable') score += 10;

  const clamped = Math.max(4, Math.min(99, score));
  const riskLevel: RiskLevel = clamped >= 65 ? 'high' : clamped >= 35 ? 'medium' : 'low';

  const hasEnoughSamples =
    state.attempts.length >= 20 &&
    state.attempts.some((a) => a.result === 'success') &&
    state.attempts.some((a) => a.result !== 'success');

  const attackProbability = hasEnoughSamples
    ? Number((1 / (1 + Math.exp(-(clamped - 50) / 14))).toFixed(2))
    : null;

  return {riskScore: clamped, riskLevel, attackProbability};
}

function parseSessionToken(req: Request): string | null {
  const headerToken = req.headers['x-session-token'];
  if (typeof headerToken === 'string' && headerToken.trim().length > 0) {
    return headerToken.trim();
  }
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ht_session') {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

function requireSession(role?: Role) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = parseSessionToken(req);
    if (!token) {
      res.status(401).json({error: 'Not authenticated'});
      return;
    }
    const session = state.sessions.find((s) => s.id === token && !s.endedAt);
    if (!session) {
      res.status(401).json({error: 'Session expired'});
      return;
    }
    if (role && session.role !== role) {
      res.status(403).json({error: 'Forbidden'});
      return;
    }
    session.lastSeenAt = new Date().toISOString();
    (req as Request & {activeSession?: UserSession}).activeSession = session;
    next();
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '10mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  app.get('/api/reverse-geocode', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({error: 'Invalid coordinates'});
      return;
    }
    const result = await reverseGeocodeServer(lat, lng);
    res.json(result);
  });

  app.get('/api/ip-location', async (req, res) => {
    const ip = getClientIp(req);
    const loc = await resolveIpGeolocation(ip);
    res.json({ip, ...loc});
  });

  app.get('/api/me', (req, res) => {
    const token = parseSessionToken(req);
    if (!token) {
      res.json({session: null});
      return;
    }
    const session = state.sessions.find((s) => s.id === token && !s.endedAt);
    if (!session) {
      res.json({session: null});
      return;
    }
    res.json({session});
  });

  app.post('/api/login', async (req, res) => {
    pruneExpiredBlocks();

    const body = req.body as {
      username?: string;
      password?: string;
      portal?: Role;
      location?: Partial<GeoLocationData>;
    };

    const rawUsername = String(body.username ?? '').trim();
    const password = String(body.password ?? '');
    const portal: Role = body.portal === 'admin' ? 'admin' : 'student';
    const usernameNorm = normalizeUsername(rawUsername);
    const ip = getClientIp(req);

    // Resolve geolocation: prefer client GPS coordinates, otherwise IP fallback
    let geo: GeoLocationData = {
      latitude:
        typeof body.location?.latitude === 'number' && Number.isFinite(body.location.latitude)
          ? body.location.latitude
          : null,
      longitude:
        typeof body.location?.longitude === 'number' && Number.isFinite(body.location.longitude)
          ? body.location.longitude
          : null,
      accuracy:
        typeof body.location?.accuracy === 'number' && Number.isFinite(body.location.accuracy)
          ? body.location.accuracy
          : null,
      city: typeof body.location?.city === 'string' ? body.location.city : null,
      country: typeof body.location?.country === 'string' ? body.location.country : null,
      formattedAddress:
        typeof body.location?.formattedAddress === 'string' ? body.location.formattedAddress : null,
      source:
        body.location?.source === 'gps' || body.location?.source === 'ip'
          ? body.location.source
          : 'unavailable',
    };

    if (geo.latitude !== null && geo.longitude !== null && (!geo.city || !geo.country)) {
      const rev = await reverseGeocodeServer(geo.latitude, geo.longitude);
      geo.city = geo.city ?? rev.city;
      geo.country = geo.country ?? rev.country;
      geo.formattedAddress = geo.formattedAddress ?? rev.formattedAddress;
    } else if (geo.latitude === null || geo.longitude === null) {
      geo = await resolveIpGeolocation(ip);
    }

    const account = ACCOUNTS.find((a) => a.usernameNorm === usernameNorm);
    const knownAccount = Boolean(account);
    const portalMismatch = Boolean(account && account.role !== portal);

    const recentWindowMs = BLOCK_DURATION_MS;
    const cutoff = Date.now() - recentWindowMs;
    const priorFailuresForUser = state.attempts.filter(
      (a) =>
        a.usernameNorm === usernameNorm &&
        a.result !== 'success' &&
        Date.parse(a.at) >= cutoff,
    ).length;
    const priorFailuresForIp = state.attempts.filter(
      (a) => a.ip === ip && a.result !== 'success' && Date.parse(a.at) >= cutoff,
    ).length;

    const userBlockedUntil = state.blockedUsernames[usernameNorm];
    const ipBlockedUntil = state.blockedIps[ip];

    if (userBlockedUntil || ipBlockedUntil) {
      const blockedUntil = userBlockedUntil || ipBlockedUntil;
      const risk = computeRiskScore({
        result: 'blocked',
        knownAccount,
        priorFailuresForUser,
        priorFailuresForIp,
        portalMismatch,
        locationSource: geo.source,
      });

      const attempt: LoginAttempt = {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        usernameTried: rawUsername || '(empty)',
        usernameNorm,
        knownAccount,
        portal,
        result: 'blocked',
        ip,
        latitude: geo.latitude,
        longitude: geo.longitude,
        accuracy: geo.accuracy,
        city: geo.city,
        country: geo.country,
        formattedAddress: geo.formattedAddress,
        locationSource: geo.source,
        riskScore: risk.riskScore,
        riskLevel: risk.riskLevel,
        attackProbability: risk.attackProbability,
      };
      state.attempts.unshift(attempt);
      if (state.attempts.length > 500) state.attempts.length = 500;
      saveState();

      res.json({
        ok: false,
        blocked: true,
        blockedUntil,
        attemptsLeft: 0,
        location: geo,
      });
      return;
    }

    const validCredentials =
      Boolean(account) && account!.role === portal && account!.password === password;

    if (!validCredentials) {
      const nextFailures = priorFailuresForUser + 1;
      const nextIpFailures = priorFailuresForIp + 1;
      let blockedUntil: string | null = null;

      if (nextFailures > BLOCK_THRESHOLD || nextIpFailures > BLOCK_THRESHOLD) {
        blockedUntil = new Date(Date.now() + BLOCK_DURATION_MS).toISOString();
        if (nextFailures > BLOCK_THRESHOLD && usernameNorm) {
          state.blockedUsernames[usernameNorm] = blockedUntil;
        }
        if (nextIpFailures > BLOCK_THRESHOLD) {
          state.blockedIps[ip] = blockedUntil;
        }
      }

      const result: AttemptResult = blockedUntil ? 'blocked' : 'failed';
      const risk = computeRiskScore({
        result,
        knownAccount,
        priorFailuresForUser,
        priorFailuresForIp,
        portalMismatch,
        locationSource: geo.source,
      });

      const attempt: LoginAttempt = {
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        usernameTried: rawUsername || '(empty)',
        usernameNorm,
        knownAccount,
        portal,
        result,
        ip,
        latitude: geo.latitude,
        longitude: geo.longitude,
        accuracy: geo.accuracy,
        city: geo.city,
        country: geo.country,
        formattedAddress: geo.formattedAddress,
        locationSource: geo.source,
        riskScore: risk.riskScore,
        riskLevel: risk.riskLevel,
        attackProbability: risk.attackProbability,
      };
      state.attempts.unshift(attempt);
      if (state.attempts.length > 500) state.attempts.length = 500;
      saveState();

      res.json({
        ok: false,
        blocked: Boolean(blockedUntil),
        blockedUntil,
        attemptsLeft: blockedUntil ? 0 : Math.max(0, BLOCK_THRESHOLD + 1 - nextFailures),
        location: geo,
      });
      return;
    }

    const risk = computeRiskScore({
      result: 'success',
      knownAccount: true,
      priorFailuresForUser,
      priorFailuresForIp,
      portalMismatch: false,
      locationSource: geo.source,
    });

    const nowIso = new Date().toISOString();
    const attempt: LoginAttempt = {
      id: crypto.randomUUID(),
      at: nowIso,
      usernameTried: account!.name,
      usernameNorm: account!.usernameNorm,
      knownAccount: true,
      portal,
      result: 'success',
      ip,
      latitude: geo.latitude,
      longitude: geo.longitude,
      accuracy: geo.accuracy,
      city: geo.city,
      country: geo.country,
      formattedAddress: geo.formattedAddress,
      locationSource: geo.source,
      riskScore: risk.riskScore,
      riskLevel: risk.riskLevel,
      attackProbability: risk.attackProbability,
    };
    state.attempts.unshift(attempt);
    if (state.attempts.length > 500) state.attempts.length = 500;

    const sessionId = crypto.randomUUID();
    const watched = priorFailuresForUser > BLOCK_THRESHOLD || risk.riskScore >= 65;
    const session: UserSession = {
      id: sessionId,
      usernameNorm: account!.usernameNorm,
      displayName: account!.name,
      role: account!.role,
      startedAt: nowIso,
      lastSeenAt: nowIso,
      endedAt: null,
      ip,
      latitude: geo.latitude,
      longitude: geo.longitude,
      accuracy: geo.accuracy,
      city: geo.city,
      country: geo.country,
      formattedAddress: geo.formattedAddress,
      locationSource: geo.source,
      watched,
      riskScore: risk.riskScore,
      riskLevel: risk.riskLevel,
      priorFailedAttempts: priorFailuresForUser,
    };
    state.sessions.unshift(session);
    saveState();

    res.cookie('ht_session', sessionId, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 24 * 60 * 60 * 1000,
    });

    res.json({
      ok: true,
      role: account!.role,
      name: account!.name,
      token: sessionId,
      session,
      location: geo,
    });
  });

  app.post('/api/logout', (req, res) => {
    const token = parseSessionToken(req);
    if (token) {
      const session = state.sessions.find((s) => s.id === token && !s.endedAt);
      if (session) {
        session.endedAt = new Date().toISOString();
        saveState();
      }
    }
    res.clearCookie('ht_session', {path: '/'});
    res.json({ok: true});
  });

  app.get('/api/student/overview', requireSession('student'), (req, res) => {
    const session = (req as Request & {activeSession: UserSession}).activeSession;
    const account = ACCOUNTS.find((a) => a.usernameNorm === session.usernameNorm);

    const priorSuccesses = state.sessions.filter(
      (s) => s.usernameNorm === session.usernameNorm && s.id !== session.id,
    );
    const previousLoginAt = priorSuccesses[0]?.startedAt ?? null;

    const sinceLastLogin = state.attempts.filter((a) => {
      if (a.usernameNorm !== session.usernameNorm || a.result === 'success') return false;
      if (!previousLoginAt) return true;
      return Date.parse(a.at) >= Date.parse(previousLoginAt);
    });

    const documents: DocumentItem[] = state.documents
      .filter((d) => d.ownerRole === 'admin' || d.ownerNorm === session.usernameNorm)
      .map((d) => ({
        id: d.id,
        fileName: d.fileName,
        sizeBytes: d.sizeBytes,
        mimeType: d.mimeType,
        ownerName: d.ownerName,
        ownerRole: d.ownerRole,
        createdAt: d.createdAt,
        mine: d.ownerNorm === session.usernameNorm,
      }));

    const payload: StudentOverviewResponse = {
      name: session.displayName,
      usernameNorm: session.usernameNorm,
      riskScore: session.riskScore,
      riskLevel: session.riskLevel,
      watched: session.watched,
      previousLoginAt,
      sinceLastLogin,
      session: {...session, current: true},
      records: account
        ? [{team: account.team, sapId: account.sapId, project: account.project}]
        : [],
      documents,
    };

    res.json(payload);
  });

  app.get('/api/admin/overview', requireSession('admin'), (req, res) => {
    pruneExpiredBlocks();
    const session = (req as Request & {activeSession: UserSession}).activeSession;

    const totals = {
      attempts: state.attempts.length,
      failed: state.attempts.filter((a) => a.result === 'failed').length,
      blocked: state.attempts.filter((a) => a.result === 'blocked').length,
      success: state.attempts.filter((a) => a.result === 'success').length,
    };

    const decoy: DecoyAccountRow[] = ACCOUNTS.filter((a) => a.role === 'student').map((a) => {
      const userAttempts = state.attempts.filter((att) => att.usernameNorm === a.usernameNorm);
      return {
        slNo: a.slNo,
        name: a.name,
        usernameNorm: a.usernameNorm,
        sapId: a.sapId,
        team: a.team,
        project: a.project,
        failed: userAttempts.filter((att) => att.result === 'failed').length,
        blocked: userAttempts.filter((att) => att.result === 'blocked').length,
        success: userAttempts.filter((att) => att.result === 'success').length,
        lastAttempt: userAttempts[0]?.at ?? null,
      };
    });

    const hasEnoughSamples =
      state.attempts.length >= 20 && totals.success > 0 && totals.failed + totals.blocked > 0;

    const documents: DocumentItem[] = state.documents.map((d) => ({
      id: d.id,
      fileName: d.fileName,
      sizeBytes: d.sizeBytes,
      mimeType: d.mimeType,
      ownerName: d.ownerName,
      ownerRole: d.ownerRole,
      createdAt: d.createdAt,
      mine: d.ownerNorm === session.usernameNorm,
    }));

    const payload: AdminOverviewResponse = {
      totals,
      blockedUsernames: state.blockedUsernames,
      blockedIps: state.blockedIps,
      attempts: state.attempts,
      sessions: state.sessions.map((s) => ({
        ...s,
        current: s.id === session.id,
      })),
      documentAccess: state.documentAccess,
      decoy,
      documents,
      model: {
        ready: hasEnoughSamples,
        samples: state.attempts.length,
        weights: [
          {label: 'Burst failed tries on username', weight: 1.42},
          {label: 'Unknown account enumeration', weight: 1.18},
          {label: 'Portal role mismatch', weight: 0.94},
          {label: 'Missing / masked client geolocation', weight: 0.61},
          {label: 'Known clean login location', weight: -0.88},
        ],
      },
    };

    res.json(payload);
  });

  app.post('/api/admin/unblock', requireSession('admin'), (req, res) => {
    const {type, key} = req.body as {type?: 'username' | 'ip'; key?: string};
    if (type === 'username' && key) {
      delete state.blockedUsernames[key];
      saveState();
    } else if (type === 'ip' && key) {
      delete state.blockedIps[key];
      saveState();
    }
    res.json({ok: true});
  });

  app.post('/api/documents', requireSession(), (req, res) => {
    const session = (req as Request & {activeSession: UserSession}).activeSession;
    const {fileName, sizeBytes, mimeType, contentBase64} = req.body as {
      fileName?: string;
      sizeBytes?: number;
      mimeType?: string | null;
      contentBase64?: string;
    };

    if (!fileName || typeof contentBase64 !== 'string') {
      res.status(400).json({error: 'Invalid document payload'});
      return;
    }

    const doc: StoredDocument = {
      id: crypto.randomUUID(),
      fileName: fileName.slice(0, 160),
      sizeBytes: typeof sizeBytes === 'number' ? sizeBytes : Buffer.byteLength(contentBase64, 'base64'),
      mimeType: mimeType ?? null,
      ownerNorm: session.usernameNorm,
      ownerName: session.displayName,
      ownerRole: session.role,
      createdAt: new Date().toISOString(),
      contentBase64,
    };

    state.documents.unshift(doc);
    if (session.watched) {
      state.documentAccess.unshift({
        id: crypto.randomUUID(),
        sessionId: session.id,
        action: 'upload',
        fileName: doc.fileName,
        at: new Date().toISOString(),
      });
    }
    saveState();

    res.json({ok: true, id: doc.id});
  });

  app.get('/api/documents/:id/download', requireSession(), (req, res) => {
    const session = (req as Request & {activeSession: UserSession}).activeSession;
    const doc = state.documents.find((d) => d.id === req.params.id);
    if (!doc) {
      res.status(404).json({error: 'Not found'});
      return;
    }
    if (
      session.role !== 'admin' &&
      doc.ownerRole !== 'admin' &&
      doc.ownerNorm !== session.usernameNorm
    ) {
      res.status(403).json({error: 'Forbidden'});
      return;
    }

    if (session.watched) {
      state.documentAccess.unshift({
        id: crypto.randomUUID(),
        sessionId: session.id,
        action: 'view',
        fileName: doc.fileName,
        at: new Date().toISOString(),
      });
      saveState();
    }

    const buf = Buffer.from(doc.contentBase64, 'base64');
    res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${doc.fileName.replace(/"/g, '')}"`);
    res.send(buf);
  });

  app.delete('/api/documents/:id', requireSession(), (req, res) => {
    const session = (req as Request & {activeSession: UserSession}).activeSession;
    const idx = state.documents.findIndex((d) => d.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({error: 'Not found'});
      return;
    }
    const doc = state.documents[idx];
    if (session.role !== 'admin' && doc.ownerNorm !== session.usernameNorm) {
      res.status(403).json({error: 'Forbidden'});
      return;
    }
    state.documents.splice(idx, 1);
    if (session.watched) {
      state.documentAccess.unshift({
        id: crypto.randomUUID(),
        sessionId: session.id,
        action: 'delete',
        fileName: doc.fileName,
        at: new Date().toISOString(),
      });
    }
    saveState();
    res.json({ok: true});
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HoneyTrap server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
