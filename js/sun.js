// Sunrise, sunset and golden hour for any place and day, worked out on the device (NOAA's general solar formulas).
// Accurate to a couple of minutes, which is plenty for "when should I leave".

const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;

/** { sunrise, sunset } as Dates for the local calendar day of `date` at lat/lng, or null in polar day/night. */
export function sunTimes(lat, lng, date = new Date()) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const n = Math.round(day / 86400000 + 2440588 - 2451545.0);
  const jStar = n - lng / 360, M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(rad(M)) + 0.02 * Math.sin(rad(2 * M)) + 0.0003 * Math.sin(rad(3 * M));
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(rad(M)) - 0.0069 * Math.sin(rad(2 * lambda));
  const sinD = Math.sin(rad(lambda)) * Math.sin(rad(23.44));
  const cosH = (Math.sin(rad(-0.833)) - Math.sin(rad(lat)) * sinD) / (Math.cos(rad(lat)) * Math.cos(Math.asin(sinD)));
  if (cosH > 1 || cosH < -1) return null;
  const H = deg(Math.acos(cosH)), toDate = j => new Date((j - 2440587.5) * 86400000);
  return { sunrise: toDate(jTransit - H / 360), sunset: toDate(jTransit + H / 360) };
}

/** Minutes of daylight left at `now` (0 after sunset), or null when unknown. */
export function daylightLeft(lat, lng, now = new Date()) {
  const t = sunTimes(lat, lng, now); if (!t) return null;
  return Math.max(0, Math.round((t.sunset - Math.max(now, t.sunrise)) / 60000));
}

/** The hour of best light: from 60 minutes before sunset, and the same after sunrise. */
export function goldenHour(lat, lng, date = new Date()) {
  const t = sunTimes(lat, lng, date); if (!t) return null;
  const m = x => new Date(x.getTime());
  return { morning: [m(t.sunrise), new Date(t.sunrise.getTime() + 3600000)], evening: [new Date(t.sunset.getTime() - 3600000), m(t.sunset)] };
}

export const clock = d => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'am' : 'pm'}`;
