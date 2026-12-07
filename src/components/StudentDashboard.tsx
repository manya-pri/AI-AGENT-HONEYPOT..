import {useCallback, useEffect, useMemo, useState} from 'react';
import {MapPin, ShieldAlert, ShieldCheck} from 'lucide-react';
import type {StudentOverviewResponse} from '../types.ts';
import {
  apiFetch,
  formatCoords,
  formatDateTime,
  formatPlace,
  setStoredSessionToken,
} from '../utils/format.ts';
import {DocumentsPanel} from './DocumentsPanel.tsx';
import {LocationMap, type MapMarkerPoint} from './LocationMap.tsx';
import {EmptyBox, Panel, ResultIndicator, RiskIndicator, TopBar} from './SharedUI.tsx';

export function StudentDashboard({
  hasMapsKey,
  quotaExceeded,
  onLoggedOut,
}: {
  hasMapsKey: boolean;
  quotaExceeded: boolean;
  onLoggedOut: () => void;
}) {
  const [data, setData] = useState<StudentOverviewResponse | null>(null);
  const [error, setError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch('/api/student/overview');
      if (!res.ok) {
        setError(true);
        return;
      }
      const json = (await res.json()) as StudentOverviewResponse;
      setData(json);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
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

  const mapPoints = useMemo<MapMarkerPoint[]>(() => {
    if (!data) return [];
    const pts: MapMarkerPoint[] = [];
    if (data.session.latitude !== null && data.session.longitude !== null) {
      pts.push({
        key: `session-${data.session.id}`,
        lat: data.session.latitude,
        lng: data.session.longitude,
        title: `${data.name} (Active Session)`,
        subtitle: formatPlace(data.session.city, data.session.country),
        lines: [
          `IP: ${data.session.ip}`,
          `Source: ${data.session.locationSource.toUpperCase()}`,
          `Started: ${formatDateTime(data.session.startedAt)}`,
        ],
        level: data.session.riskLevel,
        role: 'student',
      });
    }
    for (const att of data.sinceLastLogin) {
      if (att.latitude !== null && att.longitude !== null) {
        pts.push({
          key: `att-${att.id}`,
          lat: att.latitude,
          lng: att.longitude,
          title: `Failed try (${att.result})`,
          subtitle: formatPlace(att.city, att.country),
          lines: [`IP: ${att.ip}`, `Time: ${formatDateTime(att.at)}`, `Risk: ${att.riskScore}`],
          level: att.riskLevel,
          role: 'student',
        });
      }
    }
    return pts;
  }, [data]);

  return (
    <div className="min-h-screen bg-[#181614] text-[#F5EFE6]">
      <TopBar
        userName={data?.name ?? 'Student'}
        role="student"
        onLogout={() => void handleLogout()}
        loggingOut={loggingOut}
      />

      <main className="mx-auto grid max-w-6xl gap-5 px-4 py-6 sm:px-6">
        {error ? (
          <EmptyBox>Could not load your account. Please log in again.</EmptyBox>
        ) : null}

        {!data && !error ? (
          <EmptyBox>Loading your account…</EmptyBox>
        ) : null}

        {data ? (
          <>
            {data.sinceLastLogin.length > 0 ? (
              <section className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <ShieldAlert className="size-5 shrink-0 text-[#F87171]" />
                  <h1 className="font-display text-xl font-bold text-[#F5EFE6]">
                    Security alert for your account
                  </h1>
                  <RiskIndicator level={data.riskLevel} score={data.riskScore} />
                  {data.watched ? (
                    <span className="font-mono text-xs text-[#F87171]">· session under watch</span>
                  ) : null}
                </div>
                <p className="mt-2 text-sm text-[#D6CFC5]">
                  Someone tried to log in with your name {data.sinceLastLogin.length}{' '}
                  {data.sinceLastLogin.length === 1 ? 'time' : 'times'} and did not get in
                  {data.previousLoginAt
                    ? ` since your last login on ${formatDateTime(data.previousLoginAt)}`
                    : ''}
                  . The admin can see this report too.
                </p>

                <div className="mt-4 overflow-x-auto rounded-md border border-[#FFF0DC]/10 bg-[#221F1C]">
                  <table className="w-full min-w-[38rem] text-left text-sm">
                    <thead className="border-b border-[#FFF0DC]/10 bg-[#1D1A17] text-xs text-[#A89F91]">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Time</th>
                        <th className="px-4 py-2.5 font-medium">Result</th>
                        <th className="px-4 py-2.5 font-medium">IP address</th>
                        <th className="px-4 py-2.5 font-medium">Location</th>
                        <th className="px-4 py-2.5 font-medium">Risk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#FFF0DC]/10">
                      {data.sinceLastLogin.map((att) => (
                        <tr key={att.id}>
                          <td className="px-4 py-2.5 whitespace-nowrap text-xs">
                            {formatDateTime(att.at)}
                          </td>
                          <td className="px-4 py-2.5">
                            <ResultIndicator result={att.result} />
                          </td>
                          <td className="px-4 py-2.5 font-mono text-xs">{att.ip}</td>
                          <td className="px-4 py-2.5 text-xs">
                            <div>{formatPlace(att.city, att.country)}</div>
                            <div className="font-mono text-[11px] text-[#A89F91]">
                              {formatCoords(att.latitude, att.longitude)}
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <RiskIndicator level={att.riskLevel} score={att.riskScore} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : (
              <section className="flex flex-wrap items-center gap-3 rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/10 p-5">
                <ShieldCheck className="size-5 shrink-0 text-[#4ADE80]" />
                <div>
                  <h1 className="font-display text-lg font-bold text-[#F5EFE6]">
                    Your account looks safe
                  </h1>
                  <p className="text-sm text-[#D6CFC5]">
                    No failed login tries on your name since your last login.
                  </p>
                </div>
              </section>
            )}

            <div className="grid gap-5 lg:grid-cols-12 items-stretch">
              <Panel
                title="Your details"
                hint="From the registration sheet & active session"
                className="lg:col-span-5"
              >
                <dl className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-[#A89F91]">Name</dt>
                    <dd className="mt-0.5 text-sm font-semibold text-[#F5EFE6]">{data.name}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#A89F91]">Session started</dt>
                    <dd className="mt-0.5 font-mono text-xs text-[#F5EFE6]">
                      {formatDateTime(data.session.startedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#A89F91]">IP address</dt>
                    <dd className="mt-0.5 font-mono text-xs text-[#F5EFE6]">{data.session.ip}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#A89F91]">Captured location</dt>
                    <dd className="mt-0.5 text-xs text-[#F5EFE6]">
                      <div>{formatPlace(data.session.city, data.session.country)}</div>
                      <div className="font-mono text-[11px] text-[#EAB308]">
                        {formatCoords(data.session.latitude, data.session.longitude)} ·{' '}
                        {data.session.locationSource.toUpperCase()}
                      </div>
                    </dd>
                  </div>
                  {data.records.map((rec, idx) => (
                    <div key={idx} className="sm:col-span-2 border-t border-[#FFF0DC]/10 pt-3">
                      <dt className="text-xs text-[#A89F91]">
                        {rec.team ?? 'Team'} · SAP ID {rec.sapId ?? 'not listed'}
                      </dt>
                      <dd className="mt-0.5 text-sm text-[#F5EFE6]">
                        {rec.project ?? 'No project title listed'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Panel>

              <Panel
                title="Your sign-in location map"
                hint="Live coordinates captured when you logged in"
                action={
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#A89F91]">
                    <MapPin className="size-3.5 text-[#EAB308]" />
                    {formatPlace(data.session.city, data.session.country)}
                  </span>
                }
                className="lg:col-span-7"
              >
                <LocationMap
                  points={mapPoints}
                  heightClass="h-64"
                  emptyMessage="No GPS/IP coordinates captured for this session."
                  hasMapsKey={hasMapsKey}
                  quotaExceeded={quotaExceeded}
                />
              </Panel>
            </div>

            <DocumentsPanel
              documents={data.documents}
              canDeleteAll={false}
              hint="Your uploads and the files the admin shared"
              onChanged={() => void loadOverview()}
            />
          </>
        ) : null}
      </main>
    </div>
  );
}
