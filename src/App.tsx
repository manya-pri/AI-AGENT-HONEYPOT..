import {useEffect, useState} from 'react';
import {APIProvider} from '@vis.gl/react-google-maps';
import {AdminDashboard} from './components/AdminDashboard.tsx';
import {LoginView} from './components/LoginView.tsx';
import {StudentDashboard} from './components/StudentDashboard.tsx';
import {useGeolocation} from './hooks/useGeolocation.ts';
import type {Role, UserSession} from './types.ts';
import {apiFetch, setStoredSessionToken} from './utils/format.ts';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

export default function App() {
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [authState, setAuthState] = useState<{
    loading: boolean;
    role: Role | null;
    name: string;
  }>({
    loading: true,
    role: null,
    name: '',
  });

  const geo = useGeolocation();

  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch('/api/me');
        if (res.ok && active) {
          const data = (await res.json()) as {session: UserSession | null};
          if (data.session) {
            setAuthState({
              loading: false,
              role: data.session.role,
              name: data.session.displayName,
            });
            return;
          }
        }
      } catch {
        // Not signed in
      }
      if (active) {
        setAuthState({loading: false, role: null, name: ''});
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const hasMapsKey = MAPS_API_KEY.trim().length > 0;

  const content = (
    <div className="min-h-screen bg-[#181614] text-[#F5EFE6]">
      {quotaExceeded ? (
        <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-900 shadow-sm md:text-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-amber-950 underline hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      ) : null}

      {authState.loading ? (
        <div className="flex min-h-screen items-center justify-center text-sm text-[#A89F91]">
          Loading HoneyTrap…
        </div>
      ) : authState.role === 'admin' ? (
        <AdminDashboard
          userName={authState.name || 'shalini kv'}
          hasMapsKey={hasMapsKey}
          quotaExceeded={quotaExceeded}
          onLoggedOut={() => setAuthState({loading: false, role: null, name: ''})}
        />
      ) : authState.role === 'student' ? (
        <StudentDashboard
          hasMapsKey={hasMapsKey}
          quotaExceeded={quotaExceeded}
          onLoggedOut={() => setAuthState({loading: false, role: null, name: ''})}
        />
      ) : (
        <LoginView
          location={geo.location}
          geoStatus={geo.status}
          geoErrorNote={geo.errorNote}
          consentEnabled={geo.consentEnabled}
          onToggleConsent={geo.setConsentEnabled}
          onRefreshLocation={geo.captureLocation}
          hasMapsKey={hasMapsKey}
          quotaExceeded={quotaExceeded}
          onAuthenticated={async (role) => {
            try {
              const meRes = await apiFetch('/api/me');
              const meData = (await meRes.json()) as {session: UserSession | null};
              setAuthState({
                loading: false,
                role,
                name: meData.session?.displayName ?? (role === 'admin' ? 'shalini kv' : 'manyashree mk'),
              });
            } catch {
              setStoredSessionToken(null);
              setAuthState({loading: false, role, name: ''});
            }
          }}
        />
      )}
    </div>
  );

  if (hasMapsKey) {
    return (
      <APIProvider apiKey={MAPS_API_KEY} libraries={['marker']} language="en">
        {content}
      </APIProvider>
    );
  }

  return content;
}
