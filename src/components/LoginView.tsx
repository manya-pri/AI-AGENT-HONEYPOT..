import {type FormEvent, useMemo, useState} from 'react';
import {
  GraduationCap,
  LocateFixed,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {GeoStatus} from '../hooks/useGeolocation.ts';
import type {GeoLocationData, Role} from '../types.ts';
import {apiFetch, formatCoords, formatPlace, formatTimeShort, setStoredSessionToken} from '../utils/format.ts';
import {LocationMap, type MapMarkerPoint} from './LocationMap.tsx';
import {HoneyTrapLogo} from './SharedUI.tsx';

interface LoginViewProps {
  location: GeoLocationData;
  geoStatus: GeoStatus;
  geoErrorNote: string | null;
  consentEnabled: boolean;
  onToggleConsent: (enabled: boolean) => void;
  onRefreshLocation: () => Promise<GeoLocationData>;
  hasMapsKey: boolean;
  quotaExceeded: boolean;
  onAuthenticated: (role: Role) => void;
}

export function LoginView({
  location,
  geoStatus,
  geoErrorNote,
  consentEnabled,
  onToggleConsent,
  onRefreshLocation,
  hasMapsKey,
  quotaExceeded,
  onAuthenticated,
}: LoginViewProps) {
  const [portal, setPortal] = useState<Role>('student');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [alert, setAlert] = useState<{text: string; blocked: boolean} | null>(null);

  const previewPoints = useMemo<MapMarkerPoint[]>(() => {
    if (location.latitude === null || location.longitude === null) return [];
    const placeLabel = formatPlace(location.city, location.country);
    return [
      {
        key: 'current-login-preview',
        lat: location.latitude,
        lng: location.longitude,
        title: `${portal === 'admin' ? 'Admin' : 'Student'} Sign-In Location`,
        subtitle: placeLabel,
        lines: [
          `Source: ${location.source === 'gps' ? 'Browser GPS' : 'Network IP'}`,
          location.accuracy ? `Accuracy: ±${location.accuracy} m` : 'Approximate region',
          username.trim() ? `Account: ${username.trim()}` : 'Ready to record on sign in',
        ],
        level: 'low',
        role: portal,
      },
    ];
  }, [location, portal, username]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setAlert(null);

    try {
      let currentLocation = location;
      if (
        consentEnabled &&
        (geoStatus === 'locating' ||
          currentLocation.latitude === null ||
          currentLocation.longitude === null)
      ) {
        currentLocation = await onRefreshLocation();
      }

      const res = await apiFetch('/api/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          username,
          password,
          portal,
          location: currentLocation,
        }),
      });

      const data = (await res.json()) as {
        ok: boolean;
        role?: Role;
        token?: string;
        blocked?: boolean;
        blockedUntil?: string;
        attemptsLeft?: number | null;
      };

      if (data.ok && data.role) {
        if (data.token) {
          setStoredSessionToken(data.token);
        }
        onAuthenticated(data.role);
        return;
      }

      setPassword('');
      if (data.blocked) {
        const untilText = data.blockedUntil
          ? ` Try again after ${formatTimeShort(data.blockedUntil)}.`
          : '';
        setAlert({
          text: `Too many failed attempts. Login is temporarily blocked.${untilText}`,
          blocked: true,
        });
      } else {
        const leftText =
          data.attemptsLeft === null || data.attemptsLeft === undefined
            ? ''
            : ` ${data.attemptsLeft} ${data.attemptsLeft === 1 ? 'try' : 'tries'} left before a temporary block.`;
        setAlert({
          text: `Wrong username or password.${leftText}`,
          blocked: false,
        });
      }
    } catch {
      setAlert({text: 'Something went wrong. Please try again.', blocked: false});
    } finally {
      setSubmitting(false);
    }
  }

  const placeText = formatPlace(location.city, location.country);

  return (
    <main className="honeycomb-bg grid min-h-screen lg:grid-cols-12">
      <section className="flex flex-col justify-between gap-8 px-6 py-10 lg:col-span-7 lg:px-14 lg:py-12">
        <div className="flex items-center gap-3">
          <HoneyTrapLogo className="size-9 text-[#EAB308]" />
          <span className="font-display text-2xl font-bold tracking-tight text-[#F5EFE6]">
            HoneyTrap
          </span>
        </div>

        <div className="max-w-xl">
          <p className="font-mono text-xs font-medium tracking-wide text-[#EAB308]">
            Decoy Login Sentinel
          </p>
          <h1 className="mt-2.5 font-display text-3xl leading-tight font-bold text-balance text-[#F5EFE6] sm:text-4xl lg:text-5xl">
            The decoy layer in front of your database.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[#A89F91]">
            Every login try for both student and admin portals is recorded with its live
            location, coordinates, IP address, and timestamp, then scored for risk.
          </p>

          <div className="mt-6 overflow-hidden rounded-lg border border-[#FFF0DC]/10 bg-[#221F1C]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FFF0DC]/10 px-4 py-3">
              <div className="flex items-center gap-2">
                <MapPin className="size-4 text-[#EAB308]" />
                <span className="text-sm font-semibold text-[#F5EFE6]">
                  Live Sign-In Location Map
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs">
                <span className="font-mono text-[#A89F91]">
                  {location.latitude !== null
                    ? `${placeText} · ${formatCoords(location.latitude, location.longitude)}`
                    : geoStatus === 'locating'
                      ? 'Fetching location…'
                      : 'Location paused'}
                </span>
                <button
                  type="button"
                  onClick={() => void onRefreshLocation()}
                  disabled={!consentEnabled || geoStatus === 'locating'}
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#FFF0DC]/15 bg-[#181614] px-2.5 py-1 text-xs text-[#F5EFE6] transition-colors hover:bg-[#2C2824] disabled:opacity-40"
                >
                  <RefreshCw className={`size-3 ${geoStatus === 'locating' ? 'animate-spin' : ''}`} />
                  {geoStatus === 'ip-fallback' ? 'Retry GPS' : 'Refresh'}
                </button>
              </div>
            </div>
            <LocationMap
              points={previewPoints}
              heightClass="h-60"
              emptyMessage={
                geoStatus === 'locating'
                  ? 'Fetching your current location…'
                  : 'Enable location capture to pin your sign-in coordinates on the map.'
              }
              hasMapsKey={hasMapsKey}
              quotaExceeded={quotaExceeded}
            />
          </div>
        </div>

        <ul className="grid gap-1.5 font-mono text-xs text-[#A89F91]">
          <li>More than 5 failed tries triggers a 15-minute block</li>
          <li>Both student and admin sign-in coordinates are captured and mapped</li>
          <li>Suspicious sessions are automatically placed under watch</li>
        </ul>
      </section>

      <section className="flex items-center justify-center px-6 pb-12 lg:col-span-5 lg:py-12 lg:pr-14">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-md rounded-lg border border-[#FFF0DC]/10 bg-[#221F1C] p-6 sm:p-7"
        >
          <h2 className="font-display text-2xl font-semibold text-[#F5EFE6]">Sign in</h2>
          <p className="mt-1 text-xs text-[#A89F91]">
            Select your portal and authenticate to start a monitored session.
          </p>

          <div
            role="tablist"
            aria-label="Account type"
            className="mt-5 grid grid-cols-2 gap-1 rounded-md border border-[#FFF0DC]/10 bg-[#181614] p-1"
          >
            {[
              {id: 'student' as const, label: 'Student', icon: GraduationCap},
              {id: 'admin' as const, label: 'Admin', icon: ShieldCheck},
            ].map((tab) => {
              const Icon = tab.icon;
              const active = portal === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setPortal(tab.id);
                    setAlert(null);
                  }}
                  className={`flex cursor-pointer items-center justify-center gap-2 rounded px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#EAB308] text-[#181614] font-semibold'
                      : 'text-[#A89F91] hover:text-[#F5EFE6]'
                  }`}
                >
                  <Icon className="size-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="mt-5 grid gap-4">
            <div className="grid gap-1.5">
              <label htmlFor="username" className="text-sm font-medium text-[#F5EFE6]">
                {portal === 'student' ? 'Your full name' : 'Admin username'}
              </label>
              <input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={portal === 'student' ? 'manyashree mk' : 'shalini kv'}
                autoComplete="username"
                maxLength={120}
                required
                className="h-10 w-full rounded-md border border-[#FFF0DC]/15 bg-[#181614] px-3 text-sm text-[#F5EFE6] placeholder:text-[#78716C] focus-visible:outline-2 focus-visible:outline-[#EAB308]"
              />
            </div>

            <div className="grid gap-1.5">
              <label htmlFor="password" className="text-sm font-medium text-[#F5EFE6]">
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                maxLength={200}
                required
                className="h-10 w-full rounded-md border border-[#FFF0DC]/15 bg-[#181614] px-3 text-sm text-[#F5EFE6] placeholder:text-[#78716C] focus-visible:outline-2 focus-visible:outline-[#EAB308]"
              />
            </div>
          </div>

          <div className="mt-4 rounded-md border border-[#FFF0DC]/10 bg-[#181614] px-3.5 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-medium text-[#F5EFE6]">
                <LocateFixed className="size-3.5 text-[#EAB308]" />
                Login Location Capture
              </span>
              <label className="flex cursor-pointer items-center gap-1.5 text-[#A89F91]">
                <input
                  type="checkbox"
                  checked={consentEnabled}
                  onChange={(e) => onToggleConsent(e.target.checked)}
                  className="accent-[#EAB308]"
                />
                <span>{consentEnabled ? 'Enabled' : 'Paused'}</span>
              </label>
            </div>
            <p className="mt-1 font-mono text-[11px] text-[#A89F91]">
              {geoStatus === 'locating'
                ? 'Acquiring coordinates…'
                : location.latitude !== null
                  ? `${placeText} · ${formatCoords(location.latitude, location.longitude)} (${location.source === 'gps' ? `GPS ±${location.accuracy ?? 0}m` : 'IP'})`
                  : geoErrorNote || 'Location unavailable'}
            </p>
            {geoErrorNote && location.latitude !== null ? (
              <p className="mt-0.5 text-[11px] text-[#A89F91]">{geoErrorNote}</p>
            ) : null}
          </div>

          {alert ? (
            <p
              role="alert"
              className={`mt-4 flex gap-2 rounded-md border px-3 py-2.5 text-xs ${
                alert.blocked
                  ? 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]'
                  : 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FDE68A]'
              }`}
            >
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              <span>{alert.text}</span>
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="mt-5 h-10 w-full cursor-pointer rounded-md bg-[#EAB308] px-4 text-sm font-semibold text-[#181614] transition-colors hover:bg-[#FACC15] disabled:opacity-50"
          >
            {submitting ? 'Checking credentials & location…' : `Sign in as ${portal}`}
          </button>

          <p className="mt-4 text-center text-xs text-[#A89F91]">
            This system is monitored. All login attempts and coordinates are logged.
          </p>
        </form>
      </section>
    </main>
  );
}
