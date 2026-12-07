import {useCallback, useEffect, useMemo, useState} from 'react';
import {MapPin, Search, ShieldOff} from 'lucide-react';
import type {AdminOverviewResponse, LoginAttempt, RiskLevel, Role} from '../types.ts';
import {
  apiFetch,
  formatCoords,
  formatDateTime,
  formatDuration,
  formatPlace,
  formatTimeShort,
  setStoredSessionToken,
} from '../utils/format.ts';
import {DocumentsPanel} from './DocumentsPanel.tsx';
import {LocationMap, type MapMarkerPoint} from './LocationMap.tsx';
import {EmptyBox, Panel, ResultIndicator, RiskIndicator, TopBar} from './SharedUI.tsx';

type AdminTab = 'overview' | 'intel' | 'decoy' | 'sessions' | 'documents';
type MapFilter = 'all' | 'admin' | 'student' | 'high';

const TABS: Array<{id: AdminTab; label: string}> = [
  {id: 'overview', label: 'Overview'},
  {id: 'intel', label: 'Threat Intel'},
  {id: 'decoy', label: 'Decoy Layer'},
  {id: 'sessions', label: 'Sessions'},
  {id: 'documents', label: 'Documents'},
];

function AttemptsTable({attempts}: {attempts: LoginAttempt[]}) {
  if (attempts.length === 0) {
    return <EmptyBox>No login attempts recorded yet.</EmptyBox>;
  }

  return (
    <div className="overflow-x-auto rounded-md border border-[#FFF0DC]/10">
      <table className="w-full min-w-[60rem] text-left text-sm">
        <thead className="border-b border-[#FFF0DC]/10 bg-[#1D1A17] text-xs text-[#A89F91]">
          <tr>
            <th className="px-3.5 py-2.5 font-medium whitespace-nowrap">Time</th>
            <th className="px-3.5 py-2.5 font-medium whitespace-nowrap">Username used</th>
            <th className="px-3.5 py-2.5 font-medium whitespace-nowrap">Portal</th>
            <th className="px-3.5 py-2.5 font-medium whitespace-nowrap">Result</th>
            <th className="px-3.5 py-2.5 font-medium whitespace-nowrap">IP address</th>
            <th className="px-3.5 py-2.5 font-medium whitespace-nowrap">Captured location</th>
            <th className="px-3.5 py-2.5 font-medium whitespace-nowrap">Risk</th>
            <th className="px-3.5 py-2.5 font-medium whitespace-nowrap text-right">Attack chance</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#FFF0DC]/10">
          {attempts.map((att) => (
            <tr key={att.id} className="hover:bg-[#FFF0DC]/[0.02]">
              <td className="px-3.5 py-2.5 whitespace-nowrap text-xs text-[#D6CFC5]">
                {formatDateTime(att.at)}
              </td>
              <td className="px-3.5 py-2.5 align-top">
                <span className="font-medium text-[#F5EFE6] break-all">{att.usernameTried}</span>
                {!att.knownAccount ? (
                  <span className="block text-xs text-[#A89F91]">no such account</span>
                ) : null}
              </td>
              <td className="px-3.5 py-2.5 font-mono text-xs text-[#D6CFC5]">{att.portal}</td>
              <td className="px-3.5 py-2.5">
                <ResultIndicator result={att.result} />
              </td>
              <td className="px-3.5 py-2.5 font-mono text-xs text-[#D6CFC5]">{att.ip}</td>
              <td className="px-3.5 py-2.5 text-xs">
                <div className="text-[#F5EFE6]">{formatPlace(att.city, att.country)}</div>
                {att.latitude !== null && att.longitude !== null ? (
                  <div className="font-mono text-[11px] text-[#EAB308]">
                    {formatCoords(att.latitude, att.longitude)} · {att.locationSource.toUpperCase()}
                  </div>
                ) : null}
              </td>
              <td className="px-3.5 py-2.5">
                <RiskIndicator level={att.riskLevel} score={att.riskScore} />
              </td>
              <td className="px-3.5 py-2.5 text-right font-mono text-xs text-[#A89F91]">
                {att.attackProbability === null
                  ? 'learning'
                  : `${Math.round(att.attackProbability * 100)}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminDashboard({
  userName,
  hasMapsKey,
  quotaExceeded,
  onLoggedOut,
}: {
  userName: string;
  hasMapsKey: boolean;
  quotaExceeded: boolean;
  onLoggedOut: () => void;
}) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mapFilter, setMapFilter] = useState<MapFilter>('all');
  const [decoySearch, setDecoySearch] = useState('');
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [error, setError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/overview');
      if (!res.ok) {
        setError(true);
        return;
      }
      const json = (await res.json()) as AdminOverviewResponse;
      setData(json);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    const timer = setInterval(() => {
      void loadOverview();
    }, 15_000);
    return () => clearInterval(timer);
  }, [loadOverview]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await apiFetch('/api/logout', {method: 'POST'});
    } finally {
      setStoredSessionToken(null);
      onLoggedOut();
    }
  }

  async function handleUnblock(type: 'username' | 'ip', key: string) {
    await apiFetch('/api/admin/unblock', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({type, key}),
    });
    await loadOverview();
  }

  const derived = useMemo(() => {
    if (!data) {
      return {
        ips: [],
        users: [],
        allMapPoints: [] as MapMarkerPoint[],
      };
    }

    const byIp: Record<string, LoginAttempt[]> = {};
    for (const att of data.attempts) {
      if (!byIp[att.ip]) byIp[att.ip] = [];
      byIp[att.ip].push(att);
    }

    const ips = Object.entries(byIp)
      .map(([ip, list]) => {
        const latest = list[0];
        const failures = list.filter((a) => a.result !== 'success').length;
        const maxScore = Math.max(...list.map((a) => a.riskScore));
        const probs = list.flatMap((a) => (a.attackProbability === null ? [] : [a.attackProbability]));
        const probability = probs.length > 0 ? Math.max(...probs) : null;
        const geoMatch = list.find((a) => a.latitude !== null && a.longitude !== null);
        const level: RiskLevel = maxScore >= 65 ? 'high' : maxScore >= 35 ? 'medium' : 'low';
        const prediction =
          maxScore >= 65 || (probability !== null && probability >= 0.65)
            ? 'Likely attacker'
            : maxScore >= 35 || failures > 0
              ? 'Suspicious'
              : 'Likely genuine';
        return {
          ip,
          attempts: list.length,
          failures,
          usernames: [...new Set(list.map((a) => a.usernameTried))],
          portals: [...new Set(list.map((a) => a.portal))] as Role[],
          lastSeen: latest?.at ?? null,
          city: geoMatch?.city ?? latest?.city ?? null,
          country: geoMatch?.country ?? latest?.country ?? null,
          latitude: geoMatch?.latitude ?? null,
          longitude: geoMatch?.longitude ?? null,
          maxScore,
          level,
          prediction,
        };
      })
      .sort((a, b) => b.maxScore - a.maxScore || b.attempts - a.attempts);

    const byUser: Record<string, LoginAttempt[]> = {};
    for (const att of data.attempts) {
      const k = att.usernameNorm || att.usernameTried;
      if (!byUser[k]) byUser[k] = [];
      byUser[k].push(att);
    }

    const users = Object.entries(byUser)
      .map(([usernameNorm, list]) => {
        const highest = list.reduce((best, cur) => (cur.riskScore > best.riskScore ? cur : best), list[0]);
        return {
          usernameNorm,
          name: list[0]?.usernameTried ?? usernameNorm,
          known: list.some((a) => a.knownAccount),
          failed: list.filter((a) => a.result === 'failed').length,
          blocked: list.filter((a) => a.result === 'blocked').length,
          success: list.filter((a) => a.result === 'success').length,
          ips: new Set(list.map((a) => a.ip)).size,
          maxScore: highest.riskScore,
          level: highest.riskLevel,
          lastAt: list[0]?.at ?? null,
        };
      })
      .sort((a, b) => b.maxScore - a.maxScore);

    // Build combined markers for all sessions and IP attempts with coordinates
    const points: MapMarkerPoint[] = [];
    const coordSeenCounts: Record<string, number> = {};

    const addOffsetPoint = (baseLat: number, baseLng: number, pt: Omit<MapMarkerPoint, 'lat' | 'lng'>) => {
      const coordKey = `${baseLat.toFixed(4)},${baseLng.toFixed(4)}`;
      const idx = coordSeenCounts[coordKey] ?? 0;
      coordSeenCounts[coordKey] = idx + 1;
      const angle = idx * 1.1;
      const radius = idx === 0 ? 0 : 0.0005 * Math.ceil(idx / 4);
      points.push({
        ...pt,
        lat: baseLat + Math.sin(angle) * radius,
        lng: baseLng + Math.cos(angle) * radius,
      });
    };

    for (const sess of data.sessions) {
      if (sess.latitude !== null && sess.longitude !== null) {
        addOffsetPoint(sess.latitude, sess.longitude, {
          key: `sess-${sess.id}`,
          title: `${sess.displayName} (${sess.role})`,
          subtitle: `${formatPlace(sess.city, sess.country)} · ${sess.endedAt ? 'Ended session' : 'Active session'}`,
          lines: [
            `IP: ${sess.ip} · ${sess.locationSource.toUpperCase()}`,
            `Login: ${formatDateTime(sess.startedAt)}`,
            `Risk ${sess.riskScore}${sess.watched ? ' · Under watch' : ''}`,
          ],
          level: sess.riskLevel,
          role: sess.role,
        });
      }
    }

    // Also include failed/blocked attempt pins
    for (const ipRow of ips) {
      if (ipRow.latitude !== null && ipRow.longitude !== null && ipRow.failures > 0) {
        addOffsetPoint(ipRow.latitude, ipRow.longitude, {
          key: `ip-${ipRow.ip}`,
          title: `${ipRow.ip} — ${formatPlace(ipRow.city, ipRow.country)}`,
          subtitle: ipRow.prediction,
          lines: [
            `${ipRow.attempts} attempts (${ipRow.failures} failed/blocked)`,
            `Usernames: ${ipRow.usernames.slice(0, 4).join(', ')}`,
            `Max Risk ${ipRow.maxScore}`,
          ],
          level: ipRow.level,
          count: ipRow.attempts,
        });
      }
    }

    return {ips, users, allMapPoints: points};
  }, [data]);

  const filteredMapPoints = useMemo(() => {
    if (mapFilter === 'all') return derived.allMapPoints;
    if (mapFilter === 'admin') return derived.allMapPoints.filter((p) => p.role === 'admin');
    if (mapFilter === 'student') return derived.allMapPoints.filter((p) => p.role === 'student');
    return derived.allMapPoints.filter((p) => p.level === 'high');
  }, [derived.allMapPoints, mapFilter]);

  const blockedUserEntries = data ? Object.entries(data.blockedUsernames) : [];
  const blockedIpEntries = data ? Object.entries(data.blockedIps) : [];
  const maxModelWeight = data
    ? Math.max(...data.model.weights.map((w) => Math.abs(w.weight)), 0.01)
    : 1;

  const filteredDecoy = useMemo(() => {
    if (!data) return [];
    const q = decoySearch.trim().toLowerCase();
    return data.decoy.filter(
      (row) =>
        !q ||
        row.name.toLowerCase().includes(q) ||
        row.sapId.toLowerCase().includes(q) ||
        row.team.toLowerCase().includes(q),
    );
  }, [data, decoySearch]);

  return (
    <div className="min-h-screen bg-[#181614] text-[#F5EFE6]">
      <TopBar
        userName={userName}
        role="admin"
        navItems={TABS}
        activeTab={tab}
        onSelectTab={(id) => setTab(id as AdminTab)}
        onLogout={() => void handleLogout()}
        loggingOut={loggingOut}
      />

      <main className="mx-auto grid max-w-7xl gap-5 px-4 py-6 sm:px-6">
        {error ? <EmptyBox>Could not load the console. Please log in again.</EmptyBox> : null}
        {!data && !error ? <EmptyBox>Loading the console…</EmptyBox> : null}

        {data && tab === 'overview' ? (
          <>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                {label: 'Login attempts', value: data.totals.attempts, tone: 'text-[#F5EFE6]'},
                {label: 'Failed', value: data.totals.failed, tone: 'text-[#FBBF24]'},
                {label: 'Blocked', value: data.totals.blocked, tone: 'text-[#F87171]'},
                {label: 'Successful', value: data.totals.success, tone: 'text-[#4ADE80]'},
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-lg border border-[#FFF0DC]/10 bg-[#221F1C] p-5"
                >
                  <p className="text-xs text-[#A89F91]">{stat.label}</p>
                  <p className={`mt-1.5 font-mono text-3xl font-bold tabular-nums ${stat.tone}`}>
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>

            <Panel
              title="Blocked right now"
              hint="More than 5 failed tries blocks a username or IP address for 15 minutes"
            >
              {blockedUserEntries.length + blockedIpEntries.length === 0 ? (
                <EmptyBox>Nothing is blocked at the moment.</EmptyBox>
              ) : (
                <ul className="divide-y divide-[#FFF0DC]/10">
                  {blockedUserEntries.map(([uname, until]) => (
                    <li
                      key={`u-${uname}`}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0"
                    >
                      <span className="font-mono text-xs text-[#F87171]">
                        username “{uname}” blocked until {formatTimeShort(until)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleUnblock('username', uname)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#FFF0DC]/15 bg-[#181614] px-3 py-1 text-xs text-[#F5EFE6] hover:bg-[#2C2824]"
                      >
                        <ShieldOff className="size-3.5" />
                        Unblock
                      </button>
                    </li>
                  ))}
                  {blockedIpEntries.map(([ipAddr, until]) => (
                    <li
                      key={`i-${ipAddr}`}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0"
                    >
                      <span className="font-mono text-xs text-[#F87171]">
                        IP {ipAddr} blocked until {formatTimeShort(until)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleUnblock('ip', ipAddr)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#FFF0DC]/15 bg-[#181614] px-3 py-1 text-xs text-[#F5EFE6] hover:bg-[#2C2824]"
                      >
                        <ShieldOff className="size-3.5" />
                        Unblock
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel
              title="Where logins & attempts come from"
              hint="Plots every captured student and admin login location; click any pin for details"
              action={
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#A89F91]">
                  <MapPin className="size-3.5 text-[#EAB308]" />
                  {derived.allMapPoints.length} mapped{' '}
                  {derived.allMapPoints.length === 1 ? 'location' : 'locations'}
                </span>
              }
            >
              <LocationMap
                points={derived.allMapPoints}
                heightClass="h-80"
                hasMapsKey={hasMapsKey}
                quotaExceeded={quotaExceeded}
              />
            </Panel>

            <Panel title="Latest attempts" hint="Most recent student and admin sign-in activity">
              <AttemptsTable attempts={data.attempts.slice(0, 10)} />
            </Panel>
          </>
        ) : null}

        {data && tab === 'intel' ? (
          <>
            <Panel
              title="Live Login & Attacker Map"
              hint="Gold pins mark admin sessions; green/amber/red pins show student & risk levels"
              action={
                <div className="flex items-center gap-1 rounded-md border border-[#FFF0DC]/10 bg-[#181614] p-1 text-xs">
                  {(
                    [
                      {id: 'all', label: 'All'},
                      {id: 'admin', label: 'Admins'},
                      {id: 'student', label: 'Students'},
                      {id: 'high', label: 'High Risk'},
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMapFilter(f.id)}
                      className={`cursor-pointer rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                        mapFilter === f.id
                          ? 'bg-[#EAB308] text-[#181614]'
                          : 'text-[#A89F91] hover:text-[#F5EFE6]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              }
            >
              <LocationMap
                points={filteredMapPoints}
                heightClass="h-96"
                emptyMessage="No matching login locations recorded yet."
                hasMapsKey={hasMapsKey}
                quotaExceeded={quotaExceeded}
              />
            </Panel>

            <Panel title="By IP address" hint="Aggregated risk score and prediction per source IP">
              {derived.ips.length === 0 ? (
                <EmptyBox>No login attempts recorded yet.</EmptyBox>
              ) : (
                <div className="overflow-x-auto rounded-md border border-[#FFF0DC]/10">
                  <table className="w-full min-w-[60rem] text-left text-sm">
                    <thead className="border-b border-[#FFF0DC]/10 bg-[#1D1A17] text-xs text-[#A89F91]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-medium">IP address</th>
                        <th className="px-3.5 py-2.5 font-medium">Location</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">Attempts</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">Not successful</th>
                        <th className="px-3.5 py-2.5 font-medium">Usernames used</th>
                        <th className="px-3.5 py-2.5 font-medium">Last seen</th>
                        <th className="px-3.5 py-2.5 font-medium">Risk</th>
                        <th className="px-3.5 py-2.5 font-medium">Prediction</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#FFF0DC]/10">
                      {derived.ips.map((row) => (
                        <tr key={row.ip}>
                          <td className="px-3.5 py-2.5 font-mono text-xs">
                            <span>{row.ip}</span>
                            {data.blockedIps[row.ip] ? (
                              <span className="block text-[#F87171]">blocked</span>
                            ) : null}
                          </td>
                          <td className="px-3.5 py-2.5 text-xs">
                            <div>{formatPlace(row.city, row.country)}</div>
                            {row.latitude !== null && row.longitude !== null ? (
                              <div className="font-mono text-[11px] text-[#EAB308]">
                                {formatCoords(row.latitude, row.longitude)}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-xs">{row.attempts}</td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-xs">{row.failures}</td>
                          <td className="px-3.5 py-2.5 text-xs break-all">
                            {row.usernames.slice(0, 6).join(', ')}
                            {row.usernames.length > 6 ? ` +${row.usernames.length - 6}` : ''}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap text-xs text-[#A89F91]">
                            {formatDateTime(row.lastSeen)}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <RiskIndicator level={row.level} score={row.maxScore} />
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-xs text-[#D6CFC5]">
                            {row.prediction}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <Panel
              title="Risk model signals"
              hint={
                data.model.ready
                  ? `Models active · ${data.model.samples} attempts in training set`
                  : `Still learning · ${data.model.samples} of 20 attempts recorded`
              }
            >
              <p className="text-sm text-[#A89F91]">
                {data.model.ready
                  ? 'An isolation forest flags unusual attempts and a logistic regression predicts attack probability.'
                  : 'The models switch on after 20 real attempts that include both successful and failed logins. Until then each attempt is scored with fixed rules on the same signals.'}
              </p>
              <ul className="mt-4 grid gap-3">
                {data.model.weights.map((w) => (
                  <li key={w.label}>
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-[#F5EFE6]">{w.label}</span>
                      <span className="font-mono text-[#A89F91]">
                        {w.weight >= 0 ? `+${w.weight.toFixed(2)}` : w.weight.toFixed(2)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#181614]">
                      <div
                        className={`h-full rounded-full ${
                          w.weight >= 0 ? 'bg-[#EF4444]' : 'bg-[#22C55E]'
                        }`}
                        style={{width: `${(Math.abs(w.weight) / maxModelWeight) * 100}%`}}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Risk by account" hint="Usernames that were tried, highest risk first">
              {derived.users.length === 0 ? (
                <EmptyBox>No login attempts recorded yet.</EmptyBox>
              ) : (
                <div className="overflow-x-auto rounded-md border border-[#FFF0DC]/10">
                  <table className="w-full min-w-[48rem] text-left text-sm">
                    <thead className="border-b border-[#FFF0DC]/10 bg-[#1D1A17] text-xs text-[#A89F91]">
                      <tr>
                        <th className="px-3.5 py-2.5 font-medium">Username used</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">Failed</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">Blocked</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">Successful</th>
                        <th className="px-3.5 py-2.5 font-medium text-right">IPs</th>
                        <th className="px-3.5 py-2.5 font-medium">Last attempt</th>
                        <th className="px-3.5 py-2.5 font-medium">Risk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#FFF0DC]/10">
                      {derived.users.map((u) => (
                        <tr key={u.usernameNorm}>
                          <td className="px-3.5 py-2.5">
                            <span className="font-medium text-[#F5EFE6]">{u.name}</span>
                            {!u.known ? (
                              <span className="block text-xs text-[#A89F91]">no such account</span>
                            ) : null}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-xs">{u.failed}</td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-xs">{u.blocked}</td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-xs">{u.success}</td>
                          <td className="px-3.5 py-2.5 text-right font-mono text-xs">{u.ips}</td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap text-xs text-[#A89F91]">
                            {formatDateTime(u.lastAt)}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <RiskIndicator level={u.level} score={u.maxScore} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>

            <Panel title="Every login attempt" hint="Newest first, latest 500">
              <AttemptsTable attempts={data.attempts} />
            </Panel>
          </>
        ) : null}

        {data && tab === 'decoy' ? (
          <Panel
            title="Decoy layer accounts"
            hint={`${data.decoy.length} rows from the registration sheet, with login attempts per account`}
            action={
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-[#A89F91]" />
                <input
                  type="search"
                  aria-label="Search by name or SAP ID"
                  placeholder="Search name or ID"
                  value={decoySearch}
                  onChange={(e) => setDecoySearch(e.target.value)}
                  className="h-9 w-48 rounded-md border border-[#FFF0DC]/15 bg-[#181614] pr-3 pl-8 text-xs text-[#F5EFE6] placeholder:text-[#78716C] focus-visible:outline-2 focus-visible:outline-[#EAB308] sm:w-56"
                />
              </div>
            }
          >
            {filteredDecoy.length === 0 ? (
              <EmptyBox>No account matches that search.</EmptyBox>
            ) : (
              <div className="overflow-x-auto rounded-md border border-[#FFF0DC]/10">
                <table className="w-full min-w-[52rem] text-left text-sm">
                  <thead className="border-b border-[#FFF0DC]/10 bg-[#1D1A17] text-xs text-[#A89F91]">
                    <tr>
                      <th className="px-3.5 py-2.5 font-medium">No.</th>
                      <th className="px-3.5 py-2.5 font-medium">Account name</th>
                      <th className="px-3.5 py-2.5 font-medium">SAP ID</th>
                      <th className="px-3.5 py-2.5 font-medium">Team</th>
                      <th className="px-3.5 py-2.5 font-medium text-right">Failed</th>
                      <th className="px-3.5 py-2.5 font-medium text-right">Blocked</th>
                      <th className="px-3.5 py-2.5 font-medium text-right">Successful</th>
                      <th className="px-3.5 py-2.5 font-medium">Last attempt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FFF0DC]/10">
                    {filteredDecoy.map((row) => (
                      <tr key={row.usernameNorm}>
                        <td className="px-3.5 py-2.5 font-mono text-xs text-[#A89F91]">
                          {row.slNo}
                        </td>
                        <td className="px-3.5 py-2.5">
                          <span className="font-medium text-[#F5EFE6]">{row.name}</span>
                          {data.blockedUsernames[row.usernameNorm] ? (
                            <span className="block text-xs text-[#F87171]">blocked now</span>
                          ) : null}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-xs text-[#D6CFC5]">
                          {row.sapId}
                        </td>
                        <td className="px-3.5 py-2.5 text-xs text-[#D6CFC5]">{row.team}</td>
                        <td
                          className={`px-3.5 py-2.5 text-right font-mono text-xs ${
                            row.failed > 0 ? 'text-[#FBBF24]' : 'text-[#A89F91]'
                          }`}
                        >
                          {row.failed}
                        </td>
                        <td
                          className={`px-3.5 py-2.5 text-right font-mono text-xs ${
                            row.blocked > 0 ? 'text-[#F87171]' : 'text-[#A89F91]'
                          }`}
                        >
                          {row.blocked}
                        </td>
                        <td
                          className={`px-3.5 py-2.5 text-right font-mono text-xs ${
                            row.success > 0 ? 'text-[#4ADE80]' : 'text-[#A89F91]'
                          }`}
                        >
                          {row.success}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap text-xs text-[#A89F91]">
                          {formatDateTime(row.lastAttempt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        ) : null}

        {data && tab === 'sessions' ? (
          <Panel
            title="Sessions"
            hint="Records every student and admin session with captured sign-in coordinates"
          >
            {data.sessions.length === 0 ? (
              <EmptyBox>No sessions yet.</EmptyBox>
            ) : (
              <ul className="divide-y divide-[#FFF0DC]/10">
                {data.sessions.map((sess) => {
                  const accessEvents = data.documentAccess.filter((d) => d.sessionId === sess.id);
                  const endOrSeen = sess.endedAt ?? sess.lastSeenAt;
                  return (
                    <li key={sess.id} className="py-4 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-semibold text-[#F5EFE6]">{sess.displayName}</span>
                          <span className="text-[#A89F91]">·</span>
                          <span className="font-mono text-xs text-[#EAB308]">{sess.role}</span>
                          {sess.current ? (
                            <>
                              <span className="text-[#A89F91]">·</span>
                              <span className="font-mono text-xs text-[#4ADE80]">you</span>
                            </>
                          ) : null}
                          <span className="text-[#A89F91]">·</span>
                          <span className="font-mono text-xs text-[#A89F91]">
                            {sess.endedAt ? 'logged out' : 'active'}
                          </span>
                          {sess.watched ? (
                            <>
                              <span className="text-[#A89F91]">·</span>
                              <span className="font-mono text-xs text-[#F87171]">under watch</span>
                            </>
                          ) : null}
                        </div>
                        <RiskIndicator level={sess.riskLevel} score={sess.riskScore} />
                      </div>

                      <dl className="mt-3 grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <dt className="text-[#A89F91]">Logged in</dt>
                          <dd className="mt-0.5 text-[#F5EFE6]">{formatDateTime(sess.startedAt)}</dd>
                        </div>
                        <div>
                          <dt className="text-[#A89F91]">
                            {sess.endedAt ? 'Logged out' : 'Last active'}
                          </dt>
                          <dd className="mt-0.5 text-[#F5EFE6]">{formatDateTime(endOrSeen)}</dd>
                        </div>
                        <div>
                          <dt className="text-[#A89F91]">Time in session</dt>
                          <dd className="mt-0.5 font-mono text-[#F5EFE6]">
                            {formatDuration(sess.startedAt, endOrSeen)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#A89F91]">Captured location & IP</dt>
                          <dd className="mt-0.5 text-[#F5EFE6]">
                            <div>
                              <span className="font-mono">{sess.ip}</span> ·{' '}
                              {formatPlace(sess.city, sess.country)}
                            </div>
                            {sess.latitude !== null && sess.longitude !== null ? (
                              <div className="font-mono text-[11px] text-[#EAB308]">
                                {formatCoords(sess.latitude, sess.longitude)} (
                                {sess.locationSource.toUpperCase()})
                              </div>
                            ) : null}
                          </dd>
                        </div>
                      </dl>

                      {sess.priorFailedAttempts > 0 ? (
                        <p className="mt-2 text-xs text-[#A89F91]">
                          {sess.priorFailedAttempts} failed or blocked{' '}
                          {sess.priorFailedAttempts === 1 ? 'try' : 'tries'} on “{sess.usernameNorm}”
                          came before this login.
                        </p>
                      ) : null}

                      {sess.watched && accessEvents.length > 0 ? (
                        <div className="mt-3 border-t border-[#FFF0DC]/10 pt-2.5 text-xs text-[#A89F91]">
                          Document activity:{' '}
                          {accessEvents
                            .map((ev) => `${ev.action} ${ev.fileName} (${formatDateTime(ev.at)})`)
                            .join(' · ')}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        ) : null}

        {data && tab === 'documents' ? (
          <DocumentsPanel
            documents={data.documents}
            canDeleteAll={true}
            hint="Files you upload here are shared with every student"
            onChanged={() => void loadOverview()}
          />
        ) : null}
      </main>
    </div>
  );
}
