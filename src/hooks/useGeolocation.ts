import {useCallback, useEffect, useRef, useState} from 'react';
import type {GeoLocationData} from '../types.ts';

export type GeoStatus = 'idle' | 'locating' | 'ready' | 'ip-fallback' | 'disabled' | 'unavailable';

interface UseGeolocationResult {
  location: GeoLocationData;
  status: GeoStatus;
  consentEnabled: boolean;
  setConsentEnabled: (enabled: boolean) => void;
  errorNote: string | null;
  captureLocation: () => Promise<GeoLocationData>;
}

const EMPTY_LOCATION: GeoLocationData = {
  latitude: null,
  longitude: null,
  accuracy: null,
  city: null,
  country: null,
  formattedAddress: null,
  source: 'unavailable',
};

export function useGeolocation(): UseGeolocationResult {
  const [consentEnabled, setConsentEnabledState] = useState(true);
  const [location, setLocation] = useState<GeoLocationData>(EMPTY_LOCATION);
  const [status, setStatus] = useState<GeoStatus>('idle');
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const inFlightRef = useRef<Promise<GeoLocationData> | null>(null);
  const consentRef = useRef(consentEnabled);
  consentRef.current = consentEnabled;

  const fetchIpFallback = useCallback(async (note: string | null): Promise<GeoLocationData> => {
    try {
      const res = await fetch('/api/ip-location');
      if (res.status === 429) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      if (res.ok) {
        const data = (await res.json()) as Partial<GeoLocationData>;
        if (typeof data.latitude === 'number' && typeof data.longitude === 'number') {
          const fallbackLoc: GeoLocationData = {
            latitude: data.latitude,
            longitude: data.longitude,
            accuracy: data.accuracy ?? 5000,
            city: data.city ?? null,
            country: data.country ?? null,
            formattedAddress: data.formattedAddress ?? null,
            source: 'ip',
          };
          setLocation(fallbackLoc);
          setStatus('ip-fallback');
          setErrorNote(note);
          return fallbackLoc;
        }
      }
    } catch {
      // Ignore network fallback failure
    }
    setLocation(EMPTY_LOCATION);
    setStatus('unavailable');
    setErrorNote(note ?? 'Location services unavailable in this browser.');
    return EMPTY_LOCATION;
  }, []);

  const captureLocation = useCallback(async (): Promise<GeoLocationData> => {
    if (!consentRef.current) {
      setStatus('disabled');
      setErrorNote('Location sharing paused by user.');
      return EMPTY_LOCATION;
    }

    if (inFlightRef.current) {
      return inFlightRef.current;
    }

    const promise = (async (): Promise<GeoLocationData> => {
      setStatus('locating');
      setErrorNote(null);

      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
        return fetchIpFallback('Browser GPS unavailable; using IP geolocation.');
      }

      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 5500,
            maximumAge: 30_000,
          });
        });

        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Math.round(pos.coords.accuracy);

        let city: string | null = null;
        let country: string | null = null;
        let formattedAddress: string | null = null;

        try {
          const revRes = await fetch(
            `/api/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
          );
          if (revRes.status === 429) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          } else if (revRes.ok) {
            const rev = (await revRes.json()) as {
              city?: string | null;
              country?: string | null;
              formattedAddress?: string | null;
              quotaExceeded?: boolean;
            };
            if (rev.quotaExceeded) {
              window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            }
            city = rev.city ?? null;
            country = rev.country ?? null;
            formattedAddress = rev.formattedAddress ?? null;
          }
        } catch {
          // Coordinates still captured even if reverse geocoding fails
        }

        const resolved: GeoLocationData = {
          latitude: lat,
          longitude: lng,
          accuracy,
          city,
          country,
          formattedAddress,
          source: 'gps',
        };
        setLocation(resolved);
        setStatus('ready');
        setErrorNote(null);
        return resolved;
      } catch (err) {
        const geoErr = err as GeolocationPositionError | undefined;
        const reason =
          geoErr?.code === 1
            ? 'GPS permission denied; fetched network IP location instead.'
            : 'GPS timed out; fetched network IP location instead.';
        return fetchIpFallback(reason);
      } finally {
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = promise;
    return promise;
  }, [fetchIpFallback]);

  const setConsentEnabled = useCallback(
    (enabled: boolean) => {
      consentRef.current = enabled;
      setConsentEnabledState(enabled);
      if (!enabled) {
        setLocation(EMPTY_LOCATION);
        setStatus('disabled');
        setErrorNote('Location sharing paused by user.');
      } else {
        void captureLocation();
      }
    },
    [captureLocation],
  );

  useEffect(() => {
    void captureLocation();
  }, [captureLocation]);

  return {
    location,
    status,
    consentEnabled,
    setConsentEnabled,
    errorNote,
    captureLocation,
  };
}
