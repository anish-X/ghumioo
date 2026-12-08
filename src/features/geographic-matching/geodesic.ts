export type Point = { latitude: number; longitude: number };
export const radiusMetres = 50_000;

// Coordinates are confined to the configured Nepal envelope. The index box is
// conservative at its highest latitude and always followed by a spheroid test.
export function isNepalPoint(point: Point) {
  return point.latitude >= 26 && point.latitude <= 31 && point.longitude >= 80 && point.longitude <= 89;
}

export function geographicBox({ latitude, longitude }: Point) {
  const latitudeDelta = radiusMetres / 110_000;
  const longitudeDelta = latitudeDelta / Math.cos((31 + latitudeDelta) * Math.PI / 180);
  return [latitude - latitudeDelta, latitude + latitudeDelta, longitude - longitudeDelta, longitude + longitudeDelta];
}

const radians = Math.PI / 180;
const major = 6_378_137;
const flattening = 1 / 298.257223563;
const minor = major * (1 - flattening);

/** Vincenty's inverse solution on the WGS84 ellipsoid. Nonconvergence fails closed. */
export function geodesicMetres(a: Point, b: Point): number | undefined {
  if (!isNepalPoint(a) || !isNepalPoint(b)) return;
  const reduced = (latitude: number) => Math.atan((1 - flattening) * Math.tan(latitude * radians));
  const u1 = reduced(a.latitude), u2 = reduced(b.latitude);
  const sin1 = Math.sin(u1), sin2 = Math.sin(u2), cos1 = Math.cos(u1), cos2 = Math.cos(u2);
  const difference = (b.longitude - a.longitude) * radians;
  let lambda = difference;
  for (let iteration = 0; iteration < 64; iteration++) {
    const sinLambda = Math.sin(lambda), cosLambda = Math.cos(lambda);
    const sinSigma = Math.hypot(cos2 * sinLambda, cos1 * sin2 - sin1 * cos2 * cosLambda);
    if (sinSigma === 0) return 0;
    const cosSigma = sin1 * sin2 + cos1 * cos2 * cosLambda;
    const sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = cos1 * cos2 * sinLambda / sinSigma;
    const cosAlphaSquared = 1 - sinAlpha ** 2;
    const cosDoubleSigma = cosAlphaSquared > 0 ? cosSigma - 2 * sin1 * sin2 / cosAlphaSquared : 0;
    const c = flattening / 16 * cosAlphaSquared * (4 + flattening * (4 - 3 * cosAlphaSquared));
    const next = difference + (1 - c) * flattening * sinAlpha *
      (sigma + c * sinSigma * (cosDoubleSigma + c * cosSigma * (2 * cosDoubleSigma ** 2 - 1)));
    if (Math.abs(next - lambda) <= 1e-15) {
      const uSquared = cosAlphaSquared * (major ** 2 - minor ** 2) / minor ** 2;
      const scale = 1 + uSquared / 16_384 * (4096 + uSquared * (-768 + uSquared * (320 - 175 * uSquared)));
      const correction = uSquared / 1024 * (256 + uSquared * (-128 + uSquared * (74 - 47 * uSquared)));
      const delta = correction * sinSigma * (cosDoubleSigma + correction / 4 *
        (cosSigma * (-1 + 2 * cosDoubleSigma ** 2) - correction / 6 * cosDoubleSigma *
          (-3 + 4 * sinSigma ** 2) * (-3 + 4 * cosDoubleSigma ** 2)));
      return minor * scale * (sigma - delta);
    }
    lambda = next;
  }
}

export function distanceWithinRadius(distance: number | undefined) {
  // The numerical boundary is normalized within 0.1 mm, far below the
  // documented precision of the synthetic places and the 1 cm test offsets.
  return distance !== undefined && distance >= 0 && distance <= radiusMetres + 0.0001
    ? Math.min(distance, radiusMetres) : undefined;
}
