// When the checkout is closed, and when it opens again. Sundown is worked out here, so no outside service is asked.
import { CLOSED } from "./settings.mjs";

const DAY = 86400000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const sin = (degrees) => Math.sin(degrees * Math.PI / 180), cos = (degrees) => Math.cos(degrees * Math.PI / 180), tan = (degrees) => Math.tan(degrees * Math.PI / 180);

// NOAA's solar equations: how far the sun is from the equator (degrees), and how far a sundial is from the clock (minutes).
function sun(time) {
  const t = (time / DAY + 2440587.5 - 2451545) / 36525;   // centuries since the start of 2000
  const long = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
  const anomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const orbit = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const center = sin(anomaly) * (1.914602 - t * (0.004817 + 0.000014 * t)) + sin(2 * anomaly) * (0.019993 - 0.000101 * t) + sin(3 * anomaly) * 0.000289;
  const seen = long + center - 0.00569 - 0.00478 * sin(125.04 - 1934.136 * t);
  const tilt = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * cos(125.04 - 1934.136 * t);
  const y = tan(tilt / 2) ** 2;
  const minutes = 4 * 180 / Math.PI * (y * sin(2 * long) - 2 * orbit * sin(anomaly) + 4 * orbit * y * sin(anomaly) * cos(2 * long) - 0.5 * y * y * sin(4 * long) - 1.25 * orbit * orbit * sin(2 * anomaly));
  return { height: Math.asin(sin(tilt) * sin(seen)) * 180 / Math.PI, minutes };
}

// The moment the sun goes down on a date such as "2027-06-21": its center is 90.833 degrees from straight overhead.
export function sundown(date, { latitude, longitude } = CLOSED) {
  const start = Date.parse(date + "T00:00:00Z");
  let time = start + DAY;
  for (let i = 0; i < 4; i++) {   // the sun moves while we count, so count again from the answer
    const { height, minutes } = sun(time);
    const angle = Math.acos(cos(90.833) / (cos(latitude) * cos(height)) - tan(latitude) * tan(height)) * 180 / Math.PI;
    time = start + (720 - 4 * (longitude - angle) - minutes) * 60000;
  }
  return Math.round(time);
}

const plus = (date, days) => new Date(Date.parse(date + "T00:00:00Z") + days * DAY).toISOString().slice(0, 10);
const weekday = (date) => WEEKDAYS[new Date(date + "T00:00:00Z").getUTCDay()];

// 0 when the checkout is open. Else the moment it opens again.
export function opensAgain(now = Date.now(), closed = CLOSED) {
  if (!closed.on) return 0;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: closed.zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const isClosed = (date) => closed.weekly.includes(weekday(date)) || closed.dates.includes(date);
  for (let date of [today, plus(today, 1)]) {
    if (!isClosed(date) || now < sundown(plus(date, -1), closed) || now >= sundown(date, closed)) continue;
    for (let i = 0; i < 30 && isClosed(plus(date, 1)); i++) date = plus(date, 1);   // closed days in a row
    return sundown(date, closed);
  }
  return 0;
}

// A spelling mistake in the settings stops the shop. It never opens it.
for (const day of CLOSED.weekly) if (!WEEKDAYS.includes(day)) throw new Error(`settings.mjs: "${day}" is not a day`);
for (const date of CLOSED.dates) if (!/^\d{4}-\d\d-\d\d$/.test(date) || plus(date, 0) !== date) throw new Error(`settings.mjs: "${date}" is not a date`);
