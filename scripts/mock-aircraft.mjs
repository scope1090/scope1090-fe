export const loadAircraftCount = 3200

export function mockAircraftRows(load) {
  return Array.from({ length: load ? loadAircraftCount : 48 }, (_, i) => ({
    icao24: (0x71be00 + i).toString(16),
    callsign: i % 9 ? (i % 2 ? 'KAL' : 'AAR') + (101 + i) : undefined,
    lat: load ? 35.2 + (i % 40) * 0.066 : 34.15 + (i % 8) * 0.48,
    lon: load ? 126.2 + Math.floor(i / 40) * 0.04 : 125.1 + Math.floor(i / 8) * 0.87,
    alt_baro_ft: i % 9 ? 2000 + (i % 17) * 2000 : undefined,
    gs_kt: i % 9 ? 180 + (i % 12) * 21 : undefined,
    track_deg: i % 9 ? (i * 33) % 360 : undefined,
    phase: i % 4 ? 'CRUISE' : 'DESCENT',
    quality: i % 13 ? 'OK' : 'SUSPECT',
    stale: i % 11 === 0,
  }))
}
