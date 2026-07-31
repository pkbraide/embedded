import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseServer";

export async function POST(request: Request) {
  const supabaseAdmin = getSupabaseAdmin();
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { mode, manual_state } = body;
  if (!["auto", "manual"].includes(mode) || typeof manual_state !== "boolean") {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const result = await supabaseAdmin
    .from("fan_control")
    .update({ mode, manual_state, updated_at: new Date().toISOString() })
    .eq("id", 1);

  if (result.error) {
    return NextResponse.json({ error: result.error.message }, { status: 500 });
  }

  return NextResponse.json({ updated: true, data: result.data });
}
