export type Role = 'student' | 'admin';
export type AttemptResult = 'success' | 'failed' | 'blocked';
export type RiskLevel = 'low' | 'medium' | 'high';
export type LocationSource = 'gps' | 'ip' | 'unavailable';

export interface GeoLocationData {
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  city: string | null;
  country: string | null;
  formattedAddress: string | null;
  source: LocationSource;
}

export interface LoginAttempt {
  id: string;
  at: string;
  usernameTried: string;
  usernameNorm: string;
  knownAccount: boolean;
  portal: Role;
  result: AttemptResult;
  ip: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  city: string | null;
  country: string | null;
  formattedAddress: string | null;
  locationSource: LocationSource;
  riskScore: number;
  riskLevel: RiskLevel;
  attackProbability: number | null;
}

export interface UserSession {
  id: string;
  usernameNorm: string;
  displayName: string;
  role: Role;
  startedAt: string;
  lastSeenAt: string;
  endedAt: string | null;
  ip: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  city: string | null;
  country: string | null;
  formattedAddress: string | null;
  locationSource: LocationSource;
  watched: boolean;
  riskScore: number;
  riskLevel: RiskLevel;
  priorFailedAttempts: number;
  current?: boolean;
}

export interface DocumentItem {
  id: string;
  fileName: string;
  sizeBytes: number;
  mimeType: string | null;
  ownerName: string;
  ownerRole: Role;
  createdAt: string;
  mine: boolean;
}

export interface DocumentAccessEvent {
  id: string;
  sessionId: string;
  action: 'view' | 'upload' | 'delete';
  fileName: string;
  at: string;
}

export interface DecoyAccountRow {
  slNo: number;
  name: string;
  usernameNorm: string;
  sapId: string;
  team: string;
  project: string;
  failed: number;
  blocked: number;
  success: number;
  lastAttempt: string | null;
}

export interface ModelWeight {
  label: string;
  weight: number;
}

export interface StudentOverviewResponse {
  name: string;
  usernameNorm: string;
  riskScore: number;
  riskLevel: RiskLevel;
  watched: boolean;
  previousLoginAt: string | null;
  sinceLastLogin: LoginAttempt[];
  session: UserSession;
  records: Array<{
    team: string | null;
    sapId: string | null;
    project: string | null;
  }>;
  documents: DocumentItem[];
}

export interface AdminOverviewResponse {
  totals: {
    attempts: number;
    failed: number;
    blocked: number;
    success: number;
  };
  blockedUsernames: Record<string, string>;
  blockedIps: Record<string, string>;
  attempts: LoginAttempt[];
  sessions: UserSession[];
  documentAccess: DocumentAccessEvent[];
  decoy: DecoyAccountRow[];
  documents: DocumentItem[];
  model: {
    ready: boolean;
    samples: number;
    weights: ModelWeight[];
  };
}
