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
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  Sparkles,
  TrainFront,
  X,
} from 'lucide-react';
import {
  callAiEndpoint,
  callRpc,
  fetchLocationSuggestions,
  fetchMapsConfig,
  reverseGeocodeCoords,
  type GeoSuggestion,
} from '../lib/api';
import { stripMarkdownHashtags } from '../lib/jdFormat';
import { useToast } from '../context/ToastContext';
import { RollingNumber, SectionHeader } from '../components/ui/EditorialPrimitives';
import { LeafletFallbackMap } from '../components/LeafletFallbackMap';
import type { Job } from '../types';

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
  const [locationQuery, setLocationQuery] = useState('Bengaluru Center');
  const [suggestions, setSuggestions] = useState<GeoSuggestion[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [hasTypedSearch, setHasTypedSearch] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    if (!hasTypedSearch) return;
    const trimmed = locationQuery.trim();
    if (!trimmed) {
      setSuggestions([]);
      setSuggestLoading(false);
      return;
    }
    let cancelled = false;
    setSuggestLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const items = await fetchLocationSuggestions(trimmed);
        if (!cancelled) setSuggestions(items);
      } finally {
        if (!cancelled) setSuggestLoading(false);
      }
    }, 240);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [locationQuery, hasTypedSearch]);

  const applySuggestion = async (item: GeoSuggestion, keepDropdownClosed = true) => {
    const label =
      item.city && item.city.toLowerCase() !== item.name.toLowerCase()
        ? `${item.name}, ${item.city}`
        : `${item.name}, ${item.country}`;

    setLocationQuery(label);
    setHasTypedSearch(false);
    if (keepDropdownClosed) setDropdownOpen(false);

    if (typeof item.lat === 'number' && typeof item.lng === 'number') {
      setOrigin({ lat: item.lat, lng: item.lng, label });
      setRouteMeta(null);
      return;
    }

    try {
      const resolved = await fetchLocationSuggestions(item.displayName || label);
      const withCoords = resolved.find(
        (r) => typeof r.lat === 'number' && typeof r.lng === 'number'
      );
      if (withCoords && typeof withCoords.lat === 'number' && typeof withCoords.lng === 'number') {
        setOrigin({ lat: withCoords.lat, lng: withCoords.lng, label });
        setRouteMeta(null);
      }
    } catch {
      // Keep current map view if coordinates unavailable
    }
  };

  const handleCityResolved = React.useCallback((lat: number, lng: number, city: string) => {
    const cleanCity = city.trim();
    if (!cleanCity) return;
    setOrigin((prev) =>
      Math.abs(prev.lat - lat) < 0.0001 && Math.abs(prev.lng - lng) < 0.0001
        ? { lat, lng, label: cleanCity }
        : prev
    );
    setLocationQuery(cleanCity);
    setHasTypedSearch(false);
    setPendingGeocodeCoords(null);
  }, []);

  useEffect(() => {
    if (!pendingGeocodeCoords) return;
    if (mapsApiKey) return;
    if (!mapsKeyChecked) return;
    let active = true;
    const { lat, lng } = pendingGeocodeCoords;
    reverseGeocodeCoords(lat, lng)
      .then((res) => {
        if (!active) return;
        if (res.location) {
          const label =
            res.location.city &&
            res.location.city.toLowerCase() !== res.location.name.toLowerCase()
              ? `${res.location.name}, ${res.location.city}`
              : res.location.name;
          handleCityResolved(lat, lng, label);
          if (res.nearby.length > 0) setSuggestions(res.nearby);
        }
      })
      .catch(() => {
        // Ignore reverse geocode failure silently; coordinates stay active
      });
    return () => {
      active = false;
    };
  }, [pendingGeocodeCoords, mapsApiKey, mapsKeyChecked, handleCityResolved]);

  const handleUseGeolocation = () => {
    if (!navigator.geolocation) {
      pushToast({
        title: 'Geolocation unavailable',
        description: 'Type your city, area, or address above.',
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
        setOrigin({ lat, lng, label: tempLabel });
        setLocationQuery(tempLabel);
        setHasTypedSearch(false);
        setDropdownOpen(false);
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
          description: 'Allow location access or type your city, area, or address above.',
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

  const localCommuteJobs = jobs.filter(
    (j) => j.workMode !== 'Remote' && (j.distanceKm ?? 999) <= radiusKm
  );
  const avgCommute =
    localCommuteJobs.length > 0
      ? Math.round(
          localCommuteJobs.reduce((acc, j) => acc + (j.commuteMinutes ?? 0), 0) /
            localCommuteJobs.length
        )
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
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Free-text Global Location Search + Use My Location */}
          <div ref={searchWrapRef} className="relative flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-[260px] max-w-xl">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[var(--hg-muted-fg)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Type your city, area, address, or country"
                value={locationQuery}
                onFocus={() => {
                  if (suggestions.length > 0) setDropdownOpen(true);
                }}
                onChange={(e) => {
                  setLocationQuery(e.target.value);
                  setHasTypedSearch(true);
                  setDropdownOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && suggestions.length > 0) {
                    e.preventDefault();
                    void applySuggestion(suggestions[0]);
                  }
                }}
                placeholder="Type city, area, address, or country (e.g. Lucknow, Switzerland)..."
                className="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] placeholder:text-[var(--hg-muted-fg)] focus:outline-none focus:border-[var(--hg-accent)]"
              />
              {locationQuery && (
                <button
                  type="button"
                  aria-label="Clear location search"
                  onClick={() => {
                    setLocationQuery('');
                    setSuggestions([]);
                    setHasTypedSearch(true);
                    setDropdownOpen(false);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={locating}
              onClick={handleUseGeolocation}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[6px] soft-slate-btn text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {locating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LocateFixed className="w-3.5 h-3.5" />
              )}
              {locating ? 'Locating...' : 'Use My Location'}
            </button>

            {/* Live Neighborhood / City Dropdown */}
            {dropdownOpen && locationQuery.trim().length > 0 && hasTypedSearch && (
              <div className="absolute left-0 right-0 top-[42px] z-40 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] shadow-float max-h-64 overflow-y-auto divide-y divide-[var(--hg-border)]/60">
                {suggestLoading ? (
                  <div className="px-3.5 py-3 text-xs text-[var(--hg-muted-fg)] flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Finding areas &amp; cities...</span>
                  </div>
                ) : suggestions.length === 0 ? (
                  <div className="px-3.5 py-3 text-xs text-[var(--hg-muted-fg)]">
                    No matching neighborhoods or cities found. Try a broader city or country name.
                  </div>
                ) : (
                  suggestions.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void applySuggestion(item)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-[var(--hg-accent-soft)] transition-colors flex items-start justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--hg-fg)] truncate">
                            {item.name}
                          </p>
                          <p className="text-[11px] text-[var(--hg-muted-fg)] truncate">
                            {item.displayName}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono-tabular uppercase text-[var(--hg-muted-fg)] shrink-0 mt-0.5">
                        {item.kind}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Commute Radius Rings */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--hg-muted-fg)]">Radius:</span>
              <div className="flex items-center gap-1 p-1 rounded-[4px] bg-[var(--hg-muted)]">
                {[5, 10, 20, 40].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRadiusKm(r)}
                    className={`px-2.5 py-1 text-xs font-mono-tabular font-semibold rounded-[3px] cursor-pointer whitespace-nowrap ${
                      radiusKm === r
                        ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                        : 'text-[var(--hg-muted-fg)]'
                    }`}
                  >
                    {r} km
                  </button>
                ))}
              </div>
            </div>

            {/* Transport Mode */}
            <div className="flex items-center gap-1 p-1 rounded-[4px] bg-[var(--hg-muted)]">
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
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-[3px] cursor-pointer whitespace-nowrap ${
                    mode === id
                      ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                      : 'text-[var(--hg-muted-fg)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Clickable sub-area suggestions (e.g. Hazratganj, Aminabad, Gomti Nagar or Zurich, Geneva, Basel) */}
        {suggestions.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-[var(--hg-border)]/70">
            <span className="text-[11px] text-[var(--hg-muted-fg)] mr-1">Suggested areas:</span>
            {suggestions.slice(0, 8).map((item) => {
              const label =
                item.city && item.city.toLowerCase() !== item.name.toLowerCase()
                  ? `${item.name}, ${item.city}`
                  : `${item.name}, ${item.country}`;
              const isActive = origin.label === label;
              return (
                <button
                  key={`quick-${item.id}`}
                  type="button"
                  onClick={() => void applySuggestion(item)}
                  className={`px-2.5 py-1 rounded-[4px] border text-[11px] font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)] text-[var(--hg-accent)] font-semibold'
                      : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] hover:border-[var(--hg-accent)]/50'
                  }`}
                >
                  {item.name}
                </button>
              );
            })}
          </div>
        )}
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
              ? selectedJob.workMode === 'Remote'
                ? 'Remote role'
                : routeMeta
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
              No roles found within {radiusKm} km of {origin.label}. Try expanding your radius to 40 km or typing another city or neighborhood above.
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
                      {j.workMode === 'Remote' ? 'Remote' : `~${j.commuteMinutes} min (${mode})`}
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
