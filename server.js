import express from "express";
import cors from "cors";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

// ─── Supabase ────────────────────────────────────────────────────────────────
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// ─── Helpers ─────────────────────────────────────────────────────────────────
function formatDate(d) {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

function hoursAgo(h) {
  return new Date(Date.now() - h * 60 * 60 * 1000);
}

async function fetchFromLATRA(plate, hoursBack = 6) {
  const end = new Date();
  const start = hoursAgo(hoursBack);

  const url =
    `https://pis.latra.go.tz/vts/latra/api/dtr` +
    `?vehicle_reg_no=${encodeURIComponent(plate)}` +
    `&start_date_time=${encodeURIComponent(formatDate(start))}` +
    `&end_date_time=${encodeURIComponent(formatDate(end))}`;

  const headers = {
    Accept: "application/json",
    "User-Agent": "Mozilla/5.0 (compatible; BusRadar/1.0)",
  };

  const response = await fetch(url, { headers });

  if (!response.ok) {
    throw new Error(`LATRA returned HTTP ${response.status}`);
  }

  return await response.json();
}

function shapeBusData(plate, json) {
  const points = json.data ?? json ?? [];
  if (!Array.isArray(points) || points.length === 0) return null;

  const latest = points[0];
  const trail = points.slice(0, 10).map((p) => ({
    lat: parseFloat(p.latitude),
    lng: parseFloat(p.longitude),
  }));

  return {
    plate: plate.toUpperCase(),
    lat: parseFloat(latest.latitude),
    lng: parseFloat(latest.longitude),
    speed: parseFloat(latest.speed ?? 0),
    bearing: parseFloat(latest.bearing ?? 0),
    time: latest.gps_time_stamp,
    location: latest.location_point_name ?? null,
    trail,
  };
}

// ─── Mock data (used when MOCK_MODE=true in .env) ────────────────────────────
function mockBusData(plate) {
  const base = { lat: -6.8, lng: 37.4 };
  const spread = () => (Math.random() - 0.5) * 4;
  const trail = Array.from({ length: 8 }, (_, i) => ({
    lat: base.lat + spread() - i * 0.05,
    lng: base.lng + spread() + i * 0.03,
  }));
  return {
    plate: plate.toUpperCase(),
    lat: trail[0].lat,
    lng: trail[0].lng,
    speed: Math.floor(Math.random() * 100 + 40),
    bearing: Math.floor(Math.random() * 360),
    time: new Date().toISOString(),
    location: "Mock — LATRA API unavailable",
    trail,
    isMock: true,
  };
}

// ─── Routes ───────────────────────────────────────────────────────────────────

// GET /api/bus?plate=T611EJP
app.get("/api/bus", async (req, res) => {
  const plate = (req.query.plate ?? "").trim().toUpperCase();
  if (!plate) return res.status(400).json({ error: "plate query param required" });

  let busData = null;
  let usedMock = false;

  try {
    // Try last 6 hours first, then fall back to 24 hours
    let json = await fetchFromLATRA(plate, 6);
    busData = shapeBusData(plate, json);

    if (!busData) {
      json = await fetchFromLATRA(plate, 24);
      busData = shapeBusData(plate, json);
    }
  } catch (err) {
    console.warn(`LATRA fetch failed for ${plate}: ${err.message}`);
    if (process.env.MOCK_MODE === "true") {
      busData = mockBusData(plate);
      usedMock = true;
    }
  }

  if (!busData) {
    return res.status(404).json({ error: "Bus not found or no recent GPS data" });
  }

  // Upsert into Supabase
  const { error: dbErr } = await supabase.from("buses").upsert(
    {
      plate: busData.plate,
      lat: busData.lat,
      lng: busData.lng,
      speed: busData.speed,
      bearing: busData.bearing,
      gps_time: busData.time,
      location_name: busData.location,
      trail: busData.trail,
      is_mock: usedMock,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "plate" }
  );

  if (dbErr) console.error("Supabase upsert error:", dbErr.message);

  res.json(busData);
});

// GET /api/buses — all saved buses
app.get("/api/buses", async (req, res) => {
  const { data, error } = await supabase
    .from("buses")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("Supabase fetch error:", error.message);
    return res.status(500).json({ error: "Could not load buses" });
  }

  const buses = (data ?? []).map((row) => ({
    plate: row.plate,
    lat: row.lat,
    lng: row.lng,
    speed: row.speed,
    bearing: row.bearing,
    time: row.gps_time,
    location: row.location_name,
    trail: row.trail,
    isMock: row.is_mock,
  }));

  res.json(buses);
});

app.get("/health", (_req, res) => res.json({ ok: true }));

const PORT = process.env.PORT ?? 3000;
app.listen(PORT, () => console.log(`BusRadar backend running on port ${PORT}`));