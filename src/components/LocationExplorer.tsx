import { useEffect, useRef, useState } from 'react';
import { Compass, Loader2, LocateFixed, MapPin, Search, X } from 'lucide-react';
import {
  fetchLocationSuggestions,
  reverseGeocodeCoords,
  type GeoSuggestion,
  type PublicLandingHub,
  type PublicLandingJob,
} from '../lib/api';

interface LocationExplorerProps {
  hubs: PublicLandingHub[];
  jobs: PublicLandingJob[];
  onFindJobs: (locationQuery: string, label: string) => void;
  onPostJob: () => void;
}

function formatTwoDigit(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, '0');
}

export function LocationExplorer({
  hubs,
  jobs,
  onFindJobs,
  onPostJob,
}: LocationExplorerProps) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<GeoSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selected, setSelected] = useState<GeoSuggestion | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const inputWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (inputWrapRef.current && !inputWrapRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      setHasSearched(false);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const items = await fetchLocationSuggestions(trimmed);
        if (!cancelled) {
          setSuggestions(items);
          setHasSearched(true);
          if (items.length > 0 && !selected) {
            setSelected(items[0]);
          }
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const countMatchingJobs = (areaName: string, cityName: string) => {
    const areaLower = areaName.toLowerCase();
    const cityLower = cityName.toLowerCase();
    return jobs.filter((job) => {
      const locText = (job.locations || []).join(' ').toLowerCase();
      return (
        (areaLower && locText.includes(areaLower)) ||
        (cityLower && locText.includes(cityLower))
      );
    }).length;
  };

  const handleUseMyLocation = () => {
    setGeoError('');
    if (!navigator.geolocation) {
      setGeoError('Location detection is not supported in this browser. Type your city above.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const res = await reverseGeocodeCoords(pos.coords.latitude, pos.coords.longitude);
          if (res.location) {
            const label =
              res.location.city && res.location.city.toLowerCase() !== res.location.name.toLowerCase()
                ? `${res.location.name}, ${res.location.city}`
                : res.location.name;
            setQuery(label);
            setSelected(res.location);
            setSuggestions(
              res.nearby.length > 0 ? res.nearby : [res.location]
            );
            setHasSearched(true);
            setDropdownOpen(false);
          } else {
            setGeoError('Detected coordinates, but could not match a neighborhood name. Try typing your city.');
          }
        } catch (err: any) {
          setGeoError(err?.message || 'Could not look up your location. Try typing your city.');
        } finally {
          setLocating(false);
        }
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location access was blocked. Allow location access or type your city above.'
            : 'Unable to fetch your location right now. Type your city or area above.'
        );
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleSelectSuggestion = (item: GeoSuggestion) => {
    setSelected(item);
    setQuery(item.name === item.city ? `${item.city}, ${item.country}` : `${item.name}, ${item.city}`);
    setDropdownOpen(false);
    setGeoError('');
  };

  const activeTitle = selected
    ? selected.name.toLowerCase() === selected.city.toLowerCase()
      ? `${selected.city}, ${selected.country}`
      : `${selected.name}, ${selected.city}`
    : hubs[0]
    ? `${hubs[0].name}, ${hubs[0].city}`
    : 'Bengaluru, India';

  const activeMatchCount = selected
    ? countMatchingJobs(selected.name, selected.city)
    : hubs[0]?.liveRoles ?? 0;

  const activeSubtitle = selected
    ? selected.country && selected.country !== selected.city
      ? `${selected.region ? `${selected.region}, ` : ''}${selected.country}`
      : selected.kind === 'city'
      ? 'City hiring hub'
      : 'Neighborhood hiring area'
    : hubs[0]?.highlight || 'Search any city, area, or country worldwide';

  // Display suggestions when user typed/located something; otherwise show live network hubs
  const showDynamicCards = hasSearched && suggestions.length > 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      <div className="lg:col-span-5 space-y-4">
        <div className="space-y-2">
          <p className="font-mono-tabular text-[11px] uppercase tracking-widest font-semibold text-[var(--hg-accent)]">
            Global Location Finder
          </p>
          <h2 className="font-serif-display text-2xl sm:text-4xl font-semibold text-[var(--hg-fg)] [text-wrap:balance]">
            Find jobs by neighborhood and city
          </h2>
          <p className="text-sm text-[var(--hg-muted-fg)] leading-relaxed">
            Type any city, area, address, or country — like <span className="font-medium text-[var(--hg-fg)]">Lucknow</span>, <span className="font-medium text-[var(--hg-fg)]">Switzerland</span>, or <span className="font-medium text-[var(--hg-fg)]">Bengaluru</span> — or detect your location automatically.
          </p>
        </div>

        {/* Search Input + Autocomplete Dropdown + Use My Location */}
        <div ref={inputWrapRef} className="relative space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--hg-muted-fg)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Type your city, neighborhood, address, or country"
                value={query}
                onFocus={() => {
                  if (suggestions.length > 0) setDropdownOpen(true);
                }}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelected(null);
                  setDropdownOpen(true);
                  setGeoError('');
                }}
                placeholder="Type city, area, address, or country..."
                className="w-full pl-10 pr-9 min-h-[44px] rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-sm text-[var(--hg-fg)] placeholder:text-[var(--hg-muted-fg)] focus:outline-none focus:border-[var(--hg-accent)]"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear location search"
                  onClick={() => {
                    setQuery('');
                    setSelected(null);
                    setSuggestions([]);
                    setHasSearched(false);
                    setDropdownOpen(false);
                    setGeoError('');
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={locating}
              onClick={handleUseMyLocation}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)] text-xs font-semibold text-[var(--hg-fg)] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {locating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--hg-accent)]" />
              ) : (
                <LocateFixed className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
              )}
              <span>{locating ? 'Locating...' : 'Use My Location'}</span>
            </button>
          </div>

          {geoError && (
            <p className="text-xs text-[var(--hg-danger)]">{geoError}</p>
          )}

          {/* Dropdown Suggestions */}
          {dropdownOpen && query.trim().length > 0 && (
            <div className="absolute left-0 right-0 top-[48px] z-30 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] shadow-float max-h-64 overflow-y-auto divide-y divide-[var(--hg-border)]/60">
              {searching ? (
                <div className="px-4 py-3 text-xs text-[var(--hg-muted-fg)] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Finding neighborhoods &amp; cities...</span>
                </div>
              ) : suggestions.length === 0 ? (
                <div className="px-4 py-3 text-xs text-[var(--hg-muted-fg)]">
                  No area suggestions found yet. Press “Search” below to explore jobs matching “{query.trim()}”.
                </div>
              ) : (
                suggestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSuggestion(item)}
                    className="w-full text-left px-4 py-2.5 hover:bg-[var(--hg-accent-soft)] transition-colors flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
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
                    <span className="text-[10px] font-mono-tabular uppercase tracking-wide text-[var(--hg-muted-fg)] shrink-0 mt-0.5">
                      {item.kind}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Selected Location Summary Card */}
        <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif-display text-xl font-semibold text-[var(--hg-fg)] truncate">
              {activeTitle}
            </h3>
            <Compass className="w-4 h-4 text-[var(--hg-accent)] shrink-0" />
          </div>
          <p className="text-xs text-[var(--hg-muted-fg)]">{activeSubtitle}</p>
          <div className="pt-2 border-t border-[var(--hg-border)] flex items-center justify-between text-xs">
            <span className="text-[var(--hg-muted-fg)]">Matching live roles</span>
            <span className="font-mono-tabular text-base font-semibold text-[var(--hg-fg)]">
              {formatTwoDigit(activeMatchCount)}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={() => {
                const needle = selected
                  ? selected.name.toLowerCase() === selected.city.toLowerCase()
                    ? selected.city
                    : activeMatchCount > 0 && countMatchingJobs(selected.name, '') > 0
                    ? selected.name
                    : selected.city
                  : query.trim() || hubs[0]?.city || '';
                onFindJobs(needle, activeTitle);
              }}
              className="flex-1 min-h-[42px] px-4 rounded-[6px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
            >
              Browse Jobs in {selected ? selected.name : hubs[0]?.name || 'City'}
            </button>
            {selected && activeMatchCount === 0 && (
              <button
                type="button"
                onClick={onPostJob}
                className="min-h-[42px] px-4 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-accent)] text-xs font-semibold text-[var(--hg-fg)] cursor-pointer whitespace-nowrap"
              >
                Post a Job Here
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Right Grid: Automatically shows areas/cities for typed location (e.g., Hazratganj, Aminabad for Lucknow; Zurich, Geneva for Switzerland) */}
      <div className="lg:col-span-7 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[var(--hg-muted-fg)]">
            {showDynamicCards
              ? `Areas & cities matching “${query.trim()}” (${formatTwoDigit(suggestions.length)})`
              : 'Active hubs on Hireginie right now — or type any city above'}
          </p>
          {showDynamicCards && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelected(null);
                setSuggestions([]);
                setHasSearched(false);
              }}
              className="text-xs font-semibold text-[var(--hg-primary)] hover:underline cursor-pointer"
            >
              Show default hubs
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {showDynamicCards
            ? suggestions.slice(0, 8).map((item) => {
                const isSelected = selected?.id === item.id;
                const roleCount = countMatchingJobs(item.name, item.city);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelected(item);
                      setDropdownOpen(false);
                    }}
                    className={`text-left rounded-[10px] border p-4 transition-all cursor-pointer space-y-1 flex flex-col justify-between ${
                      isSelected
                        ? 'border-[var(--hg-accent)]/50 bg-[var(--hg-accent-soft)] shadow-sm'
                        : 'border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif-display text-base font-semibold text-[var(--hg-fg)] truncate">
                        {item.name}
                      </span>
                      <span
                        className={`font-mono-tabular text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                          roleCount > 0 ? 'text-[var(--hg-accent)]' : 'text-[var(--hg-muted-fg)]'
                        }`}
                      >
                        {roleCount > 0 ? `${formatTwoDigit(roleCount)} roles` : 'Select area'}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--hg-muted-fg)] truncate">
                      {item.city && item.city !== item.name ? `${item.city}, ` : ''}
                      {item.country}
                    </p>
                  </button>
                );
              })
            : hubs.map((hub) => {
                const isSelected = !selected && hubs[0]?.name === hub.name;
                return (
                  <button
                    key={hub.name}
                    type="button"
                    onClick={() => {
                      setSelected({
                        id: `hub:${hub.name}`,
                        name: hub.name,
                        city: hub.city,
                        country: 'India',
                        displayName: `${hub.name}, ${hub.city}`,
                        kind: 'neighborhood',
                        source: 'directory',
                      });
                    }}
                    className={`text-left rounded-[10px] border p-4 sm:p-5 transition-all cursor-pointer space-y-1.5 flex flex-col justify-between ${
                      isSelected
                        ? 'border-[var(--hg-accent)]/40 bg-[var(--hg-accent-soft)] shadow-sm'
                        : 'border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif-display text-lg font-semibold text-[var(--hg-fg)]">
                        {hub.name}
                      </span>
                      <span
                        className={`font-mono-tabular text-xs font-semibold whitespace-nowrap shrink-0 ${
                          isSelected ? 'text-[var(--hg-accent)]' : 'text-[var(--hg-muted-fg)]'
                        }`}
                      >
                        {formatTwoDigit(hub.liveRoles)} roles
                      </span>
                    </div>
                    <p className="text-xs text-[var(--hg-muted-fg)]">{hub.city}</p>
                    <p className="text-[11px] text-[var(--hg-muted-fg)]">{hub.highlight}</p>
                  </button>
                );
              })}
        </div>
      </div>
    </div>
  );
}
