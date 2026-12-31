export const COMPASS_DIRECTIONS = [
  'North',
  'Northeast',
  'East',
  'Southeast',
  'South',
  'Southwest',
  'West',
  'Northwest',
] as const;

export type CompassDirection = (typeof COMPASS_DIRECTIONS)[number] | 'Unverified';

export interface KitchenOrigin {
  lat: number;
  lng: number;
  label: string;
}

export const DEFAULT_KITCHEN_ORIGIN: KitchenOrigin = {
  lat: Number(process.env.KITCHEN_LAT || 28.5357),
  lng: Number(process.env.KITCHEN_LNG || 77.3926),
  label: process.env.KITCHEN_LABEL || 'Sector 106, Noida, UP',
};

/**
 * Haversine distance in km between two coordinates (rounded to 2 decimals).
 */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Initial geographic bearing (0..360 deg clockwise from true North) from kitchen to customer.
 */
export function calculateBearingDeg(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): number {
  const lat1 = (fromLat * Math.PI) / 180;
  const lat2 = (toLat * Math.PI) / 180;
  const dLon = ((toLng - fromLng) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

export function bearingToDirection(bearingDeg: number): (typeof COMPASS_DIRECTIONS)[number] {
  const index = Math.round(((bearingDeg % 360) + 360) % 360 / 45) % 8;
  return COMPASS_DIRECTIONS[index];
}

export function analyzeCustomerGeo(
  rawLat: unknown,
  rawLng: unknown,
  existingDistanceKm?: unknown,
  kitchen: KitchenOrigin = DEFAULT_KITCHEN_ORIGIN
): {
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  directionFromKitchen: CompassDirection;
  locationVerified: boolean;
} {
  const lat = Number(rawLat);
  const lng = Number(rawLng);
  const validCoords =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat !== 0 &&
    lng !== 0 &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;

  if (!validCoords) {
    const fallbackDist = Number(existingDistanceKm);
    return {
      latitude: null,
      longitude: null,
      distanceKm: Number.isFinite(fallbackDist) && fallbackDist > 0 ? fallbackDist : null,
      directionFromKitchen: 'Unverified',
      locationVerified: false,
    };
  }

  const dist =
    Number.isFinite(Number(existingDistanceKm)) && Number(existingDistanceKm) > 0
      ? Math.round(Number(existingDistanceKm) * 100) / 100
      : calculateDistanceKm(kitchen.lat, kitchen.lng, lat, lng);

  // If coordinates are within 80 meters of the kitchen hub, still return valid bearing
  const bearing = calculateBearingDeg(kitchen.lat, kitchen.lng, lat, lng);
  const direction = bearingToDirection(bearing);

  return {
    latitude: lat,
    longitude: lng,
    distanceKm: dist,
    directionFromKitchen: direction,
    locationVerified: true,
  };
}

/**
 * Normalizes Noida sector strings (e.g. "104" -> "Sector 104", "93A" -> "Sector 93A",
 * "Hajipur" -> "Hajipur", or extracts "Sector XX" from freeform address).
 */
export function normalizeNoidaSector(rawSector?: string | null, address?: string | null): {
  sector: string;
  locality: string | null;
} {
  const trimmed = (rawSector || '').trim();
  const addr = (address || '').trim();

  let sector = '';
  if (trimmed) {
    if (/^\d{1,3}[a-zA-Z]?$/.test(trimmed)) {
      sector = `Sector ${trimmed.toUpperCase()}`;
    } else if (/^sec(tor)?[\s\-]*(\d{1,3}[a-zA-Z]?)/i.test(trimmed)) {
      const m = trimmed.match(/^sec(?:tor)?[\s\-]*(\d{1,3}[a-zA-Z]?)/i);
      sector = m ? `Sector ${m[1].toUpperCase()}` : trimmed;
    } else {
      sector = trimmed.replace(/,\s*Noida$/i, '').trim();
    }
  } else if (addr) {
    const m = addr.match(/\bsec(?:tor)?[\s\-]*(\d{1,3}[a-zA-Z]?)\b/i);
    if (m) {
      sector = `Sector ${m[1].toUpperCase()}`;
    } else if (/\bhajipur\b/i.test(addr)) {
      sector = 'Hajipur';
    } else if (/\bgejha\b/i.test(addr)) {
      sector = 'Gejha';
    } else if (/\bbhangel\b/i.test(addr)) {
      sector = 'Bhangel';
    } else if (/\bsalarpur\b/i.test(addr)) {
      sector = 'Salarpur';
    }
  }

  let locality: string | null = null;
  if (addr) {
    // Extract society/locality hint like "ATS One Hamlet" or "Eldeco Utopia"
    const parts = addr
      .split(',')
      .map((s) => s.trim())
      .filter((p) => p && !/^noida$/i.test(p) && !/^uttar pradesh$/i.test(p) && !/^\d{6}$/.test(p));
    if (parts.length >= 2) {
      locality = parts.find((p) => !/^sec(tor)?\s*\d+/i.test(p) && !/^(flat|house|h\.?no|tower|plot)/i.test(p)) || parts[1];
    }
  }

  return {
    sector: sector || 'Unverified Sector',
    locality,
  };
}
