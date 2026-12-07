import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  type MapCameraChangedEvent,
  type MapCameraProps,
  Pin,
  useApiLoadingStatus,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import {MapPin} from 'lucide-react';
import type {RiskLevel, Role} from '../types.ts';
import {formatCoords} from '../utils/format.ts';

export interface MapMarkerPoint {
  key: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  lines: string[];
  level: RiskLevel;
  role?: Role;
  count?: number;
}

interface LocationMapProps {
  points: MapMarkerPoint[];
  heightClass?: string;
  emptyMessage?: string;
  defaultZoom?: number;
  hasMapsKey: boolean;
  quotaExceeded: boolean;
}

const PIN_STYLES: Record<RiskLevel, {bg: string; border: string; glyph: string}> = {
  high: {bg: '#DC2626', border: '#7F1D1D', glyph: '#FEF2F2'},
  medium: {bg: '#D97706', border: '#78350F', glyph: '#FFFBEB'},
  low: {bg: '#16A34A', border: '#14532D', glyph: '#F0FDF4'},
};

function CameraSync({
  pointsKey,
  points,
  onCameraUpdate,
}: {
  pointsKey: string;
  points: MapMarkerPoint[];
  onCameraUpdate: (next: MapCameraProps) => void;
}) {
  const map = useMap();
  const lastAppliedKeyRef = useRef<string>('');

  useEffect(() => {
    if (points.length === 0) return;
    if (lastAppliedKeyRef.current === pointsKey && map) return;

    if (points.length === 1) {
      lastAppliedKeyRef.current = pointsKey;
      onCameraUpdate({
        center: {lat: points[0].lat, lng: points[0].lng},
        zoom: 13,
      });
      return;
    }

    if (map && typeof google !== 'undefined' && google.maps?.LatLngBounds) {
      lastAppliedKeyRef.current = pointsKey;
      const bounds = new google.maps.LatLngBounds();
      for (const pt of points) {
        bounds.extend({lat: pt.lat, lng: pt.lng});
      }
      map.fitBounds(bounds, 56);
    }
  }, [map, pointsKey, points, onCameraUpdate]);

  return null;
}

function InteractiveMarker({
  point,
  isSelected,
  onSelect,
  onClose,
}: {
  point: MapMarkerPoint;
  isSelected: boolean;
  onSelect: (key: string) => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const palette =
    point.role === 'admin' && point.level === 'low'
      ? {bg: '#EAB308', border: '#713F12', glyph: '#181614'}
      : PIN_STYLES[point.level];

  const handleClick = useCallback(() => {
    onSelect(point.key);
  }, [onSelect, point.key]);

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{lat: point.lat, lng: point.lng}}
        title={point.title}
        onClick={handleClick}
      >
        <Pin
          background={palette.bg}
          borderColor={palette.border}
          glyphColor={palette.glyph}
          glyph={point.count && point.count > 1 ? String(point.count) : undefined}
        />
      </AdvancedMarker>
      {isSelected && marker ? (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={260}>
          <div className="p-1 text-neutral-900">
            <p className="text-xs font-bold tracking-tight">{point.title}</p>
            {point.subtitle ? (
              <p className="mt-0.5 text-[11px] font-medium text-neutral-600">{point.subtitle}</p>
            ) : null}
            <p className="mt-1 font-mono text-[11px] text-neutral-500">
              {formatCoords(point.lat, point.lng)}
            </p>
            <ul className="mt-1.5 space-y-0.5 text-[11px] text-neutral-700">
              {point.lines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        </InfoWindow>
      ) : null}
    </>
  );
}

export function LocationMap({
  points,
  heightClass = 'h-80',
  emptyMessage = 'No login location recorded yet.',
  defaultZoom = 2,
  hasMapsKey,
  quotaExceeded,
}: LocationMapProps) {
  const apiStatus = useApiLoadingStatus();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [cameraProps, setCameraProps] = useState<MapCameraProps>(() =>
    points.length > 0
      ? {center: {lat: points[0].lat, lng: points[0].lng}, zoom: 13}
      : {center: {lat: 20, lng: 0}, zoom: defaultZoom},
  );

  const pointsKey = useMemo(
    () => points.map((p) => `${p.key}:${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join('|'),
    [points],
  );

  const handleCameraChanged = useCallback((ev: MapCameraChangedEvent) => {
    setCameraProps(ev.detail);
  }, []);

  const mapUnavailable =
    !hasMapsKey ||
    quotaExceeded ||
    apiStatus === APILoadingStatus.FAILED ||
    apiStatus === APILoadingStatus.AUTH_FAILURE;

  if (mapUnavailable) {
    return (
      <div
        className={`relative flex flex-col justify-between overflow-hidden rounded-md border border-[#FFF0DC]/10 bg-[#151311] p-4 ${heightClass}`}
      >
        <div className="flex items-center justify-between gap-2 text-xs text-[#A89F91]">
          <span className="flex items-center gap-1.5 font-medium text-[#F5EFE6]">
            <MapPin className="size-3.5 text-[#EAB308]" />
            Coordinate Telemetry Fallback
          </span>
          <span>Map tiles unavailable — coordinates active</span>
        </div>
        {points.length === 0 ? (
          <p className="my-auto text-center text-sm text-[#A89F91]">{emptyMessage}</p>
        ) : (
          <ul className="my-auto grid max-h-52 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {points.map((pt) => (
              <li
                key={pt.key}
                className="rounded border border-[#FFF0DC]/10 bg-[#221F1C] px-3 py-2 text-xs"
              >
                <p className="font-medium text-[#F5EFE6]">{pt.title}</p>
                <p className="mt-0.5 font-mono text-[#EAB308]">
                  {formatCoords(pt.lat, pt.lng)}
                </p>
                {pt.lines[0] ? <p className="mt-0.5 text-[#A89F91]">{pt.lines[0]}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-md border border-[#FFF0DC]/10 ${heightClass}`}>
      <GoogleMap
        mapId="DEMO_MAP_ID"
        {...cameraProps}
        onCameraChanged={handleCameraChanged}
        gestureHandling="greedy"
        colorScheme="DARK"
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{width: '100%', height: '100%'}}
      >
        <CameraSync pointsKey={pointsKey} points={points} onCameraUpdate={setCameraProps} />
        {points.map((pt) => (
          <InteractiveMarker
            key={pt.key}
            point={pt}
            isSelected={selectedKey === pt.key}
            onSelect={setSelectedKey}
            onClose={() => setSelectedKey(null)}
          />
        ))}
      </GoogleMap>
      {points.length === 0 ? (
        <p className="pointer-events-none absolute inset-x-4 bottom-4 z-10 rounded-md border border-[#FFF0DC]/10 bg-[#221F1C]/90 px-3 py-2 text-center text-sm text-[#A89F91] backdrop-blur-sm">
          {emptyMessage}
        </p>
      ) : null}
    </div>
  );
}
