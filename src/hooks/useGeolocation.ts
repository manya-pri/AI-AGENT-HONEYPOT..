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

function getBrowserPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

async function fetchWithTimeout(url: string, timeoutMs = 4000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {signal: controller.signal});
  } finally {
    clearTimeout(timer);
  }
}

async function reverseGeocodeClient(
  lat: number,
  lng: number,
): Promise<{city: string | null; country: string | null; formattedAddress: string | null}> {
  try {
    const revRes = await fetchWithTimeout(
      `/api/reverse-geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
      4000,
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
      if (rev.city || rev.country) {
        return {
          city: rev.city ?? null,
          country: rev.country ?? null,
          formattedAddress: rev.formattedAddress ?? null,
        };
      }
    }
  } catch {
    // Fall through to direct client-side reverse geocode backup
  }

  try {
    const bdcRes = await fetchWithTimeout(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`,
      4000,
    );
    if (bdcRes.ok) {
      const bdc = (await bdcRes.json()) as {
        city?: string;
        locality?: string;
        principalSubdivision?: string;
        countryName?: string;
      };
      const city = bdc.city || bdc.locality || bdc.principalSubdivision || null;
      const country = bdc.countryName || null;
      return {
        city,
        country,
        formattedAddress: [city, bdc.principalSubdivision, country].filter(Boolean).join(', ') || null,
      };
    }
  } catch {
    // Coordinates remain valid even if place name fails
  }

  return {city: null, country: null, formattedAddress: null};
}

export function useGeolocation(): UseGeolocationResult {
  const [consentEnabled, setConsentEnabledState] = useState(true);
  const [location, setLocation] = useState<GeoLocationData>(EMPTY_LOCATION);
  const [status, setStatus] = useState<GeoStatus>('idle');
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const inFlightRef = useRef<Promise<GeoLocationData> | null>(null);
  const consentRef = useRef(consentEnabled);
  consentRef.current = consentEnabled;

  const fetchIpFallback = useCallback(async (note: string | null): Promise<GeoLocationData> => {
    // 1. Direct browser-side IP geolocation (sees the real user IP, not Cloud Run server IP)
    try {
      const res = await fetchWithTimeout('https://ipwho.is/', 4000);
      if (res.ok) {
        const data = (await res.json()) as {
          success?: boolean;
          latitude?: number;
          longitude?: number;
          city?: string;
          region?: string;
          country?: string;
        };
        if (
          data.success !== false &&
          typeof data.latitude === 'number' &&
          typeof data.longitude === 'number'
        ) {
          const city = data.city || data.region || null;
          const country = data.country || null;
          const loc: GeoLocationData = {
            latitude: data.latitude,
            longitude: data.longitude,
            accuracy: 5000,
            city,
            country,
            formattedAddress: [city, country].filter(Boolean).join(', ') || null,
            source: 'ip',
          };
          setLocation(loc);
          setStatus('ip-fallback');
          setErrorNote(note);
          return loc;
        }
      }
    } catch {
      // Try next browser-side provider
    }

    try {
      const res = await fetchWithTimeout('https://get.geojs.io/v1/ip/geo.json', 4000);
      if (res.ok) {
        const data = (await res.json()) as {
          latitude?: string | number;
          longitude?: string | number;
          city?: string;
          region?: string;
          country?: string;
        };
        const lat = Number(data.latitude);
        const lng = Number(data.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          const city = data.city || data.region || null;
          const country = data.country || null;
          const loc: GeoLocationData = {
            latitude: lat,
            longitude: lng,
            accuracy: 5000,
            city,
            country,
            formattedAddress: [city, country].filter(Boolean).join(', ') || null,
            source: 'ip',
          };
          setLocation(loc);
          setStatus('ip-fallback');
          setErrorNote(note);
          return loc;
        }
      }
    } catch {
      // Fall through to server-side IP lookup
    }

    // 2. Server-side IP geolocation backup
    try {
      const res = await fetchWithTimeout('/api/ip-location', 4000);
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
        return fetchIpFallback('Browser GPS unavailable; fetched your network IP location.');
      }

      let pos: GeolocationPosition | null = null;
      let lastGeoError: GeolocationPositionError | null = null;

      try {
        pos = await getBrowserPosition({
          enableHighAccuracy: true,
          timeout: 4500,
          maximumAge: 30_000,
        });
      } catch (err) {
        lastGeoError = err as GeolocationPositionError;
        // If high-accuracy timed out or was unavailable (common on laptops), retry with Wi-Fi/network accuracy
        if (lastGeoError?.code !== 1) {
          try {
            pos = await getBrowserPosition({
              enableHighAccuracy: false,
              timeout: 5000,
              maximumAge: 120_000,
            });
            lastGeoError = null;
          } catch (retryErr) {
            lastGeoError = retryErr as GeolocationPositionError;
          }
        }
      }

      if (!pos) {
        const reason =
          lastGeoError?.code === 1
            ? 'Browser GPS permission blocked; fetched your network IP location instead.'
            : 'Device GPS unavailable; fetched your network IP location instead.';
        return fetchIpFallback(reason);
      }

      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracy = Math.round(pos.coords.accuracy);
      const rev = await reverseGeocodeClient(lat, lng);

      const resolved: GeoLocationData = {
        latitude: lat,
        longitude: lng,
        accuracy,
        city: rev.city,
        country: rev.country,
        formattedAddress: rev.formattedAddress,
        source: 'gps',
      };
      setLocation(resolved);
      setStatus('ready');
      setErrorNote(null);
      return resolved;
    })();

    inFlightRef.current = promise;
    try {
      return await promise;
    } finally {
      inFlightRef.current = null;
    }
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
