const RIDER_KMH = 25;
const EARTH_RADIUS_KM = 6371;

type Point = { lat: number; lng: number };

/** Straight-line distance between two map points (haversine formula). */
export function distanceKm(a: Point, b: Point) {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Prep time plus travel time, in whole minutes. */
export function etaMinutes(prepMinutes: number, restaurant: Point, user: Point) {
  const travelHours = distanceKm(restaurant, user) / RIDER_KMH;
  const travelMinutes = travelHours * 60;

  return prepMinutes + Math.ceil(travelMinutes);
}
