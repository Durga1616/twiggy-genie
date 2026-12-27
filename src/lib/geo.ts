export const CITY_COORDS: Record<string, { lat: number; lng: number; defaultAddress: string }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946, defaultAddress: 'Indiranagar 100ft Rd, Bengaluru' },
  Mumbai: { lat: 19.076, lng: 72.8777, defaultAddress: 'Bandra West, Linking Rd, Mumbai' },
  Delhi: { lat: 28.6139, lng: 77.209, defaultAddress: 'Connaught Place, New Delhi' },
  Hyderabad: { lat: 17.385, lng: 78.4867, defaultAddress: 'Jubilee Hills, Road No 36, Hyderabad' },
  Chennai: { lat: 13.0827, lng: 80.2707, defaultAddress: 'T. Nagar, Usman Rd, Chennai' },
  Pune: { lat: 18.5204, lng: 73.8567, defaultAddress: 'Koregaon Park, Lane 7, Pune' },
};

export function getCityDefaults(city?: string) {
  if (!city) return { city: 'Bengaluru', ...CITY_COORDS.Bengaluru };
  const normalized = Object.keys(CITY_COORDS).find(
    (c) => c.toLowerCase() === city.trim().toLowerCase()
  );
  if (normalized) {
    return { city: normalized, ...CITY_COORDS[normalized] };
  }
  return { city: 'Bengaluru', ...CITY_COORDS.Bengaluru };
}

/**
 * Haversine distance in kilometers between two lat/lng coordinates.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Travel time model for Indian metro traffic:
 * 4 min pickup/handoff + ~2.5 min per km (capped reasonably for intra-city demo).
 */
export function estimateTravelMinutes(distanceKm: number): number {
  const clamped = Math.max(0.5, Math.min(distanceKm, 20));
  return Math.round(4 + clamped * 2.2);
}

/**
 * ETA = prep_minutes + distance-based travel time.
 */
export function estimateEtaMinutes(prepMinutes: number, distanceKm: number): number {
  return Math.max(8, Math.round(prepMinutes) + estimateTravelMinutes(distanceKm));
}
