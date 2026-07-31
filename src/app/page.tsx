"use client";

import { useEffect, useMemo, useState } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid, Legend } from "recharts";
import { getSupabase } from "@/lib/supabaseBrowser";
import type { AlertRow, FanControlRow, ReadingRow } from "@/types/supabase";

const probeDepths = {
  1: 0.75,
  2: 1.75,
  3: 2.75,
} as const;

const probeLabels = {
  1: "Top",
  2: "Middle",
  3: "Bottom",
} as const;

const moistureColor = (pct: number) => {
  if (pct > 16) return "#C1523A";
  if (pct >= 14) return "#D9A441";
  return "#7A9B6E";
};

const slabColor = (pct: number) => {
  if (pct > 16) return "rgba(193,82,58,0.55)";
  if (pct >= 14) return "rgba(217,164,65,0.5)";
  return "rgba(122,155,110,0.5)";
};

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function buildTrend(readings: ReadingRow[]) {
  const cutoff = Date.now() - 12 * 60 * 60 * 1000;
  const filtered = readings
    .filter((row) => new Date(row.created_at).getTime() >= cutoff)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  type TrendEntry = {
    probe1?: number;
    probe2?: number;
    probe3?: number;
  };

  const grouped: Record<string, TrendEntry> = {};

  filtered.forEach((row) => {
    const key = formatTime(row.created_at);
    const entry = grouped[key] ?? { probe1: undefined, probe2: undefined, probe3: undefined };
    const field = `probe${row.probe_id}` as "probe1" | "probe2" | "probe3";
    entry[field] = Number(row.moisture_pct);
    grouped[key] = entry;
  });

  return Object.entries(grouped).map(([label, data]) => ({ label, ...data }));
}

function getLatestReadings(readings: ReadingRow[]) {
  const latest: Record<number, ReadingRow> = {} as Record<number, ReadingRow>;
  readings.forEach((row) => {
    const existing = latest[row.probe_id];
    if (!existing || new Date(row.created_at) > new Date(existing.created_at)) {
      latest[row.probe_id] = row;
    }
  });
  return latest;
}

export default function Home() {
  const [readings, setReadings] = useState<ReadingRow[]>([]);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [fanControl, setFanControl] = useState<FanControlRow | null>(null);
  const [status, setStatus] = useState("connecting");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async (browserSupabase: ReturnType<typeof getSupabase>) => {
      const [{ data: readingData }, { data: alertData }, { data: fanData }] = await Promise.all([
        browserSupabase
          .from("readings")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200),
        browserSupabase
          .from("alerts")
          .select("*")
          .order("triggered_at", { ascending: false })
          .limit(6),
        browserSupabase.from("fan_control").select("*").eq("id", 1).single(),
      ]);

      if (readingData) setReadings(readingData as ReadingRow[]);
      if (alertData) setAlerts(alertData as AlertRow[]);
      if (fanData) setFanControl(fanData as FanControlRow);
    };

    const browserSupabase = getSupabase();
    load(browserSupabase);

    const channel = browserSupabase
      .channel("public:readings_alerts_fan_control")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "readings" },
        (payload) => {
          const newRow = payload.new as ReadingRow;
          setReadings((current) => [newRow, ...current].slice(0, 200));
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "alerts" },
        (payload) => {
          const newAlert = payload.new as AlertRow;
          setAlerts((current) => [newAlert, ...current].slice(0, 6));
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "fan_control" },
        (payload) => {
          const updated = payload.new as FanControlRow;
          setFanControl(updated);
        },
      )
      .subscribe((status) => {
        setStatus(status === "SUBSCRIBED" ? "live" : "connecting");
      });

    return () => {
      void browserSupabase.removeChannel(channel);
    };
  }, []);

  const latest = useMemo(() => getLatestReadings(readings), [readings]);
  const trendData = useMemo(() => buildTrend(readings), [readings]);
  const averageMoisture = useMemo(() => {
    const values = Object.values(latest).map((row) => Number(row.moisture_pct));
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  }, [latest]);
  const currentAmbient = latest[1]?.ambient_rh_pct ?? latest[2]?.ambient_rh_pct ?? latest[3]?.ambient_rh_pct ?? 0;

  const handleFanUpdate = async (mode: "auto" | "manual", manual_state: boolean) => {
    if (saving) return;
    setSaving(true);
    const response = await fetch("/api/fan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode, manual_state }),
    });
    if (response.ok) {
      const payload = await response.json();
      if (payload.data) setFanControl(payload.data[0] ?? payload.data);
    }
    setSaving(false);
  };

  const renderProbe = (probeId: 1 | 2 | 3) => {
    const row = latest[probeId];
    const moisture = row?.moisture_pct ?? 0;
    const temp = row?.temperature_c ?? 0;
    const color = moistureColor(moisture);

    return (
      <div className="rounded-3xl border border-[#3C3424] bg-[#221D16]/80 p-5 shadow-[0_20px_60px_-40px_rgba(0,0,0,0.7)]">
        <div className="flex items-center justify-between gap-2 text-sm uppercase tracking-[0.25em] text-[#D9A441]">
          <span>{probeLabels[probeId]} probe</span>
          <span>Depth {probeDepths[probeId]}m</span>
        </div>
        <p className="mt-4 text-4xl font-semibold text-[#F3ECD8]">{temp.toFixed(1)}°C</p>
        <p className="mt-1 text-lg text-[#D9A441]">{moisture.toFixed(1)}% moisture</p>
        <div className="mt-4 h-3 rounded-full bg-white/10">
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, moisture * 6)}%`, backgroundColor: color }} />
        </div>
      </div>
    );
  };

  const fanState = fanControl ? (fanControl.mode === "manual" ? (fanControl.manual_state ? "Running" : "Idle") : "Auto") : "Loading";

  return (
    <main className="min-h-screen bg-[#1B1912] px-6 py-8 text-[#F3ECD8] md:px-12">
      <section className="mx-auto flex max-w-7xl flex-col gap-8">
        <header className="flex flex-col gap-6 rounded-[32px] border border-[#3C3424] bg-[#17140F]/90 p-8 shadow-[0_20px_80px_-40px_rgba(0,0,0,0.8)] md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.3em] text-[#D9A441]/90">Embedded silo monitor</p>
            <h1 className="mt-3 max-w-3xl text-4xl font-black uppercase tracking-[0.18em] text-[#F3ECD8] md:text-5xl">
              Automated Grain Silo Aeration & Moisture Controller
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-[#E6D9C3]/90 md:text-base">
              Live sensor telemetry, fan override controls, alert history, and moisture trend tracking for the silo.
            </p>
          </div>
          <div className="inline-flex items-center gap-3 rounded-3xl border border-[#3C3424] bg-[#28221B]/95 px-5 py-4 text-sm text-[#F3ECD8] shadow-[0_10px_30px_-20px_rgba(0,0,0,0.7)]">
            <span className={`inline-flex h-3 w-3 rounded-full ${status === "live" ? "bg-[#7A9B6E]" : "bg-[#C1523A]"}`} />
            <span>{status === "live" ? "Realtime connected" : "Realtime connecting"}</span>
          </div>
        </header>

        <section className="grid gap-8 xl:grid-cols-[1.25fr_0.85fr]">
          <div className="space-y-8">
            <div className="rounded-[32px] border border-[#3C3424] bg-[#17140F]/90 p-8 shadow-[0_20px_80px_-40px_rgba(0,0,0,0.8)]">
              <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="text-2xl font-semibold uppercase tracking-[0.18em] text-[#D9A441]">Silo status</h2>
                  <p className="mt-3 text-sm leading-6 text-[#E6D9C3]/90">
                    Probes are mapped by depth with live moisture color states.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {([1, 2, 3] as const).map((probeId) => (
                    <div key={probeId} className="rounded-3xl border border-[#3C3424] bg-[#221D16]/85 p-3 text-center">
                      <div className="text-sm uppercase tracking-[0.2em] text-[#D9A441]">Probe {probeId}</div>
                      <div className="mt-2 text-2xl font-semibold text-[#F3ECD8]">{latest[probeId]?.moisture_pct.toFixed(1) ?? "--"}%</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-8 grid gap-4 rounded-[28px] border border-[#2F291F] bg-[#1B1912]/90 p-6 md:grid-cols-[1.3fr_0.9fr]">
                <div className="rounded-3xl bg-[#24201A]/80 p-5">
                  <div className="relative mx-auto max-w-[420px]">
                    <svg viewBox="0 0 260 420" className="h-full w-full">
                      <defs>
                        <linearGradient id="siloGlow" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="0%" stopColor="#D9A441" stopOpacity="0.14" />
                          <stop offset="100%" stopColor="#1B1912" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <rect x="30" y="20" width="200" height="380" rx="32" fill="#2B261F" stroke="#3C3424" strokeWidth="3" />
                      <rect x="36" y="30" width="188" height="368" rx="26" fill="url(#siloGlow)" />
                      {([1, 2, 3] as const).map((probeId, index) => {
                        const depthTop = 70 + index * 110;
                        const moisture = latest[probeId]?.moisture_pct ?? 0;
                        return (
                          <g key={probeId}>
                            <rect x="48" y={depthTop} width="164" height="80" rx="18" fill={slabColor(moisture)} />
                            <text x="130" y={depthTop + 42} textAnchor="middle" className="text-[14px] font-semibold" fill="#F3ECD8">
                              P{probeId}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>

                <div className="space-y-4 rounded-3xl border border-[#3C3424] bg-[#1C1812]/90 p-5">
                  <div className="rounded-3xl border border-[#3C3424] bg-[#221D16]/80 p-4">
                    <div className="flex items-center justify-between text-sm uppercase tracking-[0.18em] text-[#D9A441]">
                      <span>Ambient RH</span>
                      <span>{currentAmbient.toFixed(1)}%</span>
                    </div>
                    <div className="mt-3 h-3 rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-[#7A9B6E]" style={{ width: `${Math.min(100, currentAmbient)}%` }} />
                    </div>
                  </div>
                  <div className="rounded-3xl border border-[#3C3424] bg-[#221D16]/80 p-4">
                    <div className="flex items-center justify-between text-sm uppercase tracking-[0.18em] text-[#D9A441]">
                      <span>Average grain moisture</span>
                      <span>{averageMoisture.toFixed(1)}%</span>
                    </div>
                    <div className="mt-3 h-3 rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-[#C1523A]" style={{ width: `${Math.min(100, averageMoisture)}%` }} />
                    </div>
                  </div>
                  <p className="text-sm leading-6 text-[#E6D9C3]/80">
                    The dashboard compares ambient humidity with the average moisture across three probe depths to expose stale or overheating grain.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid gap-4 xl:grid-cols-3">
              {([1, 2, 3] as const).map((probeId) => renderProbe(probeId))}
            </div>
          </div>

          <aside className="space-y-6">
            <div className="rounded-[32px] border border-[#3C3424] bg-[#17140F]/90 p-8 shadow-[0_20px_80px_-40px_rgba(0,0,0,0.8)]">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm uppercase tracking-[0.18em] text-[#D9A441]">Fan control</p>
                  <p className="mt-2 text-3xl font-semibold text-[#F3ECD8]">{fanState}</p>
                </div>
                <span className="rounded-full border border-[#3C3424] bg-[#26201A] px-3 py-2 text-xs uppercase tracking-[0.24em] text-[#D9A441]">
                  {fanControl?.mode ?? "--"}
                </span>
              </div>

              <div className="mt-6 grid gap-3">
                <button
                  className="rounded-3xl border border-[#3C3424] bg-[#2B261F]/90 px-4 py-3 text-left text-sm text-[#F3ECD8] transition hover:bg-[#3C3227]"
                  onClick={() => handleFanUpdate("auto", false)}
                  disabled={saving}
                >
                  Set Auto mode
                </button>
                <button
                  className="rounded-3xl border border-[#3C3424] bg-[#2B261F]/90 px-4 py-3 text-left text-sm text-[#F3ECD8] transition hover:bg-[#3C3227]"
                  onClick={() => handleFanUpdate("manual", fanControl?.manual_state ?? false)}
                  disabled={saving}
                >
                  Set Manual mode
                </button>
                {fanControl?.mode === "manual" ? (
                  <button
                    className="rounded-3xl bg-[#D9A441] px-4 py-3 text-sm font-semibold uppercase tracking-[0.18em] text-[#1B1912] transition hover:bg-[#c29731]"
                    onClick={() => handleFanUpdate("manual", !fanControl.manual_state)}
                    disabled={saving}
                  >
                    Turn fan {fanControl.manual_state ? "off" : "on"}
                  </button>
                ) : null}
              </div>
            </div>

            <div className="rounded-[32px] border border-[#3C3424] bg-[#17140F]/90 p-8 shadow-[0_20px_80px_-40px_rgba(0,0,0,0.8)]">
              <p className="text-sm uppercase tracking-[0.18em] text-[#D9A441]">Alert log</p>
              <div className="mt-5 space-y-4">
                {alerts.length ? (
                  alerts.map((alert) => (
                    <div key={alert.id} className="rounded-3xl border border-[#3C3424] bg-[#221D16]/85 p-4">
                      <p className="text-sm font-semibold text-[#F3ECD8]">{alert.message}</p>
                      <p className="mt-2 text-xs uppercase tracking-[0.16em] text-[#C8B99C]">
                        {new Date(alert.triggered_at).toLocaleString()}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-[#E6D9C3]/80">No alerts yet. The system is stable.</p>
                )}
              </div>
            </div>
          </aside>
        </section>

        <section className="rounded-[32px] border border-[#3C3424] bg-[#17140F]/90 p-8 shadow-[0_20px_80px_-40px_rgba(0,0,0,0.8)]">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-sm uppercase tracking-[0.18em] text-[#D9A441]">Moisture trend</p>
              <h2 className="mt-2 text-3xl font-semibold text-[#F3ECD8]">Last 12 hours</h2>
            </div>
            <div className="space-x-3 text-sm text-[#E6D9C3]/80">
              <span className="font-semibold text-[#D9A441]">P1</span>
              <span className="font-semibold text-[#D9A441]">P2</span>
              <span className="font-semibold text-[#D9A441]">P3</span>
            </div>
          </div>
          <div className="mt-6 h-[420px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#3C3424" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fill: "#E6D9C3", fontSize: 12 }} />
                <YAxis tick={{ fill: "#E6D9C3", fontSize: 12 }} />
                <Tooltip contentStyle={{ backgroundColor: "#1B1912", borderColor: "#3C3424", color: "#F3ECD8" }} />
                <Legend wrapperStyle={{ color: "#E6D9C3" }} />
                <Line type="monotone" dataKey="probe1" stroke="#7A9B6E" strokeWidth={3} dot={false} />
                <Line type="monotone" dataKey="probe2" stroke="#D9A441" strokeWidth={3} dot={false} />
                <Line type="monotone" dataKey="probe3" stroke="#C1523A" strokeWidth={3} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </section>
    </main>
  );
}
