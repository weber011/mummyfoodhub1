/**
 * Canonical Noida Sector 106 delivery configuration (5 km radius + nearby supported zones).
 * Kitchen Origin: Sector 106, Noida (28.5357° N, 77.3926° E)
 *
 * Updated Delivery Charge Tiers (doubled from ₹5/₹10/₹15-20):
 * - Zone 1 (<= 4 km): ₹10 per item
 * - Zone 2 (<= 7 km): ₹20 per item
 * - Zone 3 (<= 10 km): ₹30 per item
 * - Beyond 10 km: Not deliverable
 */

export const KITCHEN_ORIGIN = {
  lat: 28.5357,
  lng: 77.3926,
  label: "Sector 106, Noida, UP",
} as const;

export const MAX_DELIVERY_RADIUS_KM = 10;

export interface SectorOption {
  value: string;
  label: string;
  charge: number;
  approxKm: number;
  lat?: number;
  lng?: number;
}

export const SECTOR_OPTIONS: SectorOption[] = [
  // Immediate / Adjoining (0 - 2.5 km) — ₹10
  { value: "106", label: "Sector 106 (Kitchen Hub)", charge: 10, approxKm: 0.5, lat: 28.5357, lng: 77.3926 },
  { value: "105", label: "Sector 105", charge: 10, approxKm: 1.2, lat: 28.5432, lng: 77.3812 },
  { value: "104", label: "Sector 104", charge: 10, approxKm: 2.0, lat: 28.5471, lng: 77.3728 },
  { value: "107", label: "Sector 107", charge: 10, approxKm: 2.2, lat: 28.5498, lng: 77.3965 },
  { value: "108", label: "Sector 108", charge: 10, approxKm: 2.4, lat: 28.5364, lng: 77.3788 },
  { value: "110", label: "Sector 110", charge: 10, approxKm: 2.5, lat: 28.5352, lng: 77.3982 },
  { value: "Hajipur", label: "Hajipur (Sec 104/106)", charge: 10, approxKm: 1.5, lat: 28.5415, lng: 77.3774 },
  { value: "Gejha", label: "Gejha (Sec 93/106)", charge: 10, approxKm: 2.4, lat: 28.5262, lng: 77.3895 },

  // Nearby (2.5 - 4 km) — ₹20
  { value: "81", label: "Sector 81", charge: 20, approxKm: 2.8, lat: 28.5331, lng: 77.4122 },
  { value: "82", label: "Sector 82", charge: 20, approxKm: 2.7, lat: 28.5322, lng: 77.4024 },
  { value: "83", label: "Sector 83 (NSEZ)", charge: 20, approxKm: 3.0, lat: 28.5261, lng: 77.4085 },
  { value: "84", label: "Sector 84", charge: 20, approxKm: 3.5, lat: 28.5218, lng: 77.4112 },
  { value: "85", label: "Sector 85", charge: 20, approxKm: 3.8, lat: 28.5194, lng: 77.4152 },
  { value: "86", label: "Sector 86", charge: 20, approxKm: 3.8, lat: 28.5236, lng: 77.4184 },
  { value: "87", label: "Sector 87", charge: 20, approxKm: 4.0, lat: 28.5315, lng: 77.4202 },
  { value: "88", label: "Sector 88", charge: 20, approxKm: 4.0, lat: 28.5378, lng: 77.4231 },
  { value: "90", label: "Sector 90", charge: 20, approxKm: 4.0, lat: 28.5112, lng: 77.4084 },
  { value: "92", label: "Sector 92", charge: 20, approxKm: 3.4, lat: 28.5158, lng: 77.3924 },
  { value: "93", label: "Sector 93", charge: 20, approxKm: 3.2, lat: 28.5212, lng: 77.3822 },
  { value: "93A", label: "Sector 93A", charge: 20, approxKm: 3.5, lat: 28.5162, lng: 77.3812 },
  { value: "93B", label: "Sector 93B", charge: 20, approxKm: 3.6, lat: 28.5218, lng: 77.3775 },
  { value: "100", label: "Sector 100", charge: 20, approxKm: 3.5, lat: 28.5542, lng: 77.3782 },
  { value: "101", label: "Sector 101", charge: 20, approxKm: 3.6, lat: 28.5562, lng: 77.3915 },
  { value: "102", label: "Sector 102", charge: 20, approxKm: 3.0, lat: 28.5521, lng: 77.4018 },
  { value: "109", label: "Sector 109", charge: 20, approxKm: 3.2, lat: 28.5368, lng: 77.3672 },
  { value: "111", label: "Sector 111", charge: 20, approxKm: 3.6, lat: 28.5458, lng: 77.4055 },
  { value: "112", label: "Sector 112", charge: 20, approxKm: 3.9, lat: 28.5515, lng: 77.4125 },
  { value: "113", label: "Sector 113", charge: 20, approxKm: 4.0, lat: 28.5625, lng: 77.4062 },
  { value: "128", label: "Sector 128", charge: 20, approxKm: 3.9, lat: 28.5228, lng: 77.3602 },
  { value: "129", label: "Sector 129", charge: 20, approxKm: 4.0, lat: 28.5152, lng: 77.3682 },
  { value: "130", label: "Sector 130", charge: 20, approxKm: 3.8, lat: 28.5105, lng: 77.3742 },
  { value: "131", label: "Sector 131", charge: 20, approxKm: 3.9, lat: 28.5065, lng: 77.3782 },
  { value: "132", label: "Sector 132", charge: 20, approxKm: 3.6, lat: 28.5095, lng: 77.3865 },
  { value: "133", label: "Sector 133", charge: 20, approxKm: 3.5, lat: 28.5048, lng: 77.3812 },
  { value: "Bhangel", label: "Bhangel / Salarpur", charge: 20, approxKm: 3.0, lat: 28.5418, lng: 77.3924 },

  // Outer 4 - 5+ km Radius — ₹30
  { value: "47", label: "Sector 47", charge: 30, approxKm: 4.5, lat: 28.5592, lng: 77.3712 },
  { value: "48", label: "Sector 48", charge: 30, approxKm: 4.6, lat: 28.5622, lng: 77.3682 },
  { value: "49", label: "Sector 49", charge: 30, approxKm: 4.8, lat: 28.5642, lng: 77.3812 },
  { value: "75", label: "Sector 75", charge: 30, approxKm: 4.7, lat: 28.5702, lng: 77.3852 },
  { value: "76", label: "Sector 76", charge: 30, approxKm: 4.8, lat: 28.5692, lng: 77.3922 },
  { value: "77", label: "Sector 77", charge: 30, approxKm: 4.9, lat: 28.5672, lng: 77.3982 },
  { value: "78", label: "Sector 78", charge: 30, approxKm: 5.0, lat: 28.5672, lng: 77.4022 },
  { value: "79", label: "Sector 79", charge: 30, approxKm: 5.0, lat: 28.5612, lng: 77.4122 },
  { value: "134", label: "Sector 134", charge: 30, approxKm: 4.5, lat: 28.5008, lng: 77.3852 },
  { value: "135", label: "Sector 135", charge: 30, approxKm: 5.0, lat: 28.4975, lng: 77.4012 },
  { value: "136", label: "Sector 136", charge: 30, approxKm: 5.0, lat: 28.5015, lng: 77.4072 },
  { value: "137", label: "Sector 137", charge: 30, approxKm: 5.0, lat: 28.5065, lng: 77.4102 },
];

export const SECTOR_CHARGES: Record<string, number> = Object.fromEntries(
  SECTOR_OPTIONS.map((s) => [s.value, s.charge])
);

/**
 * Haversine distance in kilometers between two coordinates.
 */
export function getDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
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
 * Calculate per-item base delivery charge from measured distance (or -1 if out of range).
 * Tiers increased from ₹5/₹10/₹20 -> ₹10/₹20/₹30.
 */
export function getDeliveryChargeByDistance(distanceKm: number): number {
  if (distanceKm <= 4) return 10;
  if (distanceKm <= 7) return 20;
  if (distanceKm <= MAX_DELIVERY_RADIUS_KM) return 30;
  return -1;
}

export function buildGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

/**
 * Finds the nearest supported Noida sector for a customer's GPS coordinates.
 */
export function suggestNearestSector(lat: number, lng: number): SectorOption {
  let best = SECTOR_OPTIONS[0];
  let bestDist = Infinity;
  for (const s of SECTOR_OPTIONS) {
    if (typeof s.lat === 'number' && typeof s.lng === 'number') {
      const d = getDistanceKm(lat, lng, s.lat, s.lng);
      if (d < bestDist) {
        bestDist = d;
        best = s;
      }
    }
  }
  return best;
}
