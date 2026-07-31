export type ReadingRow = {
  id: number;
  probe_id: number;
  depth_m: number;
  temperature_c: number;
  moisture_pct: number;
  ambient_rh_pct: number;
  fan_on: boolean;
  created_at: string;
};

export type AlertRow = {
  id: number;
  message: string;
  probe_id: number | null;
  triggered_at: string;
};

export type FanControlRow = {
  id: number;
  mode: "auto" | "manual";
  manual_state: boolean;
  updated_at: string;
};
