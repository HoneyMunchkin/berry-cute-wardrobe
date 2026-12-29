export type Weather = { feels: number; high: number; low: number; uv: number; wind: number; rain: boolean; code: number; night: boolean; at: number };
export type Place = { place_name: string; latitude: number; longitude: number };
export const CHRISTCHURCH: Place = { place_name: 'Christchurch', latitude: -43.53, longitude: 172.63 };

let kept: { key: string; data: Weather } | null = null;
const num = (v: unknown) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('bad_weather'); return v; };

/** Reads an Open-Meteo answer. UV, rain and wind look ahead four hours, so a morning outfit suits the outing. */
export function readWeather(j: any, now = Date.now()): Weather {
  const start = Math.max(0, j.hourly.time.findIndex((t: number) => t * 1000 > now - 36e5)), next = (k: string) => j.hourly[k].slice(start, start + 4).map((v: unknown) => num(v));
  return {
    feels: Math.round(num(j.current.apparent_temperature)), high: Math.round(num(j.daily.temperature_2m_max[0])), low: Math.round(num(j.daily.temperature_2m_min[0])),
    uv: Math.round(Math.max(...next('uv_index'))), wind: Math.round(Math.max(num(j.current.wind_speed_10m), ...next('wind_speed_10m'))),
    rain: num(j.current.precipitation) > 0 || Math.max(...next('precipitation_probability')) >= 50, code: num(j.current.weather_code), night: j.current.is_day === 0, at: now,
  };
}

export async function getWeather(p: Place): Promise<Weather> {
  const key = `${p.latitude},${p.longitude}`;
  if (kept?.key === key && Date.now() - kept.data.at < 20 * 60_000) return kept.data;
  const q = new URLSearchParams({ latitude: String(p.latitude), longitude: String(p.longitude), current: 'apparent_temperature,precipitation,weather_code,wind_speed_10m,is_day',
    hourly: 'uv_index,precipitation_probability,wind_speed_10m', daily: 'temperature_2m_max,temperature_2m_min', timezone: 'auto', timeformat: 'unixtime', forecast_days: '2' });
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error('no_weather');
  kept = { key, data: readWeather(await r.json()) };
  return kept.data;
}

export async function findPlaces(name: string): Promise<(Place & { where: string })[]> {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name, count: '6', language: 'en' })}`, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error('no_places');
  return ((await r.json()).results ?? []).map((x: any) => ({ place_name: String(x.name).slice(0, 80), latitude: Number(num(x.latitude).toFixed(2)), longitude: Number(num(x.longitude).toFixed(2)),
    where: [x.admin1, x.country].filter(Boolean).join(', ') }));
}
/** The picture beside the weather. Codes are Open-Meteo's (WMO). Rain on the way counts, so the picture always agrees with the words under it. */
export function picture(w: Weather): 'storm' | 'snow' | 'rain' | 'wind' | 'fog' | 'cloud' | 'moon' | 'mooncloud' | 'sun' | 'suncloud' {
  const c = w.code;
  if (c >= 95) return 'storm';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if (w.rain || c >= 51) return 'rain';
  if (w.wind >= 40) return 'wind';
  if (c === 45 || c === 48) return 'fog';
  if (c === 3) return 'cloud';
  return c === 2 ? (w.night ? 'mooncloud' : 'suncloud') : w.night ? 'moon' : 'sun';
}
const FIRST: Partial<Record<ReturnType<typeof picture>, string>> = { storm: 'Thunder about', snow: 'Snow about', rain: 'Rain about', fog: 'Foggy', cloud: 'Dry and cloudy', suncloud: 'Dry with some cloud', mooncloud: 'Dry with some cloud' };
export const sky = (w: Weather) => [FIRST[picture(w)] ?? 'Dry', w.wind >= 40 ? 'very windy' : w.wind >= 20 ? 'breezy' : 'light wind', `UV ${w.uv}`].join(', ');
