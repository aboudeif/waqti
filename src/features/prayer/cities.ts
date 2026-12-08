import { MS_PER_MINUTE, MS_PER_SECOND } from '../../lib/time/timeConstants'

/**
 * City table (doc 03 §7, FR-D3). Data only — never hardcoded prayer times.
 * Default: Alexandria { lat: 31.1975, lon: 29.8925, timeZone: 'Africa/Cairo' }.
 * A city entry may also be created from geolocation coordinates via
 * customCity() / findNearestCity().
 */

/** Mean Earth radius, kilometres (haversine). */
const EARTH_RADIUS_KM = 6371
/** Geolocation request budget: 10 s to answer, 1 min cached position. */
const GEOLOCATION_TIMEOUT_MS = 10 * MS_PER_SECOND
const GEOLOCATION_MAX_AGE_MS = MS_PER_MINUTE

export interface City {
  id: string
  name_en: string
  name_ar: string
  lat: number
  lon: number
  timeZone: string
}

export const DEFAULT_CITY_ID = 'alexandria'

export const CITIES: City[] = [
  {
    id: 'alexandria',
    name_en: 'Alexandria',
    name_ar: 'الإسكندرية',
    lat: 31.1975,
    lon: 29.8925,
    timeZone: 'Africa/Cairo',
  },
  {
    id: 'cairo',
    name_en: 'Cairo',
    name_ar: 'القاهرة',
    lat: 30.0444,
    lon: 31.2357,
    timeZone: 'Africa/Cairo',
  },
  {
    id: 'giza',
    name_en: 'Giza',
    name_ar: 'الجيزة',
    lat: 30.0131,
    lon: 31.2089,
    timeZone: 'Africa/Cairo',
  },
  {
    id: 'luxor',
    name_en: 'Luxor',
    name_ar: 'الأقصر',
    lat: 25.6872,
    lon: 32.6396,
    timeZone: 'Africa/Cairo',
  },
  {
    id: 'aswan',
    name_en: 'Aswan',
    name_ar: 'أسوان',
    lat: 24.0889,
    lon: 32.8998,
    timeZone: 'Africa/Cairo',
  },
  {
    id: 'hurghada',
    name_en: 'Hurghada',
    name_ar: 'الغردقة',
    lat: 27.2579,
    lon: 33.8116,
    timeZone: 'Africa/Cairo',
  },
  {
    id: 'sharm-el-sheikh',
    name_en: 'Sharm El Sheikh',
    name_ar: 'شرم الشيخ',
    lat: 27.9158,
    lon: 34.3299,
    timeZone: 'Africa/Cairo',
  },
  {
    id: 'port-said',
    name_en: 'Port Said',
    name_ar: 'بورسعيد',
    lat: 31.2653,
    lon: 32.3019,
    timeZone: 'Africa/Cairo',
  },
  {
    id: 'makkah',
    name_en: 'Makkah',
    name_ar: 'مكة المكرمة',
    lat: 21.4225,
    lon: 39.8262,
    timeZone: 'Asia/Riyadh',
  },
  {
    id: 'madinah',
    name_en: 'Madinah',
    name_ar: 'المدينة المنورة',
    lat: 24.5247,
    lon: 39.5692,
    timeZone: 'Asia/Riyadh',
  },
  {
    id: 'dubai',
    name_en: 'Dubai',
    name_ar: 'دبي',
    lat: 25.2048,
    lon: 55.2708,
    timeZone: 'Asia/Dubai',
  },
  {
    id: 'istanbul',
    name_en: 'Istanbul',
    name_ar: 'إسطنبول',
    lat: 41.0082,
    lon: 28.9784,
    timeZone: 'Europe/Istanbul',
  },
  {
    id: 'london',
    name_en: 'London',
    name_ar: 'لندن',
    lat: 51.5074,
    lon: -0.1278,
    timeZone: 'Europe/London',
  },
  {
    id: 'new-york',
    name_en: 'New York',
    name_ar: 'نيويورك',
    lat: 40.7128,
    lon: -74.006,
    timeZone: 'America/New_York',
  },
]

export function getCity(cityId: string): City | undefined {
  return CITIES.find((c) => c.id === cityId)
}

export function getCityOrDefault(cityId: string | undefined): City {
  return (cityId ? getCity(cityId) : undefined) ?? getCity(DEFAULT_CITY_ID)!
}

export function cityDisplayName(city: City, language: string): string {
  return language === 'ar' ? city.name_ar : city.name_en
}

/** Haversine distance in kilometres. */
export function distanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const r = EARTH_RADIUS_KM
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  return 2 * r * Math.asin(Math.sqrt(a))
}

export function findNearestCity(
  lat: number,
  lon: number,
): { city: City; distanceKm: number } {
  let best = CITIES[0]
  let bestDistance = distanceKm(lat, lon, best.lat, best.lon)
  for (const city of CITIES.slice(1)) {
    const d = distanceKm(lat, lon, city.lat, city.lon)
    if (d < bestDistance) {
      best = city
      bestDistance = d
    }
  }
  return { city: best, distanceKm: bestDistance }
}

/**
 * A city entry built from raw coordinates (e.g. browser geolocation).
 * The entry itself is never persisted as coordinates — callers store the
 * nearest table city id; this is only for computing times for the exact
 * position when the user explicitly picks "use my location".
 */
export function customCity(lat: number, lon: number, timeZone: string): City {
  return {
    id: 'custom',
    name_en: `Custom (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
    name_ar: `مخصص (${lat.toFixed(4)}، ${lon.toFixed(4)})`,
    lat,
    lon,
    timeZone,
  }
}

export interface GeolocationResult {
  /** Nearest table city to the device position. */
  city: City
  distanceKm: number
  /** Exact device coordinates, for callers that want exact math. */
  coordinates: { lat: number; lon: number }
}

/**
 * Browser geolocation with a manual fallback (FR-D3). Resolves to the
 * nearest table city; rejects with the GeolocationPositionError (or a
 * plain Error when geolocation is unavailable) so the caller can show the
 * manual city picker instead. Coordinates are used only to pick the city
 * and are never transmitted anywhere.
 */
export function detectCityFromGeolocation(
  options?: PositionOptions,
): Promise<GeolocationResult> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not available in this browser.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords
        const { city, distanceKm: distance } = findNearestCity(
          latitude,
          longitude,
        )
        resolve({
          city,
          distanceKm: distance,
          coordinates: { lat: latitude, lon: longitude },
        })
      },
      (error) => reject(error),
      { timeout: GEOLOCATION_TIMEOUT_MS, maximumAge: GEOLOCATION_MAX_AGE_MS, ...options },
    )
  })
}
