/** The parts of TBA API v3 (and Statbotics v3) the app keeps on the device. */

export interface TbaEvent {
  key: string;
  name: string;
  short_name?: string | null;
  event_code: string;
  event_type: number;
  start_date: string;
  end_date: string;
  year: number;
  city?: string | null;
  state_prov?: string | null;
  timezone?: string | null;
  webcasts?: { type: string; channel: string; date?: string | null; file?: string | null }[];
}

export interface TbaTeam {
  key: string;
  team_number: number;
  nickname: string;
  name?: string;
  city?: string | null;
  state_prov?: string | null;
  rookie_year?: number | null;
}

export interface TbaVideo {
  type: string; // "youtube" | "tba"
  key: string; // YouTube id, sometimes with "?t=123" or "#t=..."
}

export interface TbaAlliance {
  score: number; // -1 when not played
  team_keys: string[];
  surrogate_team_keys?: string[];
  dq_team_keys?: string[];
}

export interface TbaMatch {
  key: string;
  comp_level: "qm" | "ef" | "qf" | "sf" | "f";
  set_number: number;
  match_number: number;
  event_key: string;
  alliances: { red: TbaAlliance; blue: TbaAlliance };
  winning_alliance: "red" | "blue" | "";
  /** Unix seconds. */
  time: number | null;
  predicted_time: number | null;
  actual_time: number | null;
  post_result_time?: number | null;
  score_breakdown: { red: Record<string, unknown>; blue: Record<string, unknown> } | null;
  videos: TbaVideo[];
}

export interface TbaOprs {
  oprs: Record<string, number>;
  dprs: Record<string, number>;
  ccwms: Record<string, number>;
}

export interface TbaRanking {
  rank: number;
  team_key: string;
  record?: { wins: number; losses: number; ties: number } | null;
  matches_played?: number;
  sort_orders?: number[];
}

/** One team's EPA, from Statbotics when it is up, otherwise our own estimate. */
export interface TeamEpa {
  team: number;
  /** Expected points added: total, auto, teleop, end game. */
  total: number;
  auto: number | null;
  teleop: number | null;
  endgame: number | null;
  source: "statbotics" | "steakout";
}

/** Everything the app saves on the device for one event. */
export interface EventBundle {
  key: string;
  event: TbaEvent;
  teams: TbaTeam[];
  matches: TbaMatch[];
  oprs: TbaOprs | null;
  rankings: TbaRanking[];
  epa: Record<number, TeamEpa>;
  /** When each source was last fetched (ms). Null: that source failed. */
  fetched: { tba: number; statbotics: number | null };
}

/** A team's season so far, for pre-scouting: every match they've played this year. */
export interface TeamSeason {
  team: number;
  year: number;
  events: TbaEvent[];
  matches: TbaMatch[];
  fetchedAt: number;
}
