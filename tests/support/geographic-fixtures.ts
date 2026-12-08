// GeographicLib 2.1 Geodesic.WGS84.Direct, from the Kathmandu fixture, except
// the two 10 m offsets calculated independently along the WGS84 meridian.
// Expected metres are the independent input distances, not output of the app.
export const originPoint = { latitude: 27.7172, longitude: 85.324 };
export const distanceFixtures = [
  { key: "exact-origin", latitude: 27.7172, longitude: 85.324, metres: 0 },
  { key: "nearby", latitude: 27.694240521218656, longitude: 85.30788292523717, metres: 3000 },
  { key: "ten-metres-inside", latitude: 28.168297838791986, longitude: 85.324, metres: 49_990 },
  { key: "ten-metres-outside", latitude: 28.16847830809468, longitude: 85.324, metres: 50_010 },
  { key: "inside-limit", latitude: 27.84826627048984, longitude: 85.80943806619008, metres: 49999.99 },
  { key: "on-limit", latitude: 27.84826629653212, longitude: 85.80943816339402, metres: 50000 },
  { key: "outside-limit", latitude: 27.848266322574403, longitude: 85.80943826059794, metres: 50000.01 },
  { key: "outside", latitude: 27.900213577208163, longitude: 86.00393883644043, metres: 70000 },
  { key: "cross-district", latitude: 27.95713557637136, longitude: 85.37164685909632, metres: 27000 },
  { key: "on-limit-north", latitude: 28.146216614183167, longitude: 85.48129311336272, metres: 50000 },
  { key: "on-limit-south", latitude: 27.26625626069937, longitude: 85.34162225734629, metres: 50000 },
] as const;
