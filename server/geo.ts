export interface GeoSuggestion {
  id: string;
  name: string;
  city: string;
  region?: string;
  country: string;
  displayName: string;
  kind: 'neighborhood' | 'city' | 'address';
  lat?: number;
  lng?: number;
  source: 'directory' | 'osm';
}

interface DirectoryPlace {
  city: string;
  region: string;
  country: string;
  aliases?: string[];
  lat: number;
  lng: number;
  areas: string[];
  areaCoords?: Record<string, [number, number]>;
}

/**
 * Curated global & Indian city-to-neighborhood directory so typing a city or country
 * (such as "Lucknow" or "Switzerland") immediately yields accurate, clickable
 * neighborhoods/cities even before the live OpenStreetMap request finishes.
 */
const LOCATION_DIRECTORY: DirectoryPlace[] = [
  {
    city: 'Lucknow',
    region: 'Uttar Pradesh',
    country: 'India',
    aliases: ['lko'],
    lat: 26.8467,
    lng: 80.9462,
    areas: [
      'Hazratganj',
      'Aminabad',
      'Gomti Nagar',
      'Vibhuti Khand',
      'Indira Nagar',
      'Aliganj',
      'Charbagh',
      'Mahanagar',
      'Ashiyana',
      'Rajajipuram',
    ],
    areaCoords: {
      Hazratganj: [26.8544, 80.9462],
      Aminabad: [26.8482, 80.9277],
      'Gomti Nagar': [26.8505, 80.9999],
      'Vibhuti Khand': [26.8634, 81.0079],
      'Indira Nagar': [26.8837, 80.9916],
      Aliganj: [26.8926, 80.9436],
      Charbagh: [26.8318, 80.9191],
      Mahanagar: [26.8758, 80.9554],
      Ashiyana: [26.7916, 80.9154],
      Rajajipuram: [26.8489, 80.8856],
    },
  },
  {
    city: 'Bengaluru',
    region: 'Karnataka',
    country: 'India',
    aliases: ['bangalore', 'blr'],
    lat: 12.9716,
    lng: 77.5946,
    areas: [
      'Indiranagar',
      'Koramangala',
      'Whitefield',
      'HSR Layout',
      'MG Road',
      'Electronic City',
      'Bellandur',
      'Jayanagar',
      'Hebbal',
      'Marathahalli',
    ],
  },
  {
    city: 'Mumbai',
    region: 'Maharashtra',
    country: 'India',
    aliases: ['bombay'],
    lat: 19.076,
    lng: 72.8777,
    areas: [
      'Bandra Kurla Complex (BKC)',
      'Andheri East',
      'Lower Parel',
      'Powai',
      'Nariman Point',
      'Malad West',
      'Goregaon',
      'Thane West',
      'Navi Mumbai',
      'Dadar',
    ],
  },
  {
    city: 'Hyderabad',
    region: 'Telangana',
    country: 'India',
    aliases: ['hyd'],
    lat: 17.385,
    lng: 78.4867,
    areas: [
      'HITEC City',
      'Gachibowli',
      'Madhapur',
      'Jubilee Hills',
      'Banjara Hills',
      'Kondapur',
      'Kukatpally',
      'Begumpet',
      'Financial District',
    ],
  },
  {
    city: 'Delhi NCR',
    region: 'Delhi',
    country: 'India',
    aliases: ['delhi', 'new delhi', 'ncr'],
    lat: 28.6139,
    lng: 77.209,
    areas: [
      'Connaught Place',
      'Cyber City, Gurugram',
      'Golf Course Road, Gurugram',
      'Sector 62, Noida',
      'Sector 18, Noida',
      'Saket',
      'Nehru Place',
      'Aerocity',
    ],
  },
  {
    city: 'Gurugram',
    region: 'Haryana',
    country: 'India',
    aliases: ['gurgaon'],
    lat: 28.4595,
    lng: 77.0266,
    areas: [
      'DLF Cyber City',
      'Golf Course Road',
      'Udyog Vihar',
      'MG Road',
      'Sohna Road',
      'Sector 44',
      'Sector 29',
    ],
  },
  {
    city: 'Noida',
    region: 'Uttar Pradesh',
    country: 'India',
    lat: 28.5355,
    lng: 77.391,
    areas: [
      'Sector 62',
      'Sector 18',
      'Sector 16',
      'Sector 125',
      'Sector 135',
      'Noida Expressway',
      'Greater Noida',
    ],
  },
  {
    city: 'Pune',
    region: 'Maharashtra',
    country: 'India',
    lat: 18.5204,
    lng: 73.8567,
    areas: [
      'Hinjawadi',
      'Kharadi',
      'Magarpatta City',
      'Baner',
      'Viman Nagar',
      'Koregaon Park',
      'Aundh',
      'Wakad',
    ],
  },
  {
    city: 'Chennai',
    region: 'Tamil Nadu',
    country: 'India',
    lat: 13.0827,
    lng: 80.2707,
    areas: [
      'OMR (IT Corridor)',
      'Guindy',
      'T. Nagar',
      'Adyar',
      'Velachery',
      'Anna Nagar',
      'Sholinganallur',
      'Nungambakkam',
    ],
  },
  {
    city: 'Kolkata',
    region: 'West Bengal',
    country: 'India',
    lat: 22.5726,
    lng: 88.3639,
    areas: [
      'Salt Lake Sector V',
      'New Town',
      'Park Street',
      'Esplanade',
      'Ballygunge',
      'Howrah',
      'Rajarhat',
    ],
  },
  {
    city: 'Ahmedabad',
    region: 'Gujarat',
    country: 'India',
    lat: 23.0225,
    lng: 72.5714,
    areas: [
      'SG Highway',
      'Prahlad Nagar',
      'Navrangpura',
      'GIFT City',
      'Satellite',
      'Bodakdev',
      'CG Road',
    ],
  },
  {
    city: 'Jaipur',
    region: 'Rajasthan',
    country: 'India',
    lat: 26.9124,
    lng: 75.7873,
    areas: [
      'Malviya Nagar',
      'Vaishali Nagar',
      'Mansarovar',
      'C-Scheme',
      'Sitapura',
      'Raja Park',
      'MI Road',
    ],
  },
  {
    city: 'Kanpur',
    region: 'Uttar Pradesh',
    country: 'India',
    lat: 26.4499,
    lng: 80.3319,
    areas: ['Civil Lines', 'Swaroop Nagar', 'Kakadeo', 'Govind Nagar', 'Kidwai Nagar', 'Gumti No. 5'],
  },
  {
    city: 'Varanasi',
    region: 'Uttar Pradesh',
    country: 'India',
    lat: 25.3176,
    lng: 82.9739,
    areas: ['Sigra', 'Lanka', 'Cantonment', 'Godowlia', 'Bhelupur', 'Shivpur'],
  },
  {
    city: 'Indore',
    region: 'Madhya Pradesh',
    country: 'India',
    lat: 22.7196,
    lng: 75.8577,
    areas: ['Vijay Nagar', 'Palasia', 'Super Corridor', 'AB Road', 'Bhawar Kuan', 'Rajendra Nagar'],
  },
  {
    city: 'Chandigarh',
    region: 'Chandigarh',
    country: 'India',
    lat: 30.7333,
    lng: 76.7794,
    areas: ['Sector 17', 'IT Park', 'Sector 22', 'Sector 35', 'Mohali Phase 8', 'Panchkula'],
  },
  {
    city: 'Kochi',
    region: 'Kerala',
    country: 'India',
    lat: 9.9312,
    lng: 76.2673,
    areas: ['Infopark Kakkanad', 'MG Road', 'Edappally', 'Marine Drive', 'Kalamassery', 'Vyttila'],
  },
  {
    city: 'Switzerland',
    region: 'Switzerland',
    country: 'Switzerland',
    aliases: ['swiss', 'ch', 'schweiz'],
    lat: 47.3769,
    lng: 8.5417,
    areas: ['Zurich', 'Geneva', 'Basel', 'Bern', 'Lausanne', 'Zug', 'Lucerne', 'Winterthur'],
    areaCoords: {
      Zurich: [47.3769, 8.5417],
      Geneva: [46.2044, 6.1432],
      Basel: [47.5596, 7.5886],
      Bern: [46.948, 7.4474],
      Lausanne: [46.5197, 6.6323],
      Zug: [47.1662, 8.5155],
      Lucerne: [47.0502, 8.3093],
      Winterthur: [47.4988, 8.7237],
    },
  },
  {
    city: 'Zurich',
    region: 'Canton of Zurich',
    country: 'Switzerland',
    lat: 47.3769,
    lng: 8.5417,
    areas: ['Altstadt', 'Zurich West', 'Oerlikon', 'Enge', 'Seefeld', 'Wiedikon'],
  },
  {
    city: 'Geneva',
    region: 'Canton of Geneva',
    country: 'Switzerland',
    lat: 46.2044,
    lng: 6.1432,
    areas: ['Paquis', 'Eaux-Vives', 'Carouge', 'Plainpalais', 'Nations', 'Meyrin'],
  },
  {
    city: 'London',
    region: 'Greater London',
    country: 'United Kingdom',
    aliases: ['uk', 'united kingdom'],
    lat: 51.5072,
    lng: -0.1276,
    areas: [
      'Canary Wharf',
      'Shoreditch',
      'City of London',
      'Soho',
      'Paddington',
      'Kings Cross',
      'Westminster',
      'Camden',
    ],
  },
  {
    city: 'Dubai',
    region: 'Dubai',
    country: 'United Arab Emirates',
    aliases: ['uae'],
    lat: 25.2048,
    lng: 55.2708,
    areas: [
      'Downtown Dubai',
      'Dubai Marina',
      'Business Bay',
      'DIFC',
      'Dubai Internet City',
      'JLT',
      'Deira',
    ],
  },
  {
    city: 'Singapore',
    region: 'Singapore',
    country: 'Singapore',
    lat: 1.3521,
    lng: 103.8198,
    areas: ['Marina Bay', 'Raffles Place', 'One-North', 'Orchard', 'Tampines', 'Jurong East'],
  },
  {
    city: 'New York',
    region: 'New York',
    country: 'United States',
    aliases: ['nyc', 'usa', 'united states'],
    lat: 40.7128,
    lng: -74.006,
    areas: ['Manhattan', 'Brooklyn', 'Midtown', 'SoHo', 'Financial District', 'Queens'],
  },
];

const suggestCache = new Map<string, { expiresAt: number; items: GeoSuggestion[] }>();
const reverseCache = new Map<string, { expiresAt: number; item: GeoSuggestion | null }>();
const CACHE_TTL_MS = 30 * 60 * 1000;

function matchDirectory(rawQuery: string): GeoSuggestion[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) {
    return LOCATION_DIRECTORY.slice(0, 6).flatMap((p) =>
      p.areas.slice(0, 1).map((area) => ({
        id: `dir:${p.city}:${area}`,
        name: area,
        city: p.city,
        region: p.region,
        country: p.country,
        displayName: `${area}, ${p.city}, ${p.country}`,
        kind: 'neighborhood' as const,
        lat: p.lat,
        lng: p.lng,
        source: 'directory' as const,
      }))
    );
  }

  const results: GeoSuggestion[] = [];
  const seen = new Set<string>();
  const push = (item: GeoSuggestion) => {
    const key = `${item.name.toLowerCase()}|${item.city.toLowerCase()}|${item.country.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  for (const place of LOCATION_DIRECTORY) {
    const cityLower = place.city.toLowerCase();
    const countryLower = place.country.toLowerCase();
    const regionLower = place.region.toLowerCase();
    const aliasMatch = (place.aliases || []).some((a) => a.toLowerCase().includes(q));
    const matchesCityOrCountry =
      cityLower.includes(q) ||
      q.includes(cityLower) ||
      countryLower.includes(q) ||
      regionLower.includes(q) ||
      aliasMatch;

    if (matchesCityOrCountry) {
      for (const area of place.areas) {
        const isCountryOnly = place.city === place.country;
        const coords = place.areaCoords?.[area];
        push({
          id: `dir:${place.city}:${area}`,
          name: area,
          city: isCountryOnly ? area : place.city,
          region: place.region,
          country: place.country,
          displayName: isCountryOnly
            ? `${area}, ${place.country}`
            : `${area}, ${place.city}, ${place.country}`,
          kind: isCountryOnly ? 'city' : 'neighborhood',
          lat: coords ? coords[0] : place.lat,
          lng: coords ? coords[1] : place.lng,
          source: 'directory',
        });
      }
      continue;
    }

    for (const area of place.areas) {
      if (area.toLowerCase().includes(q)) {
        const isCountryOnly = place.city === place.country;
        const coords = place.areaCoords?.[area];
        push({
          id: `dir:${place.city}:${area}`,
          name: area,
          city: isCountryOnly ? area : place.city,
          region: place.region,
          country: place.country,
          displayName: isCountryOnly
            ? `${area}, ${place.country}`
            : `${area}, ${place.city}, ${place.country}`,
          kind: isCountryOnly ? 'city' : 'neighborhood',
          lat: coords ? coords[0] : place.lat,
          lng: coords ? coords[1] : place.lng,
          source: 'directory',
        });
      }
    }
  }

  return results.slice(0, 12);
}

function mapOsmItemToSuggestion(row: any): GeoSuggestion | null {
  if (!row || typeof row !== 'object') return null;
  const addr = row.address || {};
  const name =
    addr.suburb ||
    addr.neighbourhood ||
    addr.city_district ||
    addr.quarter ||
    addr.town ||
    addr.village ||
    addr.city ||
    addr.municipality ||
    addr.county ||
    addr.state ||
    String(row.name || '').trim() ||
    String(row.display_name || '').split(',')[0]?.trim();

  if (!name) return null;

  const city =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    addr.state_district ||
    addr.county ||
    addr.state ||
    name;
  const region = addr.state || addr.region || '';
  const country = addr.country || '';
  const kind: GeoSuggestion['kind'] =
    addr.suburb || addr.neighbourhood || addr.city_district || addr.quarter
      ? 'neighborhood'
      : addr.city || addr.town || addr.village || addr.municipality
      ? 'city'
      : 'address';

  const parts = [name];
  if (city && city.toLowerCase() !== name.toLowerCase()) parts.push(city);
  if (country && country.toLowerCase() !== city.toLowerCase()) parts.push(country);

  const lat = Number(row.lat);
  const lng = Number(row.lon);

  return {
    id: `osm:${row.place_id || `${name}-${city}-${country}`}`,
    name: String(name),
    city: String(city),
    region: region ? String(region) : undefined,
    country: String(country || 'Global'),
    displayName: parts.join(', '),
    kind,
    lat: Number.isFinite(lat) ? lat : undefined,
    lng: Number.isFinite(lng) ? lng : undefined,
    source: 'osm',
  };
}

export async function suggestLocations(rawQuery: string): Promise<GeoSuggestion[]> {
  const query = rawQuery.trim().slice(0, 120);
  const dirMatches = matchDirectory(query);
  if (query.length < 2) {
    return dirMatches;
  }

  const cacheKey = query.toLowerCase();
  const cached = suggestCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const merged: GeoSuggestion[] = [...dirMatches];
  const seen = new Set(
    merged.map((m) => `${m.name.toLowerCase()}|${m.city.toLowerCase()}`)
  );

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&q=${encodeURIComponent(
      query
    )}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'HireginieJobBoard/2.0 (location-search)',
        'Accept-Language': 'en',
      },
    });
    clearTimeout(timer);

    if (res.ok) {
      const rows = (await res.json()) as any[];
      if (Array.isArray(rows)) {
        for (const row of rows) {
          const mapped = mapOsmItemToSuggestion(row);
          if (!mapped) continue;
          const key = `${mapped.name.toLowerCase()}|${mapped.city.toLowerCase()}`;
          if (seen.has(key)) continue;
          seen.add(key);
          merged.push(mapped);
        }
      }
    }
  } catch {
    // Gracefully keep curated directory suggestions if OSM is unreachable or times out
  }

  const finalItems = merged.slice(0, 12);
  suggestCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, items: finalItems });
  return finalItems;
}

export async function reverseGeocodeLocation(
  lat: number,
  lng: number
): Promise<{ location: GeoSuggestion | null; nearby: GeoSuggestion[] }> {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = reverseCache.get(key);
  let location: GeoSuggestion | null = cached && cached.expiresAt > Date.now() ? cached.item : null;

  if (!cached || cached.expiresAt <= Date.now()) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=14&lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lng))}`;
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'HireginieJobBoard/2.0 (location-reverse)',
          'Accept-Language': 'en',
        },
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        location = mapOsmItemToSuggestion(data);
        reverseCache.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, item: location });
      }
    } catch {
      location = null;
    }
  }

  let nearby: GeoSuggestion[] = [];
  if (location?.city) {
    nearby = await suggestLocations(location.city);
  } else if (location?.country) {
    nearby = await suggestLocations(location.country);
  }

  return { location, nearby };
}
