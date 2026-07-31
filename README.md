# Automated Grain Silo Aeration & Moisture Controller Dashboard

This is the Next.js dashboard for the embedded `ESP32 + DS18B20 + moisture sensor + fan relay` silo monitoring project.

## Local setup

1. Copy environment variables into `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=your-supabase-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
DEVICE_INGEST_KEY=your-shared-secret
SIMULATION_ENABLED=true
```

2. Install dependencies and run locally:

```bash
npm install
npm run dev
```

3. Open [http://localhost:3000](http://localhost:3000).

## Supabase migration

Apply the SQL in `supabase/migrations/000001_init.sql` to create the required tables and policies:

- `readings`
- `alerts`
- `fan_control`

The migration also enables row-level security, public read policies, update policy for `fan_control`, and insert policies for `readings` and `alerts`.

## ESP32 ingestion endpoint

The ESP32 should POST to `/api/ingest` with a JSON body:

```json
{
  "probe_id": 1,
  "depth_m": 0.75,
  "temperature_c": 23.8,
  "moisture_pct": 15.6,
  "ambient_rh_pct": 42.1
}
```

Include header:

```
x-device-key: your-shared-secret
```

If `ambient_rh_pct < 45` and `moisture_pct >= 15.5`, the route inserts an alert and, when `fan_control.mode` is `auto`, sets the fan state.

## Fan override API

The dashboard posts to `/api/fan` with:

```json
{
  "mode": "manual",
  "manual_state": true
}
```

This updates `fan_control.mode` and `manual_state`.

## Simulation

Run the simulator with:

```bash
npm run simulate
```

The script inserts plausible readings every 10 seconds for each probe. To disable it, set `SIMULATION_ENABLED=false` in `.env.local`.

## Notes

- Keep `.env.local` out of source control.
- The dashboard uses Supabase Realtime subscriptions to update readings, alerts, and fan control instantly.
