import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseServer";

export async function POST(request: Request) {
  const supabaseAdmin = getSupabaseAdmin();
  const secret = request.headers.get("x-device-key");
  const expected = process.env.DEVICE_INGEST_KEY;

  if (!expected || secret !== expected) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { probe_id, depth_m, temperature_c, moisture_pct, ambient_rh_pct } = body;
  const parsed = {
    probe_id: Number(probe_id),
    depth_m: Number(depth_m),
    temperature_c: Number(temperature_c),
    moisture_pct: Number(moisture_pct),
    ambient_rh_pct: Number(ambient_rh_pct),
  };

  if (
    ![1, 2, 3].includes(parsed.probe_id) ||
    Number.isNaN(parsed.depth_m) ||
    Number.isNaN(parsed.temperature_c) ||
    Number.isNaN(parsed.moisture_pct) ||
    Number.isNaN(parsed.ambient_rh_pct)
  ) {
    return NextResponse.json({ error: "Invalid reading payload" }, { status: 400 });
  }

  const fanOn = parsed.ambient_rh_pct < 45 && parsed.moisture_pct >= 15.5;

  const readingResult = await supabaseAdmin.from("readings").insert([
    {
      probe_id: parsed.probe_id,
      depth_m: parsed.depth_m,
      temperature_c: parsed.temperature_c,
      moisture_pct: parsed.moisture_pct,
      ambient_rh_pct: parsed.ambient_rh_pct,
      fan_on: fanOn,
    },
  ]);

  if (readingResult.error) {
    return NextResponse.json({ error: readingResult.error.message }, { status: 500 });
  }

  if (fanOn) {
    await supabaseAdmin.from("alerts").insert([
      {
        message: `Probe ${parsed.probe_id} alert: ${parsed.moisture_pct.toFixed(1)}% moisture, RH ${parsed.ambient_rh_pct.toFixed(1)}%`,
        probe_id: parsed.probe_id,
      },
    ]);
  }

  const fanControl = await supabaseAdmin.from("fan_control").select("mode,manual_state").eq("id", 1).single();
  if (fanControl.error) {
    return NextResponse.json({ error: fanControl.error.message }, { status: 500 });
  }

  if (fanOn && fanControl.data?.mode === "auto") {
    await supabaseAdmin.from("fan_control").update({ manual_state: true, updated_at: new Date().toISOString() }).eq("id", 1);
  }

  return NextResponse.json({ inserted: true, fan_on: fanOn });
}
