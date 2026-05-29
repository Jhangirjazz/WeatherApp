// app/page.tsx
"use client";

import { useState, useEffect, useRef, useCallback } from "react";

// ── Types (corrected to match API response) ──────────────
interface GeocodingResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  country: string;
  admin1?: string;
}

interface CurrentWeather {
  temperature: number;
  windspeed: number;
  winddirection: number;
  weathercode: number;
  is_day: number;
  time: string;
}

// Extra current variables (humidity, feels-like, etc.)
interface CurrentVariables {
  relative_humidity_2m?: number;
  apparent_temperature?: number;
  precipitation?: number;
}

interface DailyForecast {
  time: string[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  uv_index_max?: number[];
  precipitation_sum?: number[];
}

// Full API response shape
interface WeatherApiResponse {
  current_weather: CurrentWeather;
  current?: CurrentVariables;   // <-- the missing piece
  daily: DailyForecast;
}

// ── Weather code descriptions ────────────────────────────
const weatherDescriptions: { [code: number]: string } = {
  0: "☀️ Clear sky", 1: "🌤️ Mainly clear", 2: "⛅ Partly cloudy",
  3: "☁️ Overcast", 45: "🌫️ Fog", 48: "🌫️ Dep. rime fog",
  51: "🌦️ Light drizzle", 53: "🌦️ Moderate drizzle", 55: "🌧️ Dense drizzle",
  61: "🌧️ Slight rain", 63: "🌧️ Moderate rain", 65: "🌧️ Heavy rain",
  71: "❄️ Slight snow", 73: "❄️ Moderate snow", 75: "❄️ Heavy snow",
  77: "❄️ Snow grains", 80: "🌦️ Slight showers", 81: "🌦️ Moderate showers",
  82: "🌧️ Violent showers", 85: "❄️ Slight snow showers", 86: "❄️ Heavy snow showers",
  95: "⛈️ Thunderstorm", 96: "⛈️ Thunderstorm + slight hail", 99: "⛈️ Thunderstorm + heavy hail",
};

// ── Wind direction helper ─────────────────────────────────
function windDirectionText(deg: number): string {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(deg / 45) % 8];
}

// ── UV level helper ───────────────────────────────────────
function uvLevel(index: number): string {
  if (index <= 2) return "Low";
  if (index <= 5) return "Moderate";
  if (index <= 7) return "High";
  if (index <= 10) return "Very High";
  return "Extreme";
}

// ── Env variables ─────────────────────────────────────────
const GEOCODING_URL = process.env.NEXT_PUBLIC_GEOCODING_API as string;
const WEATHER_URL = process.env.NEXT_PUBLIC_WEATHER_API as string;

export default function Home() {
  const [city, setCity] = useState("");
  const [weather, setWeather] = useState<WeatherApiResponse | null>(null);
  const [locationName, setLocationName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Suggestions state
  const [suggestions, setSuggestions] = useState<GeocodingResult[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [typing, setTyping] = useState(false);
  const debounceTimer = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node) &&
        inputRef.current !== e.target
      ) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // ── Fetch weather (same request, but now we store the whole response) ──
  const fetchWeather = useCallback(async (query: string) => {
    if (!query.trim()) return;
    setLoading(true);
    setError("");
    setWeather(null);
    setShowDropdown(false);

    try {
      const geoRes = await fetch(
        `${GEOCODING_URL}?name=${encodeURIComponent(query.trim())}&count=1&language=en&format=json`
      );
      if (!geoRes.ok) throw new Error("Geocoding failed");
      const geoData = await geoRes.json();
      if (!geoData.results || geoData.results.length === 0) {
        throw new Error("City not found. Check spelling or try another city.");
      }

      const location: GeocodingResult = geoData.results[0];
      setLocationName(
        `${location.name}, ${location.admin1 || ""}, ${location.country}`
      );

      const weatherRes = await fetch(
        `${WEATHER_URL}?latitude=${location.latitude}&longitude=${location.longitude}` +
        `&current_weather=true` +
        `&current=relative_humidity_2m,apparent_temperature,precipitation` +
        `&daily=temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_sum` +
        `&timezone=auto`
      );
      if (!weatherRes.ok) throw new Error("Weather fetch failed");

      const data: WeatherApiResponse = await weatherRes.json();
      setWeather(data);
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, []);

  // ── Fetch suggestions ────────────────────────────────────
  const fetchSuggestions = async (query: string) => {
    if (query.trim().length < 2) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }
    setTyping(true);
    try {
      const res = await fetch(
        `${GEOCODING_URL}?name=${encodeURIComponent(query.trim())}&count=5&language=en&format=json`
      );
      if (!res.ok) throw new Error("Suggestion fetch failed");
      const data = await res.json();
      if (data.results) {
        setSuggestions(data.results);
        setShowDropdown(true);
      } else {
        setSuggestions([]);
        setShowDropdown(false);
      }
    } catch {
      setSuggestions([]);
      setShowDropdown(false);
    } finally {
      setTyping(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setCity(value);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => fetchSuggestions(value), 300);
  };

  const handleSuggestionClick = (suggestion: GeocodingResult) => {
    const fullName = `${suggestion.name}, ${suggestion.admin1 || ""}, ${suggestion.country}`;
    setCity(fullName);
    setSuggestions([]);
    setShowDropdown(false);
    fetchWeather(fullName);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchWeather(city);
  };

  // For convenience, extract current variables from the `current` object
  const humidity = weather?.current?.relative_humidity_2m;
  const feelsLike = weather?.current?.apparent_temperature;
  const precip = weather?.current?.precipitation;
  const uvToday = weather?.daily?.uv_index_max?.[0];

  return (
    <main className="min-h-screen bg-black flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white/20 backdrop-blur-md rounded-3xl shadow-2xl p-6 text-white">
        <h1 className="text-4xl font-bold text-center mb-6">Weather Forcast</h1>

        {/* Search form */}
        <form onSubmit={handleSubmit} className="relative flex gap-2 mb-2">
          <div className="flex-1 relative">
            <input
              ref={inputRef}
              type="text"
              placeholder="Enter city name..."
              value={city}
              onChange={handleInputChange}
              onFocus={() => suggestions.length > 0 && setShowDropdown(true)}
              className="w-full px-4 py-2 rounded-xl bg-white/30 placeholder-white/80 text-white outline-none focus:ring-2 focus:ring-white pr-8"
            />
            {typing && (
              <div className="absolute right-3 top-2.5">
                <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              </div>
            )}
            {showDropdown && suggestions.length > 0 && (
              <div
                ref={dropdownRef}
                className="absolute top-full mt-1 w-full bg-white text-gray-800 rounded-xl shadow-lg z-10 max-h-60 overflow-auto"
              >
                {suggestions.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => handleSuggestionClick(s)}
                    className="px-4 py-2 hover:bg-blue-100 cursor-pointer border-b border-gray-100 last:border-none"
                  >
                    <span className="font-medium">{s.name}</span>
                    <span className="text-sm text-gray-500">
                      {s.admin1 ? `, ${s.admin1}` : ""}, {s.country}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 bg-white/30 hover:bg-white/50 rounded-xl transition disabled:opacity-50"
          >
            {loading ? "..." : "Search"}
          </button>
        </form>

        {loading && (
          <div className="text-center animate-pulse mt-4">Loading weather...</div>
        )}

        {error && (
          <div className="bg-red-400/50 text-white p-3 rounded-xl text-center mt-4">
            {error}
          </div>
        )}

        {weather && !loading && (
          <div className="space-y-4 mt-4">
            <div className="text-center">
              <h2 className="text-2xl font-semibold">{locationName}</h2>
              <p className="text-lg capitalize">
                {weatherDescriptions[weather.current_weather.weathercode] || "Unknown"}
              </p>
              <p className="text-6xl font-bold my-2">
                {weather.current_weather.temperature}°C
              </p>

              {feelsLike != null && (
                <p className="text-sm opacity-90">Feels like {feelsLike}°C</p>
              )}

              <div className="grid grid-cols-3 gap-2 mt-3 text-sm">
                <div className="bg-white/20 p-2 rounded-lg">
                  <span className="block">💧 Humidity</span>
                  <span className="font-semibold">
                    {humidity != null ? `${humidity}%` : "--%"}
                  </span>
                </div>
                <div className="bg-white/20 p-2 rounded-lg">
                  <span className="block">🌬️ Wind</span>
                  <span className="font-semibold">
                    {weather.current_weather.windspeed} km/h
                    <br />
                    <span className="text-xs">
                      {windDirectionText(weather.current_weather.winddirection)}
                    </span>
                  </span>
                </div>
                <div className="bg-white/20 p-2 rounded-lg">
                  <span className="block">☀️ UV Index</span>
                  <span className="font-semibold">
                    {uvToday != null
                      ? `${uvToday} (${uvLevel(uvToday)})`
                      : "--"}
                  </span>
                </div>
              </div>

              {precip != null && (
                <div className="mt-2 text-sm opacity-90">
                  🌧️ Precipitation (last hour): {precip} mm
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xl font-semibold mb-2">7-Day Forecast</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {weather.daily.time.map((date, i) => (
                  <div
                    key={date}
                    className="bg-white/20 p-2 rounded-lg text-center"
                  >
                    <p className="text-sm">
                      {new Date(date).toLocaleDateString("en-US", {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                      })}
                    </p>
                    <p className="text-xs">
                      ⬆️ {weather.daily.temperature_2m_max[i]}°{" "}
                      ⬇️ {weather.daily.temperature_2m_min[i]}°
                    </p>
                    {weather.daily.uv_index_max?.[i] != null && (
                      <p className="text-xs mt-1">☀️ UV: {weather.daily.uv_index_max[i]}</p>
                    )}
                    {weather.daily.precipitation_sum?.[i] != null && (
                      <p className="text-xs">💧 {weather.daily.precipitation_sum[i]} mm</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}