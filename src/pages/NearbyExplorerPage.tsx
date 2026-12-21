/// <reference types="google.maps" />
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Bike,
  Car,
  Compass,
  ExternalLink,
  Footprints,
  LocateFixed,
  MapPin,
  Sparkles,
  TrainFront,
} from 'lucide-react';
import { callAiEndpoint, callRpc, fetchMapsConfig } from '../lib/api';
import { stripMarkdownHashtags } from '../lib/jdFormat';
import { useToast } from '../context/ToastContext';
import { RollingNumber, SectionHeader } from '../components/ui/EditorialPrimitives';
import { LeafletFallbackMap } from '../components/LeafletFallbackMap';
import type { Job } from '../types';

const CITY_CENTERS = [
  { label: 'Indiranagar, Bengaluru', lat: 12.9784, lng: 77.6408 },
  { label: 'Koramangala, Bengaluru', lat: 12.9352, lng: 77.6245 },
  { label: 'Whitefield, Bengaluru', lat: 12.9698, lng: 77.75 },
  { label: 'BKC, Mumbai', lat: 19.0653, lng: 72.8674 },
  { label: 'HITEC City, Hyderabad', lat: 17.4435, lng: 78.3772 },
];

interface GroundingPlace {
  title: string;
  uri: string;
  reviewSnippets: string[];
}

interface RouteMeta {
  distanceKm: number;
  durationMin: number;
}

function MapViewportSync({
  center,
  radiusKm,
}: {
  center: google.maps.LatLngLiteral;
  radiusKm: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    map.panTo(center);
    map.setZoom(radiusKm <= 5 ? 13 : radiusKm <= 10 ? 12 : radiusKm <= 20 ? 11 : 10);
  }, [map, center.lat, center.lng, radiusKm]);

  return null;
}

function CommuteCircle({
  center,
  radiusMeters,
}: {
  center: google.maps.LatLngLiteral;
  radiusMeters: number;
}) {
  const map = useMap();
  const circleRef = useRef<google.maps.Circle | null>(null);

  useEffect(() => {
    if (!map) return;
    if (circleRef.current) {
      circleRef.current.setMap(null);
    }
    const circle = new google.maps.Circle({
      map,
      center,
      radius: radiusMeters,
      strokeColor: '#2E568A',
      strokeOpacity: 0.72,
      strokeWeight: 2,
      fillColor: '#2E568A',
      fillOpacity: 0.09,
      clickable: false,
    });
    circleRef.current = circle;
    return () => {
      circle.setMap(null);
      circleRef.current = null;
    };
  }, [map, center.lat, center.lng, radiusMeters]);

  return null;
}

function RouteRenderer({
  origin,
  destination,
  mode,
  onRouteMeta,
}: {
  origin: google.maps.LatLngLiteral;
  destination: google.maps.LatLngLiteral;
  mode: 'walk' | 'bike' | 'car' | 'transit';
  onRouteMeta: (meta: RouteMeta | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  useEffect(() => {
    if (!routesLib || !map) return;

    let cancelled = false;
    for (const p of polylinesRef.current) {
      p.setMap(null);
    }
    polylinesRef.current = [];

    const modeKeyMap: Record<
      'walk' | 'bike' | 'car' | 'transit',
      google.maps.TravelModeString
    > = {
      walk: 'WALKING',
      bike: 'BICYCLING',
      car: 'DRIVING',
      transit: 'TRANSIT',
    };

    const request: google.maps.routes.ComputeRoutesRequest = {
      origin,
      destination,
      travelMode: modeKeyMap[mode],
      fields: ['path', 'distanceMeters', 'durationMillis'],
      ...(mode === 'transit' ? { departureTime: new Date(Date.now() + 60000) } : {}),
    };

    routesLib.Route.computeRoutes(request)
      .then((response) => {
        if (cancelled) return;
        const route = response.routes?.[0];
        if (!route) {
          onRouteMeta(null);
          return;
        }

        const createdPolylines = route.createPolylines({
          polylineOptions: {
            strokeColor: '#2E568A',
            strokeOpacity: 0.9,
            strokeWeight: 4,
          },
        });
        for (const poly of createdPolylines) {
          poly.setMap(map);
        }
        polylinesRef.current = createdPolylines;

        const distKm =
          typeof route.distanceMeters === 'number'
            ? Number((route.distanceMeters / 1000).toFixed(1))
            : null;
        const durMin =
          typeof route.durationMillis === 'number'
            ? Math.max(1, Math.round(route.durationMillis / 60000))
            : null;
        if (distKm !== null && durMin !== null) {
          onRouteMeta({ distanceKm: distKm, durationMin: durMin });
        } else {
          onRouteMeta(null);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        onRouteMeta(null);
        const msg = String((err as { message?: string })?.message || err || '');
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(
            new CustomEvent('gmp-quota-exceeded', { detail: msg })
          );
        }
      });

    return () => {
      cancelled = true;
      for (const p of polylinesRef.current) {
        p.setMap(null);
      }
      polylinesRef.current = [];
    };
  }, [routesLib, map, origin.lat, origin.lng, destination.lat, destination.lng, mode, onRouteMeta]);

  return null;
}

function extractCityNameFromGeocode(results: google.maps.GeocoderResult[]): string | null {
  const preferredTypes = [
    'locality',
    'administrative_area_level_2',
    'sublocality_level_1',
    'administrative_area_level_1',
  ];
  for (const targetType of preferredTypes) {
    for (const r of results) {
      const comp = r.address_components?.find((c) => c.types.includes(targetType));
      if (comp?.long_name) {
        return comp.long_name;
      }
    }
  }
  return null;
}

function ReverseGeocoderSync({
  coords,
  onResolved,
}: {
  coords: { lat: number; lng: number } | null;
  onResolved: (lat: number, lng: number, city: string) => void;
}) {
  const geocodingLib = useMapsLibrary('geocoding');
  const geocoder = useMemo(
    () => (geocodingLib ? new geocodingLib.Geocoder() : null),
    [geocodingLib]
  );

  useEffect(() => {
    if (!coords) return;
    let active = true;
    const { lat, lng } = coords;

    const resolveFallback = async () => {
      try {
        const res = await callAiEndpoint<{ city: string }>('/api/ai/reverse-geocode', { lat, lng });
        if (active && res?.city) {
          onResolved(lat, lng, res.city);
        }
      } catch {
        // Keep coordinate label fallback
      }
    };

    if (!geocoder) {
      return;
    }

    geocoder
      .geocode({ location: { lat, lng } })
      .then((response) => {
        if (!active) return;
        const city = extractCityNameFromGeocode(response.results || []);
        if (city) {
          onResolved(lat, lng, city);
        } else {
          void resolveFallback();
        }
      })
      .catch(() => {
        if (active) {
          void resolveFallback();
        }
      });

    return () => {
      active = false;
    };
  }, [geocoder, coords?.lat, coords?.lng, onResolved]);

  return null;
}

function JobPinMarker({
  job,
  isSelected,
  isInfoOpen,
  mode,
  onSelect,
  onCloseInfo,
  onOpenModal,
}: {
  job: Job;
  isSelected: boolean;
  isInfoOpen: boolean;
  mode: string;
  onSelect: () => void;
  onCloseInfo: () => void;
  onOpenModal: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: job.lat, lng: job.lng }}
        onClick={onSelect}
        title={job.title}
      >
        <Pin
          background={isSelected ? '#D13D4B' : '#2E568A'}
          borderColor="#FFFFFF"
          glyphColor="#FFFFFF"
          scale={isSelected ? 1.25 : 1.0}
        />
      </AdvancedMarker>
      {isInfoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onCloseInfo}>
          <div className="p-1 text-slate-900 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#2E568A]">
              {job.companyName} · {job.workMode}
            </p>
            <p className="text-sm font-semibold leading-snug">{job.title}</p>
            <p className="text-xs text-slate-600">
              {job.distanceKm ?? 0} km · ~{job.commuteMinutes ?? 15} min ({mode})
            </p>
            <button
              type="button"
              onClick={onOpenModal}
              className="mt-1 px-3 py-1.5 rounded-[6px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
            >
              View &amp; Apply
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function NearbyExplorerPage({
  onSelectJob,
}: {
  onSelectJob: (job: Job) => void;
}) {
  const { pushToast } = useToast();
  const [origin, setOrigin] = useState({
    lat: 12.9716,
    lng: 77.5946,
    label: 'Bengaluru Center',
  });
  const [gpsOrigin, setGpsOrigin] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);
  const [pendingGeocodeCoords, setPendingGeocodeCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [radiusKm, setRadiusKm] = useState(20);
  const [mode, setMode] = useState<'walk' | 'bike' | 'car' | 'transit'>('transit');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [infoJobId, setInfoJobId] = useState<string | null>(null);
  const [routeMeta, setRouteMeta] = useState<RouteMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(false);

  const [mapsApiKey, setMapsApiKey] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || ''
  );
  const [mapsKeyChecked, setMapsKeyChecked] = useState<boolean>(() =>
    Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY)
  );

  // Maps Grounding state
  const [groundingQuery, setGroundingQuery] = useState('');
  const [groundingLoading, setGroundingLoading] = useState(false);
  const [groundingMarkdown, setGroundingMarkdown] = useState('');
  const [groundingPlaces, setGroundingPlaces] = useState<GroundingPlace[]>([]);

  useEffect(() => {
    if (mapsApiKey) return;
    let active = true;
    fetchMapsConfig()
      .then((res) => {
        if (active && res.apiKey) {
          setMapsApiKey(res.apiKey);
        }
      })
      .finally(() => {
        if (active) setMapsKeyChecked(true);
      });
    return () => {
      active = false;
    };
  }, [mapsApiKey]);

  const fetchNearby = async () => {
    setLoading(true);
    try {
      const res = await callRpc<{ jobs: Job[] }>('nearby.search', {
        lat: origin.lat,
        lng: origin.lng,
        radiusKm,
        mode,
      });
      setJobs(res.jobs);
      if (res.jobs.length > 0) {
        setSelectedJob((prev) => {
          const next = res.jobs.find((j) => j.id === prev?.id) || res.jobs[0];
          return next;
        });
      } else {
        setSelectedJob(null);
      }
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNearby();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin.lat, origin.lng, radiusKm, mode]);

  const handleCityResolved = React.useCallback((lat: number, lng: number, city: string) => {
    const cleanCity = city.trim();
    if (!cleanCity) return;
    setGpsOrigin((prev) =>
      prev && Math.abs(prev.lat - lat) < 0.0001 && Math.abs(prev.lng - lng) < 0.0001
        ? { lat, lng, label: cleanCity }
        : prev
    );
    setOrigin((prev) =>
      Math.abs(prev.lat - lat) < 0.0001 && Math.abs(prev.lng - lng) < 0.0001
        ? { lat, lng, label: cleanCity }
        : prev
    );
    setPendingGeocodeCoords(null);
  }, []);

  useEffect(() => {
    if (!pendingGeocodeCoords) return;
    if (mapsApiKey) return;
    if (!mapsKeyChecked) return;
    let active = true;
    const { lat, lng } = pendingGeocodeCoords;
    callAiEndpoint<{ city: string }>('/api/ai/reverse-geocode', { lat, lng })
      .then((res) => {
        if (active && res?.city) {
          handleCityResolved(lat, lng, res.city);
        }
      })
      .catch(() => {
        // Keep coordinate fallback label
      });
    return () => {
      active = false;
    };
  }, [pendingGeocodeCoords, mapsApiKey, mapsKeyChecked, handleCityResolved]);

  const handleUseGeolocation = () => {
    if (!navigator.geolocation) {
      pushToast({
        title: 'Geolocation unavailable',
        description: 'Select a city center fallback below.',
        variant: 'warning',
      });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const tempLabel = `Current Location (${lat.toFixed(2)}, ${lng.toFixed(2)})`;
        const nextOrigin = { lat, lng, label: tempLabel };
        setGpsOrigin(nextOrigin);
        setOrigin(nextOrigin);
        setPendingGeocodeCoords({ lat, lng });
        pushToast({ title: 'Centered on your current location', variant: 'success' });
      },
      (err) => {
        setLocating(false);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission declined'
            : err.code === err.TIMEOUT
            ? 'Location request timed out'
            : 'Location temporarily unavailable';
        pushToast({
          title: msg,
          description: 'Allow location access or select a city center hub.',
          variant: 'warning',
        });
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
    );
  };

  const handleMapsGrounding = async (overrideQuery?: string) => {
    const targetLat = selectedJob ? selectedJob.lat : origin.lat;
    const targetLng = selectedJob ? selectedJob.lng : origin.lng;
    const areaLabel = selectedJob?.locations?.[0] || origin.label;
    const effectiveQuery =
      (overrideQuery ?? groundingQuery).trim() ||
      `Nearest metro or transit stations, lunch spots, and commute highlights around ${areaLabel}`;

    setGroundingLoading(true);
    try {
      const res = await callAiEndpoint<{
        markdown: string;
        groundingPlaces: GroundingPlace[];
      }>('/api/ai/maps-grounding', {
        lat: targetLat,
        lng: targetLng,
        query: effectiveQuery,
        locationLabel: areaLabel,
        jobTitle: selectedJob?.title,
      });
      setGroundingMarkdown(res.markdown);
      setGroundingPlaces(res.groundingPlaces || []);
      if (overrideQuery) setGroundingQuery(overrideQuery);
    } catch (err: any) {
      pushToast({
        title: err.message || 'Could not fetch area insights.',
        variant: 'error',
      });
    } finally {
      setGroundingLoading(false);
    }
  };

  const avgCommute =
    jobs.length > 0
      ? Math.round(jobs.reduce((acc, j) => acc + (j.commuteMinutes ?? 0), 0) / jobs.length)
      : 0;

  const targetArea = selectedJob?.locations?.[0] || origin.label;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="02"
        title="Neighborhood Jobs Explorer"
        subtitle="Pick your area and commute limit to find nearby jobs."
      />

      {/* Controls Bar */}
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Origin city center"
            value={origin.label}
            onChange={(e) => {
              if (e.target.value === 'Bengaluru Center') {
                setOrigin({ lat: 12.9716, lng: 77.5946, label: 'Bengaluru Center' });
                return;
              }
              if (gpsOrigin && e.target.value === gpsOrigin.label) {
                setOrigin(gpsOrigin);
                return;
              }
              const found = CITY_CENTERS.find((c) => c.label === e.target.value);
              if (found) setOrigin(found);
            }}
            className="px-3 py-2 text-xs font-medium rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
          >
            {gpsOrigin && (
              <option value={gpsOrigin.label}>{gpsOrigin.label}</option>
            )}
            <option value="Bengaluru Center">Bengaluru Center</option>
            {CITY_CENTERS.map((c) => (
              <option key={c.label} value={c.label}>
                {c.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={locating}
            onClick={handleUseGeolocation}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] soft-slate-btn text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <LocateFixed className={`w-3.5 h-3.5 ${locating ? 'animate-spin' : ''}`} />
            {locating ? 'Locating...' : 'Use My Location'}
          </button>
        </div>

        {/* Commute Radius Rings */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-[var(--hg-muted-fg)]">Radius:</span>
          <div className="flex items-center gap-1 p-1 rounded-[3px] bg-[var(--hg-muted)]">
            {[5, 10, 20, 40].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRadiusKm(r)}
                className={`px-2.5 py-1 text-xs font-mono-tabular font-semibold rounded-[2px] cursor-pointer ${
                  radiusKm === r
                    ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                    : 'text-[var(--hg-muted-fg)]'
                }`}
              >
                {r} km
              </button>
            ))}
          </div>
        </div>

        {/* Transport Mode */}
        <div className="flex items-center gap-1 p-1 rounded-[3px] bg-[var(--hg-muted)]">
          {[
            { id: 'walk', label: 'Walk', Icon: Footprints },
            { id: 'bike', label: 'Bike', Icon: Bike },
            { id: 'car', label: 'Car', Icon: Car },
            { id: 'transit', label: 'Transit', Icon: TrainFront },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id as 'walk' | 'bike' | 'car' | 'transit')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-[2px] cursor-pointer ${
                mode === id
                  ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                  : 'text-[var(--hg-muted-fg)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Aggregated Commute Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-[14px] border border-[var(--hg-band-border)] bg-[var(--hg-band)] p-5 shadow-sm">
        <div>
          <p className="text-xs text-[var(--hg-band-muted)]">Roles Within {radiusKm} km</p>
          <RollingNumber value={jobs.length} className="text-2xl font-semibold text-[var(--hg-band-fg)]" />
        </div>
        <div className="sm:border-l border-[var(--hg-band-border)] sm:pl-5">
          <p className="text-xs text-[var(--hg-band-muted)]">Average Est. Commute</p>
          <RollingNumber value={avgCommute} suffix=" min" className="text-2xl font-semibold text-[var(--hg-band-fg)]" />
        </div>
        <div className="sm:border-l border-[var(--hg-band-border)] sm:pl-5">
          <p className="text-xs text-[var(--hg-band-muted)]">Selected Route ({mode})</p>
          <p className="font-mono-tabular text-sm font-semibold truncate mt-1">
            {selectedJob
              ? routeMeta
                ? `${routeMeta.distanceKm} km · ~${routeMeta.durationMin} min`
                : `${selectedJob.distanceKm ?? 0} km · ~${selectedJob.commuteMinutes ?? 0} min`
              : 'Select a pin'}
          </p>
        </div>
      </div>

      {/* Split Layout: Job List + Google Map */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
        <div className="md:col-span-5 space-y-3 max-h-[540px] overflow-y-auto pr-1">
          {loading ? (
            <p className="text-xs text-[var(--hg-muted-fg)] p-4">
              Calculating commute distances...
            </p>
          ) : jobs.length === 0 ? (
            <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 text-center text-xs text-[var(--hg-muted-fg)]">
              No roles found within {radiusKm} km. Try expanding your radius to 40 km or switching
              city centers.
            </div>
          ) : (
            jobs.map((j) => {
              const active = selectedJob?.id === j.id;
              return (
                <div
                  key={j.id}
                  onClick={() => {
                    setSelectedJob(j);
                    setInfoJobId(j.id);
                  }}
                  className={`rounded-[10px] border p-4 cursor-pointer transition-colors ${
                    active
                      ? 'border-[var(--hg-accent)] bg-[var(--hg-surface)]'
                      : 'border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)]/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-[var(--hg-muted-fg)]">
                        {j.companyName} · {j.workMode}
                      </p>
                      <h3 className="font-serif-display text-base font-semibold mt-0.5">
                        {j.title}
                      </h3>
                    </div>
                    <span className="font-mono-tabular text-xs font-semibold text-[var(--hg-accent)] shrink-0">
                      {j.distanceKm} km
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-[var(--hg-muted-fg)]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {j.locations[0]}
                    </span>
                    <span className="font-mono-tabular">
                      ~{j.commuteMinutes} min ({mode})
                    </span>
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectJob(j);
                      }}
                      className="px-3.5 py-1.5 rounded-[7px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
                    >
                      View &amp; Apply
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="md:col-span-7 rounded-[10px] border border-[var(--hg-border)] overflow-hidden min-h-[540px] bg-[var(--hg-muted)] relative">
          {!mapsApiKey ? (
            !mapsKeyChecked ? (
              <div className="h-[540px] flex flex-col items-center justify-center p-8 text-center space-y-2">
                <Compass className="w-8 h-8 text-[var(--hg-accent)] animate-pulse" />
                <p className="font-serif-display text-lg font-semibold text-[var(--hg-fg)]">
                  Loading neighborhood map...
                </p>
              </div>
            ) : (
              <LeafletFallbackMap
                origin={origin}
                radiusKm={radiusKm}
                jobs={jobs}
                selectedJob={selectedJob}
                infoJobId={infoJobId}
                mode={mode}
                onSelectJob={(j) => {
                  setSelectedJob(j);
                  setInfoJobId(j.id);
                }}
                onCloseInfo={() => setInfoJobId(null)}
                onOpenModal={onSelectJob}
              />
            )
          ) : (
            <APIProvider apiKey={mapsApiKey} libraries={['marker', 'routes', 'geocoding']}>
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={{ lat: origin.lat, lng: origin.lng }}
                defaultZoom={12}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '540px' }}
              >
                <ReverseGeocoderSync
                  coords={pendingGeocodeCoords}
                  onResolved={handleCityResolved}
                />
                <MapViewportSync
                  center={{ lat: origin.lat, lng: origin.lng }}
                  radiusKm={radiusKm}
                />
                <CommuteCircle
                  center={{ lat: origin.lat, lng: origin.lng }}
                  radiusMeters={radiusKm * 1000}
                />

                {/* Origin marker */}
                <AdvancedMarker
                  position={{ lat: origin.lat, lng: origin.lng }}
                  title={`Starting Point: ${origin.label}`}
                >
                  <Pin
                    background="#162E4D"
                    borderColor="#FFFFFF"
                    glyphColor="#F47C87"
                    scale={1.15}
                  />
                </AdvancedMarker>

                {/* Job pins with anchored InfoWindow */}
                {jobs.map((j) => (
                  <JobPinMarker
                    key={j.id}
                    job={j}
                    isSelected={selectedJob?.id === j.id}
                    isInfoOpen={infoJobId === j.id}
                    mode={mode}
                    onSelect={() => {
                      setSelectedJob(j);
                      setInfoJobId(j.id);
                    }}
                    onCloseInfo={() => setInfoJobId(null)}
                    onOpenModal={() => onSelectJob(j)}
                  />
                ))}

                {/* Live route polyline */}
                {selectedJob && (
                  <RouteRenderer
                    origin={{ lat: origin.lat, lng: origin.lng }}
                    destination={{ lat: selectedJob.lat, lng: selectedJob.lng }}
                    mode={mode}
                    onRouteMeta={setRouteMeta}
                  />
                )}
              </GoogleMap>
            </APIProvider>
          )}
        </div>
      </div>

      {/* Gemini Maps Grounding Area & Commute Insights */}
      <section className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-[var(--hg-accent)]">
              Area Insights
            </p>
            <h3 className="font-serif-display text-xl font-semibold text-[var(--hg-fg)] mt-0.5">
              Around {targetArea}
            </h3>
            <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
              Check nearby metro stops, cafes, and traffic before applying.
            </p>
          </div>
          <button
            type="button"
            disabled={groundingLoading}
            onClick={() => handleMapsGrounding()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] fancy-gradient-btn text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {groundingLoading ? 'Checking Google Maps...' : 'Explore Area'}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            {
              label: 'Metro & Bus Routes',
              query: `Closest metro stations and bus corridors near ${targetArea}`,
            },
            {
              label: 'Cafes & Coworking',
              query: `Best coffee shops and quiet coworking spots near ${targetArea}`,
            },
            {
              label: 'Traffic & Area Info',
              query: `Traffic patterns and residential neighborhoods within 20 min of ${targetArea}`,
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={groundingLoading}
              onClick={() => handleMapsGrounding(preset.query)}
              className="px-3.5 py-1.5 rounded-[7px] soft-slate-btn text-xs font-semibold cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleMapsGrounding();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={groundingQuery}
            onChange={(e) => setGroundingQuery(e.target.value)}
            placeholder={`Ask about transit, gyms, cafes, or landmarks near ${targetArea}...`}
            className="flex-1 px-3 py-2 text-sm rounded-[7px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
          />
          <button
            type="submit"
            disabled={groundingLoading}
            className="px-4 py-2 rounded-[8px] soft-slate-btn text-xs font-semibold cursor-pointer"
          >
            Ask Maps AI
          </button>
        </form>

        {(groundingMarkdown || groundingPlaces.length > 0) && (
          <div className="pt-4 border-t border-[var(--hg-border)] grid grid-cols-1 lg:grid-cols-12 gap-5">
            {groundingMarkdown && (
              <div className="lg:col-span-7 text-sm leading-relaxed text-[var(--hg-fg)] whitespace-pre-wrap bg-[var(--hg-bg)] p-4 rounded-[8px] border border-[var(--hg-border)]">
                {stripMarkdownHashtags(groundingMarkdown)}
              </div>
            )}
            {groundingPlaces.length > 0 && (
              <div className="lg:col-span-5 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Verified Google Maps Places
                </p>
                {groundingPlaces.map((place, idx) => (
                  <div
                    key={`${place.uri}-${idx}`}
                    className="p-3.5 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] space-y-1.5"
                  >
                    <a
                      href={place.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--hg-accent)] hover:underline"
                    >
                      <span>{place.title}</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    {place.reviewSnippets.length > 0 && (
                      <div className="space-y-1">
                        {place.reviewSnippets.map((snippet, sIdx) => (
                          <p
                            key={sIdx}
                            className="text-xs text-[var(--hg-muted-fg)] italic leading-snug"
                          >
                            “{snippet}”
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
