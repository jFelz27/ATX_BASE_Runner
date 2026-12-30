export interface AustinLandmark {
  id: string;
  name: string;
  lat: number;
  lng: number;
  heightMeters: number;
  heightFeet: number;
  floors: number;
  year: number;
  note: string;
}

export const TEXAS_CAPITOL = {
  name: 'Texas State Capitol',
  lat: 30.2747,
  lng: -97.7404,
  heightMeters: 95,
  escapeRadiusMeters: 1609.34, // 1.00 mile
};

// Downtown Austin street level in Cesium WGS84 ellipsoidal height is ~118–126 m
// (geoid offset in Austin is approx -27 m vs. ~150 m ASL). Used ONLY as a temporary
// fallback before Google Photorealistic 3D Tiles finish streaming under the player.
export const AUSTIN_ELLIPSOID_GROUND_M = 122;

// Ordered with established, guaranteed-present Google 3D Tiles skyscrapers first
export const AUSTIN_TOWERS: AustinLandmark[] = [
  {
    id: 'austonian',
    name: 'The Austonian',
    lat: 30.26498,
    lng: -97.74435,
    heightMeters: 208.2,
    heightFeet: 683,
    floors: 56,
    year: 2010,
    note: 'Flat rooftop right on Congress Ave',
  },
  {
    id: 'frost',
    name: 'Frost Bank Tower',
    lat: 30.26652,
    lng: -97.74272,
    heightMeters: 157.2,
    heightFeet: 516,
    floors: 33,
    year: 2004,
    note: 'Iconic Owl Tower · 4th & Congress',
  },
  {
    id: 'independent',
    name: 'The Independent',
    lat: 30.26778,
    lng: -97.75108,
    heightMeters: 211.4,
    heightFeet: 694,
    floors: 58,
    year: 2019,
    note: 'Jenga Tower · West Ave',
  },
  {
    id: 'fairmont',
    name: 'Fairmont Austin',
    lat: 30.26248,
    lng: -97.73812,
    heightMeters: 180.0,
    heightFeet: 591,
    floors: 36,
    year: 2018,
    note: 'Convention Center',
  },
  {
    id: 'sixth-guad',
    name: 'Sixth & Guadalupe',
    lat: 30.26968,
    lng: -97.74672,
    heightMeters: 266.7,
    heightFeet: 875,
    floors: 66,
    year: 2024,
    note: 'W 6th & Guadalupe',
  },
  {
    id: 'republic',
    name: 'The Republic',
    lat: 30.2669,
    lng: -97.7478,
    heightMeters: 216.0,
    heightFeet: 710,
    floors: 46,
    year: 2025,
    note: 'Republic Square',
  },
  {
    id: 'atx-tower',
    name: 'ATX Tower',
    lat: 30.2686,
    lng: -97.7461,
    heightMeters: 205.7,
    heightFeet: 675,
    floors: 58,
    year: 2025,
    note: '6th St corridor',
  },
  {
    id: 'waterline',
    name: 'Waterline',
    lat: 30.2617,
    lng: -97.7392,
    heightMeters: 312.4,
    heightFeet: 1025,
    floors: 74,
    year: 2026,
    note: 'Tallest building in Texas',
  },
];

export const CONGRESS_BRIDGE = {
  name: 'Congress Ave Bridge',
  lat: 30.2613,
  lng: -97.7453,
};

/** Haversine distance in meters between two lat/lng points. */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
