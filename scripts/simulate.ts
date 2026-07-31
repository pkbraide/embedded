import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const simulationEnabled = process.env.SIMULATION_ENABLED !== "false";

if (!supabaseUrl || !supabaseServiceRoleKey) {
  throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
}

if (!simulationEnabled) {
  console.log("Simulation disabled. Set SIMULATION_ENABLED=true to enable.");
  process.exit(0);
}

const client = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: { persistSession: false },
});

const probes = [
  { probe_id: 1, depth_m: 0.75, temperature_c: 24.0, moisture_pct: 13.0 },
  { probe_id: 2, depth_m: 1.75, temperature_c: 24.8, moisture_pct: 14.5 },
  { probe_id: 3, depth_m: 2.75, temperature_c: 25.6, moisture_pct: 15.8 },
];

let currentReadings = probes.map((probe) => ({ ...probe }));

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

const drift = (value: number, variance: number, min: number, max: number) => {
  const delta = (Math.random() - 0.5) * variance;
  return clamp(value + delta, min, max);
};

const shouldTriggerAlert = (moisture_pct: number, ambient_rh_pct: number) => {
  return ambient_rh_pct < 45 && moisture_pct >= 15.5;
};

async function pushReading(probe: typeof currentReadings[number]) {
  const ambient_rh_pct = drift(45 + Math.random() * 20, 4, 20, 70);
  const moisture_pct = drift(probe.moisture_pct, 0.4, 11.0, 18.5);
  const temperature_c = drift(probe.temperature_c, 0.5, 20.0, 32.0);

  probe.moisture_pct = moisture_pct;
  probe.temperature_c = temperature_c;

  const alertCondition = shouldTriggerAlert(moisture_pct, ambient_rh_pct);

  await client.from("readings").insert([
    {
      probe_id: probe.probe_id,
      depth_m: probe.depth_m,
      temperature_c: Number(temperature_c.toFixed(1)),
      moisture_pct: Number(moisture_pct.toFixed(1)),
      ambient_rh_pct: Number(ambient_rh_pct.toFixed(1)),
      fan_on: alertCondition,
    },
  ]);

  if (alertCondition) {
    await client.from("alerts").insert([
      {
        message: `Probe ${probe.probe_id} high moisture ${moisture_pct.toFixed(1)}% at ${probe.depth_m}m`,
        probe_id: probe.probe_id,
      },
    ]);
  }

  console.log(
    `Simulated probe ${probe.probe_id}: ${temperature_c.toFixed(1)}°C, ${moisture_pct.toFixed(1)}%, RH ${ambient_rh_pct.toFixed(1)}%, fan_on=${alertCondition}`,
  );
}

async function tick() {
  for (const probe of currentReadings) {
    await pushReading(probe);
  }
}

console.log("Starting Supabase grain silo simulation. Press Ctrl+C to stop.");
setInterval(tick, 10000);
await tick();
