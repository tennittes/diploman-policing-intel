// scripts/queue_scored_brief.js — Generates Dynamic, Boilerplate-Free Policing Intel Briefs Into news-queue.json & subdomain-queue.json
const fs = require("fs");
const path = require("path");

const DIPLOMAN_TIMES_URL = "https://www.diplomantimes.com";
const POLICING_SUBDOMAIN_URL = "https://policingintel.diplomantimes.com";
const POLICING_TRACKER_URL = "https://policingintel.diplomantimes.com/p/daily-policing-activities-tracker.html";
const POLICING_MACRO_URL = "https://policingintel.diplomantimes.com/p/daily-policing-macro-intelligence.html";

// Strict publication priority order (WAT = UTC+1):
// Subdomains (Slots 1–3):
//   1. footballtally:   06:00 WAT => 05:00 UTC (window 05:00-05:59 UTC)
//   2. policingintel:   07:00 WAT => 06:00 UTC (window 06:00-06:59 UTC)
//   3. governancescore: 08:00 WAT => 07:00 UTC (window 07:00-07:59 UTC)
// Main Domain — www.diplomantimes.com (Slots 4–6):
//   4. footballtally:   09:00 WAT => 08:00 UTC (window 08:00-08:59 UTC)
//   5. policingintel:   10:00 WAT => 09:00 UTC (window 09:00-09:59 UTC)
//   6. governancescore: 11:00 WAT => 10:00 UTC (window 10:00-10:59 UTC)
const VERTICAL_SCHEDULE_CONFIG = {
  footballtally: {
    prefix: "scored-ftb",
    subdomainPrefix: "sub-ftb",
    publishAfterTimeUtc: "08:00:00.000Z",
    subdomainPublishAfterTimeUtc: "05:00:00.000Z",
    windowUtc: "08:00-08:59 UTC",
    windowWat: "09:00-09:59 WAT",
    subdomainWindowUtc: "05:00-05:59 UTC",
    subdomainWindowWat: "06:00-06:59 WAT"
  },
  policingintel: {
    prefix: "scored-pol",
    subdomainPrefix: "sub-pol",
    publishAfterTimeUtc: "09:00:00.000Z",
    subdomainPublishAfterTimeUtc: "06:00:00.000Z",
    windowUtc: "09:00-09:59 UTC",
    windowWat: "10:00-10:59 WAT",
    subdomainWindowUtc: "06:00-06:59 UTC",
    subdomainWindowWat: "07:00-07:59 WAT"
  },
  governancescore: {
    prefix: "scored-gov",
    subdomainPrefix: "sub-gov",
    publishAfterTimeUtc: "10:00:00.000Z",
    subdomainPublishAfterTimeUtc: "07:00:00.000Z",
    windowUtc: "10:00-10:59 UTC",
    windowWat: "11:00-11:59 WAT",
    subdomainWindowUtc: "07:00-07:59 UTC",
    subdomainWindowWat: "08:00-08:59 WAT"
  }
};

const ZONE_BY_STATE = {
  "abia": "SE", "adamawa": "NE", "akwa ibom": "SS", "anambra": "SE",
  "bauchi": "NE", "bayelsa": "SS", "benue": "NC", "borno": "NE",
  "cross river": "SS", "delta": "SS", "ebonyi": "SE", "edo": "SS",
  "ekiti": "SW", "enugu": "SE", "fct": "NC", "fct abuja": "NC", "abuja": "NC",
  "gombe": "NE", "imo": "SE", "jigawa": "NW", "kaduna": "NW", "kano": "NW",
  "katsina": "NW", "kebbi": "NW", "kogi": "NC", "kwara": "NC",
  "lagos": "SW", "nasarawa": "NC", "niger": "NC", "ogun": "SW",
  "ondo": "SW", "osun": "SW", "oyo": "SW", "plateau": "NC",
  "rivers": "SS", "sokoto": "NW", "taraba": "NE", "yobe": "NE",
  "zamfara": "NW"
};

const ZONE_LABELS = {
  SW: "South-West",
  SS: "South-South",
  SE: "South-East",
  NC: "North-Central",
  NE: "North-East",
  NW: "North-West"
};

const FALLBACK_COMMISSIONERS_BY_COMMAND = {
  "abia": "Afolabi Wilfred Olutokunbo",
  "adamawa": "Kabir Hassan Umar",
  "akwa ibom": "Baba Mohammed Azare",
  "anambra": "Nnanna Oji Ama",
  "bauchi": "Sani-Omolori Aliyu",
  "bayelsa": "Saka Adewale Ajao",
  "benue": "Cletus Nwadiogbu",
  "borno": "Naziru Abdulmajid",
  "cross river": "Ajo Geoffrey Ordue",
  "delta": "Samuel Erale Etaifo",
  "ebonyi": "Hope Urunwa Okafor",
  "edo": "Patrick Daaor",
  "ekiti": "Michael Falade",
  "enugu": "Fidelis Ndubuisi Ogarabe",
  "fct": "Ahmed Mohammed Sanusi",
  "fct abuja": "Ahmed Mohammed Sanusi",
  "abuja": "Ahmed Mohammed Sanusi",
  "gombe": "Umar Ahmed Chuso",
  "imo": "Audu Bosso",
  "jigawa": "Tijani Murtala",
  "kaduna": "Muhammad Rabiu",
  "kano": "Ibrahim Adamu Bakori",
  "katsina": "Ali Umar Fage",
  "kebbi": "Umar Mohammed Hadejia",
  "kogi": "Naziru Bello Kankarofi",
  "kwara": "Ojo Adekimi",
  "lagos": "Tijani Fatai",
  "nasarawa": "Sheikh Mohammed Danko",
  "niger": "Salisu Bello Fago",
  "ogun": "Bode Ojajuni",
  "ondo": "Johnson Ayodeji Babalola",
  "osun": "Ibrahim Zungura",
  "oyo": "Ayodeji Olugbenga Abimbola",
  "plateau": "Sunday J. Okeobor",
  "rivers": "Olugbenga A. Adepoju",
  "sokoto": "Hayatu Hassan Shaffa",
  "taraba": "Edwin Ogbegbagha",
  "yobe": "Usman Kamfani Jibrin",
  "zamfara": "Usman Sheikh Adamu"
};

function normalizeCommandKey(commandState) {
  return String(commandState || "")
    .toLowerCase()
    .replace(/\b(state|command|police|force|of|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sameEntity(a, b) {
  const na = normalizeCommandKey(a);
  const nb = normalizeCommandKey(b);
  return Boolean(na && nb && na === nb);
}

function loadCommissionersRegistry(repoRoot) {
  const candidates = [
    path.join(repoRoot || ".", "commissioners-registry.json"),
    path.join(repoRoot || ".", "config", "commissioners-registry.json"),
    path.join(__dirname, "..", "commissioners-registry.json")
  ];
  let rawRegistry = {};
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      try {
        rawRegistry = JSON.parse(fs.readFileSync(p, "utf8")) || {};
        break;
      } catch (_) {
        rawRegistry = {};
      }
    }
  }

  const normalizedMap = {};
  for (const [k, entry] of Object.entries(rawRegistry)) {
    const norm = normalizeCommandKey(k);
    normalizedMap[norm] = { ...entry, canonicalState: k };
    if (norm === "fct abuja" || norm === "fct" || norm === "abuja") {
      normalizedMap["fct"] = { ...entry, canonicalState: k };
      normalizedMap["fct abuja"] = { ...entry, canonicalState: k };
      normalizedMap["abuja"] = { ...entry, canonicalState: k };
    }
  }
  return normalizedMap;
}

function resolveCommissionerProfile(commandState, registryMap = {}) {
  const key = normalizeCommandKey(commandState);
  const found = registryMap[key];
  if (found && found.executive) {
    return {
      executive: String(found.executive).trim(),
      title: String(found.title || "Commissioner of Police").trim(),
      src: String(found.src || "").trim(),
      alt: String(found.alt || `${commandState} Commissioner of Police ${found.executive}`).trim(),
      aria_label: String(
        found.aria_label || `${commandState} Commissioner of Police ${found.executive} Policing Intelligence`
      ).trim()
    };
  }
  const fallbackExec = FALLBACK_COMMISSIONERS_BY_COMMAND[key] || `${commandState} Command`;
  return {
    executive: fallbackExec,
    title: "Commissioner of Police",
    src: "",
    alt: `${commandState} Commissioner of Police ${fallbackExec}`,
    aria_label: `${commandState} Commissioner of Police ${fallbackExec} Policing Intelligence`
  };
}

function resolveZone(row) {
  const rawZone = String(row.zone || row.geopolitical_zone || row.region || "").trim().toUpperCase();
  if (["SW", "SS", "SE", "NC", "NE", "NW"].includes(rawZone)) return rawZone;
  const st = normalizeCommandKey(row.entity || row.state || row.command || row.jurisdiction || "");
  return ZONE_BY_STATE[st] || "OTHER";
}

function resolveCommissionerName(commandState, registryMap = {}) {
  return resolveCommissionerProfile(commandState, registryMap).executive;
}

function computeZoneStats(records, opts) {
  const buckets = {
    SW: { primary: [], secondary: [], leader: null, leaderScore: -999 },
    SS: { primary: [], secondary: [], leader: null, leaderScore: -999 },
    SE: { primary: [], secondary: [], leader: null, leaderScore: -999 },
    NC: { primary: [], secondary: [], leader: null, leaderScore: -999 },
    NE: { primary: [], secondary: [], leader: null, leaderScore: -999 },
    NW: { primary: [], secondary: [], leader: null, leaderScore: -999 }
  };

  for (const row of records || []) {
    const z = resolveZone(row);
    if (!buckets[z]) continue;

    const pVal = opts.primaryKeys
      .map((k) => Number(row[k]))
      .find((v) => Number.isFinite(v));
    const sVal = opts.secondaryKeys
      .map((k) => Number(row[k]))
      .find((v) => Number.isFinite(v));

    if (Number.isFinite(pVal)) {
      buckets[z].primary.push(pVal);
      if (pVal > buckets[z].leaderScore) {
        buckets[z].leaderScore = pVal;
        buckets[z].leader = row;
      }
    }
    if (Number.isFinite(sVal)) buckets[z].secondary.push(sVal);
  }

  return Object.entries(buckets)
    .map(([zone, vals]) => {
      const pMean = vals.primary.length
        ? vals.primary.reduce((a, b) => a + b, 0) / vals.primary.length
        : 0;
      const sMean = vals.secondary.length
        ? vals.secondary.reduce((a, b) => a + b, 0) / vals.secondary.length
        : 0;
      return {
        zone,
        zoneLabel: ZONE_LABELS[zone] || zone,
        count: vals.primary.length || vals.secondary.length,
        pMean: Number(pMean.toFixed(1)),
        sMean: Number(sMean.toFixed(1)),
        leader: vals.leader,
        leaderScore: vals.leaderScore > -999 ? vals.leaderScore : 0
      };
    })
    .filter((z) => z.count > 0);
}

function buildRegionalMeanBullet(records, opts) {
  const zoneStats = computeZoneStats(records, opts);

  if (!zoneStats.length) {
    return `Subnational comparisons span all 37 ${opts.entityLabel} nationwide.`;
  }

  const byPrimary = [...zoneStats].sort((a, b) => b.pMean - a.pMean);
  const bySecondary = [...zoneStats].sort((a, b) => b.sMean - a.sMean);

  const rankedPrimaryStr = byPrimary
    .map((z) => `${z.zone} (${z.pMean.toFixed(1)} ${opts.primaryUnit})`)
    .join(", ");

  const topSecondary = bySecondary[0];
  const lowSecondary = bySecondary[bySecondary.length - 1];

  return `Regional mean ${opts.primaryUnit} averages rank ${rankedPrimaryStr}, while mean ${opts.secondaryUnit} ranges from ${topSecondary.zone} (${topSecondary.sMean.toFixed(1)} ${opts.secondaryUnit}) to ${lowSecondary.zone} (${lowSecondary.sMean.toFixed(1)} ${opts.secondaryUnit}) across all 37 ${opts.entityLabel}.`;
}

const SOCIAL_EXCERPT_CTA = {
  governancescore: "Read the full 37-jurisdiction brief:",
  policingintel: "Read the full 37-jurisdiction brief:",
  footballtally: "Read the full multi-league telemetry brief:"
};

function buildSocialExcerpt({ vertical, title, summary, url }) {
  const cleanTitle = String(title || "").trim();
  const cleanSummary = String(summary || "").trim();
  const targetUrl = String(url || DIPLOMAN_TIMES_URL).trim();
  const cta = SOCIAL_EXCERPT_CTA[vertical] || "Read the full 37-jurisdiction brief:";
  return [cleanTitle, cleanSummary, `${cta} ${targetUrl}`].filter(Boolean).join("\n\n");
}

function loadJson(filePath, fallback) {
  if (!filePath || !fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function saveJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function formatDelta(val) {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return "0.0";
  const rounded = Math.abs(Number(n.toFixed(1))) === 0 ? 0 : Number(n.toFixed(1));
  if (rounded > 0) return `+${rounded.toFixed(1)}`;
  return rounded.toFixed(1);
}

function formatNum(val, decimals = 1) {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return (0).toFixed(decimals);
  return n.toFixed(decimals);
}

function formatList(items, formatter, conjunction = "and") {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  if (list.length === 0) return "";
  const formatted = list.map((item, idx) => formatter(item, idx));
  if (formatted.length === 1) return formatted[0];
  if (formatted.length === 2) return `${formatted[0]} ${conjunction} ${formatted[1]}`;
  return `${formatted.slice(0, -1).join(", ")}, ${conjunction} ${formatted[formatted.length - 1]}`;
}

function normalizeUtcDate(dateStr, fallbackDate) {
  const raw = String(dateStr || "").trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return fallbackDate;
}

/**
 * Deduplicates by (vertical, run_date_utc) and sorts strictly chronologically
 * (oldest run_date_utc first -> newest run_date_utc last).
 */
function sortAndDedupeQueueChronologically(items) {
  const bySlot = new Map();
  const passthrough = [];

  for (const item of items || []) {
    if (!item || typeof item !== "object") continue;
    const vert = String(item.vertical || "").toLowerCase();
    const runDate = String(item.run_date_utc || "").slice(0, 10);
    if (!vert || !runDate) {
      passthrough.push(item);
      continue;
    }
    const key = `${vert}::${runDate}`;
    const existing = bySlot.get(key);
    if (!existing) {
      bySlot.set(key, item);
    } else if (item.published === true && existing.published !== true) {
      bySlot.set(key, item);
    } else if (existing.published !== true && item.published !== true) {
      bySlot.set(key, item);
    }
  }

  return [...passthrough, ...bySlot.values()].sort((a, b) => {
    const da = String(a.run_date_utc || "9999-99-99").slice(0, 10);
    const db = String(b.run_date_utc || "9999-99-99").slice(0, 10);
    if (da !== db) return da.localeCompare(db);
    const pa = String(a.publish_after_utc || "");
    const pb = String(b.publish_after_utc || "");
    if (pa !== pb) return pa.localeCompare(pb);
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
}

function getUtcDow(dateStr) {
  const clean = String(dateStr || "").slice(0, 10);
  const d = new Date(`${clean}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? 1 : d.getUTCDay(); // 0=Sun, ..., 6=Sat
}

function shiftUtcDays(dateStr, deltaDays) {
  const clean = String(dateStr || "").slice(0, 10);
  const d = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return clean;
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function deriveMondayOfWeek(anchorDateStr) {
  const clean = String(anchorDateStr || "").slice(0, 10);
  const dow = getUtcDow(clean); // 0=Sun, 1=Mon, ..., 5=Fri, 6=Sat
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  return shiftUtcDays(clean, offsetToMonday);
}

function normalizeWeeklyRow(r, defaultDays = 5) {
  return {
    entity: r.entity || r.state || "—",
    zone: resolveZone(r),
    days_tracked: Number(r.days_tracked ?? r.tracked_days ?? defaultDays),
    weekly_mean_primary: Number(r.weekly_mean_primary ?? r.weekly_mean ?? r.SPS ?? r.sps ?? 0),
    weekly_net_delta: Number(r.weekly_net_delta ?? r.SPS_delta ?? r.sps_delta ?? 0),
    friday_score: Number(r.friday_score ?? r.friday_primary ?? r.SPS ?? r.sps ?? 0),
    secondary_mean: Number(r.secondary_mean ?? r.weekly_mean_secondary ?? r.JTI ?? r.jti ?? 0),
    headline: String(r.headline || "").trim()
  };
}

function normalizeMonthlyRow(r, defaultDays = 9) {
  return {
    entity: r.entity || r.state || "—",
    zone: resolveZone(r),
    days_tracked: Number(r.days_tracked ?? r.tracked_days ?? defaultDays),
    mtd_mean_primary: Number(r.mtd_mean_primary ?? r.mtd_mean ?? r.SPS ?? r.sps ?? 0),
    mtd_net_delta: Number(r.mtd_net_delta ?? r.SPS_delta ?? r.sps_delta ?? 0),
    friday_score: Number(r.friday_score ?? r.friday_primary ?? r.SPS ?? r.sps ?? 0),
    mtd_secondary_mean: Number(r.mtd_secondary_mean ?? r.JTI ?? r.jti ?? 0),
    headline: String(r.headline || "").trim()
  };
}

function resolveRollupContext(selection, metrics, runDate) {
  const dow = getUtcDow(runDate);
  const isWeekendDay = dow === 0 || dow === 6;
  const role = String(selection.role || "").toLowerCase();
  const rollupCtxRaw =
    selection.weekend_rollup_context ||
    selection.weekend_summary_context ||
    {};
  const summaryType = String(rollupCtxRaw.summary_type || "").toLowerCase();
  const angleId = Number(selection.selected_angle_id || 0);
  const cadenceMode =
    selection.cadence_mode ||
    metrics.cadence_mode ||
    (dow === 6
      ? "weekend_weekly_summary"
      : dow === 0
        ? "weekend_monthly_average"
        : "weekday_active");

  const isWeeklyRollover =
    angleId === 23 ||
    /friday_rollover|weekly_rollup/i.test(String(cadenceMode || ""));

  const isSaturdayWeekly =
    isWeeklyRollover ||
    (isWeekendDay &&
      (dow === 6 ||
        role === "saturday_weekly_summary" ||
        cadenceMode === "weekend_weekly_summary" ||
        summaryType === "weekly_ending_friday" ||
        (angleId >= 26 && angleId <= 28)));

  const isSundayMonthly =
    isWeekendDay &&
    !isSaturdayWeekly &&
    (dow === 0 ||
      role === "sunday_monthly_average" ||
      role === "sunday_monthly_cumulative" ||
      cadenceMode === "weekend_monthly_average" ||
      cadenceMode === "weekend_monthly_cumulative" ||
      summaryType === "monthly_average_shift_mtd" ||
      summaryType === "monthly_cumulative_mtd" ||
      (angleId >= 29 && angleId <= 31));

  const rollups = metrics.weekend_rollups || {};
  const legacyWeekly = rollups.weekly_summary || {};
  const legacyMonthly = rollups.monthly_cumulative || rollups.monthly_summary || {};
  const fallbackJurisdictions = Array.isArray(metrics.jurisdictions) ? metrics.jurisdictions : [];

  const weekEndDate = normalizeUtcDate(
    rollups.week_end_date ||
      rollups.week_ending_friday ||
      legacyWeekly.week_end_date ||
      legacyWeekly.week_ending_date ||
      legacyWeekly.week_ending_friday ||
      rollupCtxRaw.week_end_date ||
      rollupCtxRaw.week_ending_friday ||
      metrics.effective_data_date ||
      (dow === 6 ? shiftUtcDays(runDate, -1) : dow === 0 ? shiftUtcDays(runDate, -2) : runDate),
    runDate
  );

  const rawExplicitStart =
    rollups.week_start_date ||
    legacyWeekly.week_start_date ||
    rollupCtxRaw.week_start_date ||
    metrics.week_start_date ||
    "";

  const weekStartDate = rawExplicitStart
    ? normalizeUtcDate(rawExplicitStart, deriveMondayOfWeek(weekEndDate))
    : deriveMondayOfWeek(weekEndDate);

  const trackedDaysWeek = Number(
    rollups.days_tracked_in_week ??
      legacyWeekly.tracked_days ??
      rollupCtxRaw.days_tracked_in_week ??
      rollupCtxRaw.weekly_tracked_days ??
      5
  );
  const trackedDaysMonth = Number(
    rollups.days_tracked_in_month ??
      legacyMonthly.tracked_days ??
      rollupCtxRaw.days_tracked_in_month ??
      rollupCtxRaw.monthly_tracked_days ??
      9
  );

  const rawWeeklyList = Array.isArray(rollups.weekly_rankings) && rollups.weekly_rankings.length
    ? rollups.weekly_rankings
    : Array.isArray(legacyWeekly.rankings) && legacyWeekly.rankings.length
    ? legacyWeekly.rankings
    : Array.isArray(legacyWeekly.jurisdictions) && legacyWeekly.jurisdictions.length
    ? legacyWeekly.jurisdictions
    : Array.isArray(rollups.weekly_top3) && rollups.weekly_top3.length
    ? rollups.weekly_top3
    : Array.isArray(legacyWeekly.top3) && legacyWeekly.top3.length
    ? legacyWeekly.top3
    : fallbackJurisdictions;

  const weeklyRankings = rawWeeklyList
    .map((r) => normalizeWeeklyRow(r, trackedDaysWeek))
    .sort((a, b) => b.weekly_mean_primary - a.weekly_mean_primary || b.weekly_net_delta - a.weekly_net_delta);

  const rawWeeklyTop3 = Array.isArray(rollups.weekly_top3) && rollups.weekly_top3.length
    ? rollups.weekly_top3.map((r) => normalizeWeeklyRow(r, trackedDaysWeek))
    : Array.isArray(legacyWeekly.top3) && legacyWeekly.top3.length
    ? legacyWeekly.top3.map((r) => normalizeWeeklyRow(r, trackedDaysWeek))
    : weeklyRankings.slice(0, 3);

  const rawWeeklyBottom3 = Array.isArray(rollups.weekly_bottom3) && rollups.weekly_bottom3.length
    ? rollups.weekly_bottom3.map((r) => normalizeWeeklyRow(r, trackedDaysWeek))
    : Array.isArray(legacyWeekly.bottom3) && legacyWeekly.bottom3.length
    ? legacyWeekly.bottom3.map((r) => normalizeWeeklyRow(r, trackedDaysWeek))
    : [...weeklyRankings].sort((a, b) => a.weekly_mean_primary - b.weekly_mean_primary || a.weekly_net_delta - b.weekly_net_delta).slice(0, 3);

  const rawWeeklyMover = rollups.weekly_top_mover || legacyWeekly.top_mover;
  const weeklyTopMover = rawWeeklyMover && rawWeeklyMover.entity
    ? normalizeWeeklyRow(rawWeeklyMover, trackedDaysWeek)
    : [...weeklyRankings].sort((a, b) => b.weekly_net_delta - a.weekly_net_delta)[0] || weeklyRankings[0] || null;

  const rawWeeklyZones = Array.isArray(rollups.weekly_zone_rankings) && rollups.weekly_zone_rankings.length
    ? rollups.weekly_zone_rankings
    : Array.isArray(legacyWeekly.zone_rankings) && legacyWeekly.zone_rankings.length
    ? legacyWeekly.zone_rankings
    : [];

  const weeklyZoneRankings = rawWeeklyZones.length
    ? rawWeeklyZones
        .map((z) => ({
          zone: z.zone,
          zone_mean_score: Number(z.mean_score ?? z.zone_mean_score ?? 0),
          entity_count: Number(z.entity_count ?? z.jurisdiction_count ?? 0)
        }))
        .sort((a, b) => b.zone_mean_score - a.zone_mean_score)
    : computeZoneStats(weeklyRankings, {
        primaryKeys: ["weekly_mean_primary"],
        secondaryKeys: ["secondary_mean"]
      })
        .map((z) => ({ zone: z.zone, zone_mean_score: z.pMean, entity_count: z.count }))
        .sort((a, b) => b.zone_mean_score - a.zone_mean_score);

  const rawMonthlyList = Array.isArray(rollups.monthly_rankings) && rollups.monthly_rankings.length
    ? rollups.monthly_rankings
    : Array.isArray(legacyMonthly.rankings) && legacyMonthly.rankings.length
    ? legacyMonthly.rankings
    : Array.isArray(legacyMonthly.jurisdictions) && legacyMonthly.jurisdictions.length
    ? legacyMonthly.jurisdictions
    : Array.isArray(rollups.monthly_top3) && rollups.monthly_top3.length
    ? rollups.monthly_top3
    : Array.isArray(legacyMonthly.top3) && legacyMonthly.top3.length
    ? legacyMonthly.top3
    : fallbackJurisdictions;

  const monthlyRankings = rawMonthlyList
    .map((r) => normalizeMonthlyRow(r, trackedDaysMonth))
    .sort((a, b) => b.mtd_mean_primary - a.mtd_mean_primary || b.mtd_net_delta - a.mtd_net_delta);

  const rawMonthlyTop3 = Array.isArray(rollups.monthly_top3) && rollups.monthly_top3.length
    ? rollups.monthly_top3.map((r) => normalizeMonthlyRow(r, trackedDaysMonth))
    : Array.isArray(legacyMonthly.top3) && legacyMonthly.top3.length
    ? legacyMonthly.top3.map((r) => normalizeMonthlyRow(r, trackedDaysMonth))
    : monthlyRankings.slice(0, 3);

  const rawMonthlyBottom3 = Array.isArray(rollups.monthly_bottom3) && rollups.monthly_bottom3.length
    ? rollups.monthly_bottom3.map((r) => normalizeMonthlyRow(r, trackedDaysMonth))
    : Array.isArray(legacyMonthly.bottom3) && legacyMonthly.bottom3.length
    ? legacyMonthly.bottom3.map((r) => normalizeMonthlyRow(r, trackedDaysMonth))
    : [...monthlyRankings].sort((a, b) => a.mtd_mean_primary - b.mtd_mean_primary || a.mtd_net_delta - b.mtd_net_delta).slice(0, 3);

  const rawMonthlyMover = rollups.monthly_top_mover || legacyMonthly.top_mover;
  const monthlyTopMover = rawMonthlyMover && rawMonthlyMover.entity
    ? normalizeMonthlyRow(rawMonthlyMover, trackedDaysMonth)
    : [...monthlyRankings].sort((a, b) => b.mtd_net_delta - a.mtd_net_delta)[0] || monthlyRankings[0] || null;

  const rawMonthlyZones = Array.isArray(rollups.monthly_zone_rankings) && rollups.monthly_zone_rankings.length
    ? rollups.monthly_zone_rankings
    : Array.isArray(legacyMonthly.zone_rankings) && legacyMonthly.zone_rankings.length
    ? legacyMonthly.zone_rankings
    : [];

  const monthlyZoneRankings = rawMonthlyZones.length
    ? rawMonthlyZones
        .map((z) => ({
          zone: z.zone,
          zone_mean_score: Number(z.mean_score ?? z.zone_mean_score ?? z.mean_cumulative ?? 0),
          entity_count: Number(z.entity_count ?? z.jurisdiction_count ?? 0)
        }))
        .sort((a, b) => b.zone_mean_score - a.zone_mean_score)
    : computeZoneStats(monthlyRankings, {
        primaryKeys: ["mtd_mean_primary"],
        secondaryKeys: ["mtd_secondary_mean"]
      })
        .map((z) => ({
          zone: z.zone,
          zone_mean_score: z.pMean,
          entity_count: z.count
        }))
        .sort((a, b) => b.zone_mean_score - a.zone_mean_score);

  return {
    cadenceMode,
    isWeeklyRollover,
    isSaturdayWeekly,
    isSundayMonthly,
    isoWeek: selection.iso_week || metrics.iso_week || rollups.iso_week || legacyWeekly.iso_week || "",
    weekNumber: selection.week_number || metrics.week_number || legacyWeekly.week_number || null,
    monthKey: selection.month_key || metrics.month_key || rollups.month_key || legacyMonthly.month_key || runDate.slice(0, 7),
    weekStartDate,
    weekEndDate,
    weekly: {
      tracked_days: trackedDaysWeek,
      week_start_date: weekStartDate,
      week_end_date: weekEndDate,
      rankings: weeklyRankings,
      top3: rawWeeklyTop3,
      bottom3: rawWeeklyBottom3,
      top_mover: weeklyTopMover,
      zone_rankings: weeklyZoneRankings
    },
    monthly: {
      tracked_days: trackedDaysMonth,
      end_date: weekEndDate,
      rankings: monthlyRankings,
      top3: rawMonthlyTop3,
      bottom3: rawMonthlyBottom3,
      top_mover: monthlyTopMover,
      zone_rankings: monthlyZoneRankings
    }
  };
}

/**
 * Post-build safeguard preventing daily single-day leaders from leaking into
 * weekly rollover headlines (e.g., Angle 23 / Friday rollover / Saturday weekly).
 */
function assertNoScopeLeak(entry) {
  const title = String(entry?.title || "");
  const isWeeklyTitle = /\b(weekly|7-day|rollover)\b/i.test(title);
  const dailyTop = String(entry?.policing_context?.top_command || "").trim();
  const weeklyTop = String(entry?.weekend_rollup_context?.weekly_top_command || "").trim();

  if (isWeeklyTitle && weeklyTop && dailyTop && !sameEntity(weeklyTop, dailyTop)) {
    if (title.includes(dailyTop) && !title.includes(weeklyTop)) {
      throw new Error(
        `[SCOPE-LEAK BLOCKED] Weekly headline "${title}" mentions daily leader "${dailyTop}" instead of weekly leader "${weeklyTop}".`
      );
    }
  }
}

function getVerticalSchedule(vertical) {
  const key = String(vertical || "policingintel").toLowerCase();
  return (
    VERTICAL_SCHEDULE_CONFIG[key] || {
      prefix: `scored-${key || "pol"}`,
      subdomainPrefix: `sub-${key || "pol"}`,
      publishAfterTimeUtc: "09:00:00.000Z",
      subdomainPublishAfterTimeUtc: "06:00:00.000Z",
      windowUtc: "09:00-09:59 UTC",
      windowWat: "10:00-10:59 WAT",
      subdomainWindowUtc: "06:00-06:59 UTC",
      subdomainWindowWat: "07:00-07:59 WAT"
    }
  );
}

function resolveScheduleFields(runDateUtc, vertical, nowIso = new Date().toISOString(), isSubdomain = false) {
  const todayUtc = nowIso.slice(0, 10);
  const targetDate = normalizeUtcDate(runDateUtc, todayUtc);
  const isDue = targetDate <= todayUtc;
  const sched = getVerticalSchedule(vertical);
  const afterTime = isSubdomain ? sched.subdomainPublishAfterTimeUtc : sched.publishAfterTimeUtc;
  const winUtc = isSubdomain ? sched.subdomainWindowUtc : sched.windowUtc;
  const winWat = isSubdomain ? sched.subdomainWindowWat : sched.windowWat;

  return {
    run_date_utc: targetDate,
    status: isDue ? "queued" : "scheduled_future",
    queued_at_utc: isDue ? nowIso : null,
    publish_after_utc: `${targetDate}T${afterTime}`,
    publish_window_utc: winUtc,
    publish_window_wat: winWat,
    prepared_at_utc: nowIso
  };
}

function promoteDueScheduledItems(items, nowIso = new Date().toISOString(), isSubdomain = false) {
  const todayUtc = nowIso.slice(0, 10);
  return items.map((item) => {
    if (!item || item.published === true) return item;
    const itemRunDate = normalizeUtcDate(item.run_date_utc, todayUtc);
    const isDue = itemRunDate <= todayUtc;
    const sched = getVerticalSchedule(item.vertical);
    const afterTime = isSubdomain ? sched.subdomainPublishAfterTimeUtc : sched.publishAfterTimeUtc;
    const winUtc = isSubdomain ? sched.subdomainWindowUtc : sched.windowUtc;
    const winWat = isSubdomain ? sched.subdomainWindowWat : sched.windowWat;

    if (isDue && (item.status === "scheduled_future" || !item.queued_at_utc)) {
      return {
        ...item,
        status: "queued",
        queued_at_utc: nowIso,
        publish_after_utc: item.publish_after_utc || `${itemRunDate}T${afterTime}`,
        publish_window_utc: item.publish_window_utc || winUtc,
        publish_window_wat: item.publish_window_wat || winWat
      };
    }
    return item;
  });
}

/* ===========================
   XML/HTML ESCAPER & 37-COMMAND SUBDOMAIN LEDGER TABLE
   =========================== */
function escapeXml(str) {
  const amp = String.fromCharCode(38);
  const lt = String.fromCharCode(60);
  const gt = String.fromCharCode(62);
  const quot = String.fromCharCode(34);
  const apos = String.fromCharCode(39);
  return String(str ?? "")
    .split(amp).join(amp + "amp;")
    .split(lt).join(amp + "lt;")
    .split(gt).join(amp + "gt;")
    .split(quot).join(amp + "quot;")
    .split(apos).join(amp + "apos;");
}

function buildPolicingSubdomainTableHtml(jurisdictions, dateStr, registryMap = {}, rollupCtx = null) {
  const footerHtml = `<div style="padding: 10px 14px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 12px; line-height: 1.4; color: #475569;">
    Track live command operations on the <a href="${POLICING_TRACKER_URL}" style="color: #1d4ed8; font-weight: 600;">Daily Policing Activities Tracker</a> or inspect regional macro spreads on <a href="${POLICING_MACRO_URL}" style="color: #1d4ed8; font-weight: 600;">Daily Policing Macro Intelligence</a>.
  </div>`;

  // WEEKLY ROLLUP TABLE (FRIDAY ROLLOVER & SATURDAY WEEKLY)
  if (rollupCtx && rollupCtx.isSaturdayWeekly && Array.isArray(rollupCtx.weekly.rankings) && rollupCtx.weekly.rankings.length) {
    const wLabel = rollupCtx.isoWeek || "Weekly";
    const rowsHtml = rollupCtx.weekly.rankings
      .map((row, idx) => {
        const entity = String(row.entity || "—").trim();
        const zone = escapeXml(row.zone || resolveZone(row));
        const cp = escapeXml(resolveCommissionerName(entity, registryMap));
        const meanSps = formatNum(row.weekly_mean_primary, 1);
        const netDelta = formatDelta(row.weekly_net_delta);
        const friClose = formatNum(row.friday_score, 1);
        const avgJti = formatNum(row.secondary_mean, 1);
        const deltaColor = Number(row.weekly_net_delta ?? 0) >= 0 ? "#047857" : "#b45309";
        const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";

        return `
        <tr style="background: ${bg}; border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 8px 10px; font-size: 12.5px; color: #64748b; font-weight: 700; white-space: nowrap;">#${idx + 1}</td>
          <td style="padding: 8px 10px; font-size: 13px; color: #0f172a; font-weight: 700; white-space: nowrap; position: sticky; left: 0; z-index: 2; background: ${bg}; box-shadow: 2px 0 4px rgba(15,23,42,0.06);">${escapeXml(entity)}</td>
          <td style="padding: 8px 10px; font-size: 12px; color: #0369a1; font-weight: 700; white-space: nowrap;">${zone}</td>
          <td style="padding: 8px 10px; font-size: 12.5px; color: #334155; white-space: nowrap;">CP ${cp}</td>
          <td style="padding: 8px 10px; font-size: 13px; color: #0f172a; font-weight: 700; white-space: nowrap;">${meanSps}</td>
          <td style="padding: 8px 10px; font-size: 12.5px; color: ${deltaColor}; font-weight: 700; white-space: nowrap;">${netDelta}</td>
          <td style="padding: 8px 10px; font-size: 13px; color: #334155; white-space: nowrap;">${friClose}</td>
          <td style="padding: 8px 10px; font-size: 13px; color: #334155; white-space: nowrap;">${avgJti}</td>
        </tr>`;
      })
      .join("");

    return `
    <div style="margin: 20px 0 24px; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #ffffff;">
      <div style="background: #091326; color: #ffffff; padding: 11px 14px; font-size: 13px; font-weight: 700; letter-spacing: 0.4px; line-height: 1.35;">
        DIPLOMAN POLICING INTEL: WEEKLY AVERAGE & SHIFT LEDGER (${escapeXml(wLabel)} | ${escapeXml(rollupCtx.weekStartDate)} to ${escapeXml(rollupCtx.weekEndDate)} | ${rollupCtx.weekly.tracked_days} Sessions)
      </div>
      <div style="width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; line-height: 1.35; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
          <thead>
            <tr style="background: #f1f5f9; border-bottom: 2px solid #cbd5e1; color: #1e293b; font-size: 11.5px; text-transform: uppercase;">
              <th style="padding: 9px 10px; white-space: nowrap;">Rank</th>
              <th style="padding: 9px 10px; white-space: nowrap; position: sticky; left: 0; z-index: 3; background: #f1f5f9; box-shadow: 2px 0 4px rgba(15,23,42,0.06);">Jurisdiction</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Zone</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Commissioner of Police</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Weekly Avg SPS</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Weekly Net Δ</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Fri Close</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Avg JTI</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
      ${footerHtml}
    </div>
  `.trim();
  }

  // SUNDAY MONTH-TO-DATE AVERAGE & SHIFT TABLE
  if (rollupCtx && rollupCtx.isSundayMonthly && Array.isArray(rollupCtx.monthly.rankings) && rollupCtx.monthly.rankings.length) {
    const rowsHtml = rollupCtx.monthly.rankings
      .map((row, idx) => {
        const entity = String(row.entity || "—").trim();
        const zone = escapeXml(row.zone || resolveZone(row));
        const cp = escapeXml(resolveCommissionerName(entity, registryMap));
        const meanSps = formatNum(row.mtd_mean_primary, 1);
        const netDelta = formatDelta(row.mtd_net_delta);
        const friClose = formatNum(row.friday_score, 1);
        const avgJti = formatNum(row.mtd_secondary_mean, 1);
        const deltaColor = Number(row.mtd_net_delta ?? 0) >= 0 ? "#047857" : "#b45309";
        const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";

        return `
        <tr style="background: ${bg}; border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 8px 10px; font-size: 12.5px; color: #64748b; font-weight: 700; white-space: nowrap;">#${idx + 1}</td>
          <td style="padding: 8px 10px; font-size: 13px; color: #0f172a; font-weight: 700; white-space: nowrap; position: sticky; left: 0; z-index: 2; background: ${bg}; box-shadow: 2px 0 4px rgba(15,23,42,0.06);">${escapeXml(entity)}</td>
          <td style="padding: 8px 10px; font-size: 12px; color: #0369a1; font-weight: 700; white-space: nowrap;">${zone}</td>
          <td style="padding: 8px 10px; font-size: 12.5px; color: #334155; white-space: nowrap;">CP ${cp}</td>
          <td style="padding: 8px 10px; font-size: 13px; color: #0f172a; font-weight: 700; white-space: nowrap;">${meanSps}</td>
          <td style="padding: 8px 10px; font-size: 12.5px; color: ${deltaColor}; font-weight: 700; white-space: nowrap;">${netDelta}</td>
          <td style="padding: 8px 10px; font-size: 13px; color: #334155; white-space: nowrap;">${friClose}</td>
          <td style="padding: 8px 10px; font-size: 13px; color: #334155; white-space: nowrap;">${avgJti}</td>
        </tr>`;
      })
      .join("");

    return `
    <div style="margin: 20px 0 24px; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #ffffff;">
      <div style="background: #091326; color: #ffffff; padding: 11px 14px; font-size: 13px; font-weight: 700; letter-spacing: 0.4px; line-height: 1.35;">
        DIPLOMAN POLICING INTEL: MONTH-TO-DATE AVERAGE & SHIFT LEDGER (${escapeXml(rollupCtx.monthKey)} | Through ${escapeXml(rollupCtx.monthly.end_date)} | ${rollupCtx.monthly.tracked_days} Sessions)
      </div>
      <div style="width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; line-height: 1.35; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
          <thead>
            <tr style="background: #f1f5f9; border-bottom: 2px solid #cbd5e1; color: #1e293b; font-size: 11.5px; text-transform: uppercase;">
              <th style="padding: 9px 10px; white-space: nowrap;">Rank</th>
              <th style="padding: 9px 10px; white-space: nowrap; position: sticky; left: 0; z-index: 3; background: #f1f5f9; box-shadow: 2px 0 4px rgba(15,23,42,0.06);">Jurisdiction</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Zone</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Commissioner of Police</th>
              <th style="padding: 9px 10px; white-space: nowrap;">MTD Avg SPS</th>
              <th style="padding: 9px 10px; white-space: nowrap;">MTD Net Δ</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Fri Close</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Avg JTI</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
      ${footerHtml}
    </div>
  `.trim();
  }

  // WEEKDAY (MONDAY-FRIDAY) DAILY TABLE
  const list = Array.isArray(jurisdictions) ? jurisdictions : [];
  if (!list.length) return "";

  const ranked = list
    .slice()
    .sort((a, b) => Number(b.SPS ?? b.sps ?? 0) - Number(a.SPS ?? a.sps ?? 0));
  const rowsHtml = ranked
    .map((row, idx) => {
      const entity = String(row.entity || row.state || "—").trim();
      const zone = escapeXml(resolveZone(row));
      const cp = escapeXml(resolveCommissionerName(entity, registryMap));
      const spsVal = formatNum(row.SPS ?? row.sps ?? 0, 1);
      const spsDelta = formatDelta(row.SPS_delta ?? row.sps_delta ?? 0);
      const jtiVal = formatNum(row.JTI ?? row.jti ?? 0, 1);
      const jtiDelta = formatDelta(row.JTI_delta ?? row.jti_delta ?? 0);
      const deltaColor = Number(row.SPS_delta ?? 0) >= 0 ? "#047857" : "#b45309";
      const bg = idx % 2 === 0 ? "#ffffff" : "#f8fafc";

      return `
        <tr style="background: ${bg}; border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 8px 10px; font-size: 12.5px; color: #64748b; font-weight: 700; white-space: nowrap;">#${idx + 1}</td>
          <td style="padding: 8px 10px; font-size: 13px; color: #0f172a; font-weight: 700; white-space: nowrap; position: sticky; left: 0; z-index: 2; background: ${bg}; box-shadow: 2px 0 4px rgba(15,23,42,0.06);">${escapeXml(entity)}</td>
          <td style="padding: 8px 10px; font-size: 12px; color: #0369a1; font-weight: 700; white-space: nowrap;">${zone}</td>
          <td style="padding: 8px 10px; font-size: 12.5px; color: #334155; white-space: nowrap;">CP ${cp}</td>
          <td style="padding: 8px 10px; font-size: 13px; color: #0f172a; font-weight: 700; white-space: nowrap;">${spsVal} <span style="color: ${deltaColor}; font-size: 11.5px;">(${spsDelta})</span></td>
          <td style="padding: 8px 10px; font-size: 13px; color: #334155; white-space: nowrap;">${jtiVal} <span style="color: #64748b; font-size: 11.5px;">(${jtiDelta})</span></td>
        </tr>
      `;
    })
    .join("");

  return `
    <div style="margin: 20px 0 24px; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #ffffff;">
      <div style="background: #091326; color: #ffffff; padding: 11px 14px; font-size: 13px; font-weight: 700; letter-spacing: 0.4px; line-height: 1.35;">
        DIPLOMAN POLICING INTEL: 37-JURISDICTION COMMAND & TELEMETRY LEDGER (${escapeXml(dateStr)} UTC)
      </div>
      <div style="width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch;">
        <table style="width: 100%; border-collapse: collapse; text-align: left; line-height: 1.35; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
          <thead>
            <tr style="background: #f1f5f9; border-bottom: 2px solid #cbd5e1; color: #1e293b; font-size: 11.5px; text-transform: uppercase;">
              <th style="padding: 9px 10px; white-space: nowrap;">Rank</th>
              <th style="padding: 9px 10px; white-space: nowrap; position: sticky; left: 0; z-index: 3; background: #f1f5f9; box-shadow: 2px 0 4px rgba(15,23,42,0.06);">Jurisdiction</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Zone</th>
              <th style="padding: 9px 10px; white-space: nowrap;">Commissioner of Police</th>
              <th style="padding: 9px 10px; white-space: nowrap;">SPS (Delta)</th>
              <th style="padding: 9px 10px; white-space: nowrap;">JTI (Delta)</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
      ${footerHtml}
    </div>
  `.trim();
}

function buildPolicingSubdomainDispatch(selection, metrics, dateStr, registryMap = {}) {
  const angleId = String(selection.selected_angle_id || "01").padStart(2, "0");
  const effectiveDataDate = normalizeUtcDate(
    selection.effective_data_date || metrics.effective_data_date || dateStr,
    dateStr
  );
  const isCarryover = effectiveDataDate !== dateStr;
  const dataRefPhrase = isCarryover
    ? `${dateStr} (Friday data baseline ${effectiveDataDate})`
    : dateStr;

  const rollupCtx = resolveRollupContext(selection, metrics, dateStr);
  const jurisdictions = Array.isArray(metrics.jurisdictions) ? metrics.jurisdictions : [];
  const rankedSps = jurisdictions
    .slice()
    .sort((a, b) => Number(b.SPS ?? b.sps ?? 0) - Number(a.SPS ?? a.sps ?? 0));
  const rankedJti = jurisdictions
    .slice()
    .sort((a, b) => Number(b.JTI ?? b.jti ?? 0) - Number(a.JTI ?? a.jti ?? 0));
  const lowestJti = jurisdictions
    .slice()
    .sort((a, b) => Number(a.JTI ?? a.jti ?? 0) - Number(b.JTI ?? b.jti ?? 0));
  const sortedByPosDelta = jurisdictions
    .slice()
    .sort((a, b) => Number(b.SPS_delta ?? b.sps_delta ?? 0) - Number(a.SPS_delta ?? a.sps_delta ?? 0));
  const sortedByNegDelta = jurisdictions
    .slice()
    .sort((a, b) => Number(a.SPS_delta ?? a.sps_delta ?? 0) - Number(b.SPS_delta ?? b.sps_delta ?? 0));

  const topCmd = rankedSps[0] || {
    entity: metrics.top_primary_entity || "Lagos",
    SPS: metrics.top_primary_score ?? 7.1,
    SPS_delta: 0,
    JTI: 3.5,
    JTI_delta: 0
  };
  const secondCmd = rankedSps[1] || topCmd;
  const topThreatCmd = rankedJti[0] || topCmd;
  const secondThreatCmd = rankedJti[1] || topThreatCmd;
  const lowestThreatCmd = lowestJti[0] || topCmd;
  const leadMover = sortedByPosDelta[0] || topCmd;
  const dropper = sortedByNegDelta[0] || secondCmd;

  const zoneStats = computeZoneStats(jurisdictions, {
    primaryKeys: ["SPS", "sps", "sps_score", "score", "primary_score"],
    secondaryKeys: ["JTI", "jti", "jti_score", "secondary_score"]
  });
  const zonesBySps = [...zoneStats].sort((a, b) => b.pMean - a.pMean);
  const leadZone = zonesBySps[0] || {
    zone: "SW",
    zoneLabel: "South-West",
    pMean: Number(topCmd.SPS ?? 7.0),
    sMean: Number(topCmd.JTI ?? 3.5),
    leader: topCmd,
    leaderScore: Number(topCmd.SPS ?? 7.0)
  };
  const secondZone = zonesBySps[1] || leadZone;

  const daySeed = String(dateStr || "")
    .split("")
    .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, Number(angleId) || 11);

  const modeSelector = (daySeed + Number(angleId || 1)) % 5;
  const topCmdName = topCmd.entity || "Lagos";
  const topCmdCp = resolveCommissionerName(topCmdName, registryMap);
  const topSpsFmt = formatNum(topCmd.SPS ?? topCmd.sps ?? 0, 1);
  const topJtiFmt = formatNum(topCmd.JTI ?? topCmd.jti ?? 0, 1);
  const secondCmdName = secondCmd.entity || topCmdName;
  const secondSpsFmt = formatNum(secondCmd.SPS ?? secondCmd.sps ?? 0, 1);
  const threatCmdName = topThreatCmd.entity || "Borno";
  const threatCmdCp = resolveCommissionerName(threatCmdName, registryMap);
  const threatJtiFmt = formatNum(topThreatCmd.JTI ?? topThreatCmd.jti ?? 0, 1);
  const secondThreatName = secondThreatCmd.entity || "Zamfara";
  const secondThreatJtiFmt = formatNum(secondThreatCmd.JTI ?? secondThreatCmd.jti ?? 0, 1);
  const lowThreatName = lowestThreatCmd.entity || "Osun";
  const lowThreatJtiFmt = formatNum(lowestThreatCmd.JTI ?? lowestThreatCmd.jti ?? 0, 1);
  const moverName = leadMover.entity || topCmdName;
  const moverCp = resolveCommissionerName(moverName, registryMap);
  const moverSpsFmt = formatNum(leadMover.SPS ?? leadMover.sps ?? 0, 1);
  const moverDeltaFmt = formatDelta(leadMover.SPS_delta ?? leadMover.sps_delta ?? 0);
  const dropperName = dropper.entity || secondCmd.entity || topCmdName;
  const dropperCp = resolveCommissionerName(dropperName, registryMap);
  const dropperSpsFmt = formatNum(dropper.SPS ?? dropper.sps ?? 0, 1);
  const dropperDeltaFmt = formatDelta(dropper.SPS_delta ?? dropper.sps_delta ?? 0);

  let title;
  let summary;
  let leadNarrative;
  let featuredCmdName;
  let subP1;
  let subP2;

  if (rollupCtx.isSaturdayWeekly && Array.isArray(rollupCtx.weekly.top3) && rollupCtx.weekly.top3.length > 0) {
    const wTop1 = rollupCtx.weekly.top3[0];
    const wTop2 = rollupCtx.weekly.top3[1] || wTop1;
    const wTop3 = rollupCtx.weekly.top3[2] || wTop2;
    const wMover = rollupCtx.weekly.top_mover || wTop1;
    const wLabel = rollupCtx.isoWeek || `Week ${rollupCtx.weekNumber || ""}`.trim();
    const wDays = rollupCtx.weekly.tracked_days;
    featuredCmdName = wTop1.entity || selection.weekend_rollup_context?.weekly_top_command || topCmdName;
    const wTop1Cp = resolveCommissionerName(featuredCmdName, registryMap);

    title = `Weekly Policing Intel Ledger (${wLabel}, ${rollupCtx.weekStartDate}–${rollupCtx.weekEndDate}): ${featuredCmdName} (${formatNum(wTop1.weekly_mean_primary, 1)} Mean SPS, ${formatDelta(wTop1.weekly_net_delta)} Shift) & Full 37-Command Table`;
    summary = `${wDays}-session weekly average and shift summary for ${wLabel} (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}) ranks ${featuredCmdName} (${formatNum(wTop1.weekly_mean_primary, 1)} mean SPS), ${wTop2.entity} (${formatNum(wTop2.weekly_mean_primary, 1)}), and ${wTop3.entity} (${formatNum(wTop3.weekly_mean_primary, 1)}) across 37 commands.`;
    leadNarrative = `Closing the ${wDays}-session ${wLabel} operational cycle (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}), the <a href="${POLICING_SUBDOMAIN_URL}/">Diploman Policing Intel</a> weekly chart crowns ${featuredCmdName} Command—headed by CP ${wTop1Cp}—first with a ${formatNum(wTop1.weekly_mean_primary, 1)} weekly mean SPS (${formatDelta(wTop1.weekly_net_delta)} weekly net shift), ahead of ${wTop2.entity} (${formatNum(wTop2.weekly_mean_primary, 1)} mean SPS, ${formatDelta(wTop2.weekly_net_delta)} shift) and ${wTop3.entity} (${formatNum(wTop3.weekly_mean_primary, 1)} mean SPS, ${formatDelta(wTop3.weekly_net_delta)} shift).`;

    const regionalWeeklySentence = buildRegionalMeanBullet(rollupCtx.weekly.rankings, {
      primaryKeys: ["weekly_mean_primary"],
      secondaryKeys: ["secondary_mean"],
      primaryUnit: "SPS",
      secondaryUnit: "JTI",
      entityLabel: "state and FCT commands"
    });

    const wMoverSameAsTop = sameEntity(wMover.entity, featuredCmdName);
    subP1 = wMoverSameAsTop
      ? `Across the ${wDays} sessions tracked in <a href="${POLICING_MACRO_URL}">Daily Policing Macro Intelligence</a>, ${featuredCmdName} Command (CP ${wTop1Cp}) paired the highest ${wDays}-day average (${formatNum(wTop1.weekly_mean_primary, 1)} SPS) with the strongest net weekly gain at ${formatDelta(wTop1.weekly_net_delta)} to close Friday at ${formatNum(wTop1.friday_score, 1)} SPS. ${regionalWeeklySentence}`
      : `Across the ${wDays} sessions tracked in <a href="${POLICING_MACRO_URL}">Daily Policing Macro Intelligence</a>, ${wMover.entity} Command (CP ${resolveCommissionerName(wMover.entity, registryMap)}) logged the strongest net weekly SPS shift at ${formatDelta(wMover.weekly_net_delta)} to close Friday at ${formatNum(wMover.friday_score, 1)} SPS (${formatNum(wMover.weekly_mean_primary, 1)} weekly mean), while ${featuredCmdName} sustained the highest ${wDays}-day average (${formatNum(wTop1.weekly_mean_primary, 1)} SPS). ${regionalWeeklySentence}`;
    subP2 =
      `On the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a>, top weekly Jurisdiction Threat Index averages are logged in ${formatList(
        [...rollupCtx.weekly.rankings].sort((a, b) => b.secondary_mean - a.secondary_mean).slice(0, 3),
        (r) => `${r.entity} (CP ${resolveCommissionerName(r.entity, registryMap)}, ${formatNum(r.secondary_mean, 1)} avg JTI)`
      )}. Inspect the complete 37-jurisdiction weekly average and shift ledger below.`;
  } else if (
    rollupCtx.isSundayMonthly &&
    Array.isArray(rollupCtx.monthly.top3) &&
    rollupCtx.monthly.top3.length > 0
  ) {
    const mTop1 = rollupCtx.monthly.top3[0];
    const mTop2 = rollupCtx.monthly.top3[1] || mTop1;
    const mTop3 = rollupCtx.monthly.top3[2] || mTop2;
    const mMover = rollupCtx.monthly.top_mover || mTop1;
    featuredCmdName = mTop1.entity || topCmdName;
    const mTop1Cp = resolveCommissionerName(featuredCmdName, registryMap);

    title = `Monthly Policing Average & Shift Ledger (${rollupCtx.monthKey} | ${rollupCtx.monthly.tracked_days} Sessions): ${featuredCmdName} (${formatNum(mTop1.mtd_mean_primary, 1)} Mean SPS, ${formatDelta(mTop1.mtd_net_delta)} Shift) & Full Table`;
    summary = `Month-to-date average and shift ledger (${rollupCtx.monthKey} through ${rollupCtx.monthly.end_date}) ranks ${featuredCmdName} (${formatNum(mTop1.mtd_mean_primary, 1)} mean SPS, ${formatDelta(mTop1.mtd_net_delta)} delta), ${mTop2.entity} (${formatNum(mTop2.mtd_mean_primary, 1)}), and ${mTop3.entity} (${formatNum(mTop3.mtd_mean_primary, 1)}).`;
    leadNarrative = `Aggregating ${rollupCtx.monthly.tracked_days} active tracking days in ${rollupCtx.monthKey} through Friday ${rollupCtx.monthly.end_date}, the <a href="${POLICING_MACRO_URL}">Daily Policing Macro Intelligence</a> average-and-shift ledger places ${featuredCmdName} Command (CP ${mTop1Cp}) atop the 37-jurisdiction table with a ${formatNum(mTop1.mtd_mean_primary, 1)} mean SPS (${formatDelta(mTop1.mtd_net_delta)} MTD net shift, ${formatNum(mTop1.friday_score, 1)} Friday close), ahead of ${mTop2.entity} (${formatNum(mTop2.mtd_mean_primary, 1)} mean SPS, ${formatDelta(mTop2.mtd_net_delta)} shift) and ${mTop3.entity} (${formatNum(mTop3.mtd_mean_primary, 1)} mean SPS, ${formatDelta(mTop3.mtd_net_delta)} shift).`;

    const regionalMonthlySentence = buildRegionalMeanBullet(rollupCtx.monthly.rankings, {
      primaryKeys: ["mtd_mean_primary"],
      secondaryKeys: ["mtd_secondary_mean"],
      primaryUnit: "SPS",
      secondaryUnit: "JTI",
      entityLabel: "state and FCT commands"
    });

    const mMoverSameAsTop = sameEntity(mMover.entity, featuredCmdName);
    subP1 = mMoverSameAsTop
      ? `Across all ${rollupCtx.monthly.tracked_days} active ${rollupCtx.monthKey} sessions in <a href="${POLICING_MACRO_URL}">Daily Policing Macro Intelligence</a>, ${featuredCmdName} Command (CP ${mTop1Cp}) combined the top month-to-date net shift (${formatDelta(mTop1.mtd_net_delta)} SPS) with the highest period mean (${formatNum(mTop1.mtd_mean_primary, 1)} SPS). ${regionalMonthlySentence}`
      : `Across all ${rollupCtx.monthly.tracked_days} active ${rollupCtx.monthKey} sessions in <a href="${POLICING_MACRO_URL}">Daily Policing Macro Intelligence</a>, ${mMover.entity} Command (CP ${resolveCommissionerName(mMover.entity, registryMap)}) posted the top month-to-date net shift at ${formatDelta(mMover.mtd_net_delta)} SPS (${formatNum(mMover.mtd_mean_primary, 1)} mean SPS), while ${featuredCmdName} maintained the highest period mean (${formatNum(mTop1.mtd_mean_primary, 1)} SPS). ${regionalMonthlySentence}`;
    subP2 =
      `On the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a>, top month-to-date average Jurisdiction Threat Index readings are recorded in ${formatList(
        [...rollupCtx.monthly.rankings].sort((a, b) => b.mtd_secondary_mean - a.mtd_secondary_mean).slice(0, 3),
        (r) => `${r.entity} (CP ${resolveCommissionerName(r.entity, registryMap)}, ${formatNum(r.mtd_secondary_mean, 1)} avg JTI)`
      )}. Inspect the complete 37-jurisdiction average and shift ledger below.`;
  } else {
    // SPS ALWAYS LEADS FIRST IN SUBDOMAIN DISPATCHES WITH SELF-REFERENCE GUARDS
    if (angleId === "03" || modeSelector === 4) {
      featuredCmdName = topCmdName;
      title = `Policing Enforcement & Threat Ledger (${dataRefPhrase}): ${topCmdName} (${topSpsFmt} SPS) Leads as ${threatCmdName} (${threatJtiFmt} JTI) Holds Steady`;
      summary = `Enforcement leader ${topCmdName} (${topSpsFmt} SPS) and runner-up ${secondCmdName} (${secondSpsFmt} SPS) pace the 37-command ledger alongside steady threat watch readings in ${threatCmdName} (${threatJtiFmt} JTI) on ${dataRefPhrase}.`;
      leadNarrative = `Tracking primary enforcement alongside persistent secondary threat baselines on ${dataRefPhrase}, the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a> places ${topCmdName} Command (CP ${topCmdCp}) first on ${topSpsFmt} SPS ahead of ${secondCmdName} (${secondSpsFmt} SPS), while ${threatCmdName} Command (CP ${threatCmdCp}) holds unchanged at ${threatJtiFmt} JTI alongside ${secondThreatName} (${secondThreatJtiFmt} JTI).`;
    } else if (modeSelector === 0) {
      featuredCmdName = topCmdName;
      title = `Policing Intel Ledger (${dataRefPhrase}): ${topCmdName} (${topSpsFmt} SPS) Leads 37-Command Telemetry`;
      summary = `Full 37-jurisdiction Policing Intel ledger led by ${topCmdName} Command under CP ${topCmdCp} (${topSpsFmt} SPS) on ${dataRefPhrase}.`;
      leadNarrative = `Updated on ${dataRefPhrase}, the <a href="${POLICING_SUBDOMAIN_URL}/">Diploman Policing Intel</a> 37-jurisdiction ledger places ${topCmdName} Command—headed by Commissioner of Police ${topCmdCp}—at the top of the Security Performance Score table with ${topSpsFmt} SPS (${formatDelta(topCmd.SPS_delta ?? 0)}) and ${topJtiFmt} JTI, tracked live on the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a>.`;
    } else if (modeSelector === 1) {
      featuredCmdName = (leadZone.leader && leadZone.leader.entity) || topCmdName;
      title = `Policing Macro Intel (${dataRefPhrase}): ${leadZone.zoneLabel} (${leadZone.pMean.toFixed(1)} SPS) Leads 6-Zone Matrix`;
      summary = `Six-zone Policing Macro Intel matrix ranks ${leadZone.zoneLabel} (${leadZone.pMean.toFixed(1)} SPS) ahead of ${secondZone.zoneLabel} (${secondZone.pMean.toFixed(1)} SPS) on ${dataRefPhrase}.`;
      leadNarrative = `Aggregating command-level Security Performance and threat exposure across all six geopolitical zones on ${dataRefPhrase}, <a href="${POLICING_MACRO_URL}">Daily Policing Macro Intelligence</a> ranks ${leadZone.zoneLabel} (${leadZone.zone}) first at a ${leadZone.pMean.toFixed(1)} SPS mean (anchored by ${featuredCmdName} Command under CP ${resolveCommissionerName(featuredCmdName, registryMap)} at ${formatNum(leadZone.leaderScore, 1)} SPS), ahead of ${secondZone.zoneLabel} (${secondZone.zone}) on ${secondZone.pMean.toFixed(1)} SPS.`;
    } else if (modeSelector === 2) {
      if (sameEntity(moverName, topCmdName)) {
        featuredCmdName = topCmdName;
        title = `Policing Shift Ledger (${dataRefPhrase}): ${topCmdName} Surges ${moverDeltaFmt} to Seize 37-Command Lead at ${topSpsFmt} SPS`;
        summary = `Command momentum ledger highlights ${topCmdName} (${moverDeltaFmt} to ${topSpsFmt} SPS) holding first place ahead of ${secondCmdName} (${secondSpsFmt} SPS) on ${dataRefPhrase}.`;
        leadNarrative = `Tracking single-session operational momentum on ${dataRefPhrase}, the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a> shows ${topCmdName} Command (CP ${topCmdCp}) posting the federation's sharpest upward SPS shift at ${moverDeltaFmt} to claim first place outright at ${topSpsFmt} SPS ahead of ${secondCmdName} (${secondSpsFmt} SPS), while contractions hit ${dropperName} (${dropperDeltaFmt} to ${dropperSpsFmt} SPS).`;
      } else {
        featuredCmdName = moverName;
        title = `Policing Shift Ledger (${dataRefPhrase}): ${moverName} Climbs ${moverDeltaFmt} to ${moverSpsFmt} SPS Behind ${topCmdName}`;
        summary = `Command momentum ledger highlights ${moverName} (${moverDeltaFmt} to ${moverSpsFmt} SPS) alongside frontrunner ${topCmdName} (${topSpsFmt} SPS) on ${dataRefPhrase}.`;
        leadNarrative = `Tracking single-session operational momentum on ${dataRefPhrase}, the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a> highlights ${moverName} Command (CP ${moverCp}) for the sharpest upward SPS shift at ${moverDeltaFmt} (reaching ${moverSpsFmt} SPS), closing ground behind national leader ${topCmdName} (${topSpsFmt} SPS) as contractions hit ${dropperName} (${dropperDeltaFmt} to ${dropperSpsFmt} SPS).`;
      }
    } else {
      if (sameEntity(dropperName, topCmdName)) {
        featuredCmdName = topCmdName;
        title = `Policing Activities Tracker (${dataRefPhrase}): ${topCmdName} (${topSpsFmt} SPS, ${dropperDeltaFmt}) Retains Lead Ahead of ${secondCmdName}`;
        summary = `Command telemetry tracks frontrunner ${topCmdName} (${topSpsFmt} SPS, ${dropperDeltaFmt}) and ${secondCmdName} (${secondSpsFmt} SPS) against low-threat benchmark ${lowThreatName} (${lowThreatJtiFmt} JTI) on ${dataRefPhrase}.`;
        leadNarrative = `Auditing operational shifts alongside threat containment on ${dataRefPhrase}, the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a> shows ${topCmdName} Command (CP ${topCmdCp}) retaining first place at ${topSpsFmt} SPS despite a ${dropperDeltaFmt} adjustment ahead of ${secondCmdName} (${secondSpsFmt} SPS), while ${lowThreatName} maintains a federation-low ${lowThreatJtiFmt} JTI.`;
      } else {
        featuredCmdName = dropperName;
        title = `Policing Activities Tracker (${dataRefPhrase}): ${topCmdName} (${topSpsFmt} SPS) Holds Lead as ${dropperName} Shifts ${dropperDeltaFmt}`;
        summary = `Command telemetry contrasts frontrunner ${topCmdName} (${topSpsFmt} SPS) and ${dropperName} (${dropperDeltaFmt} SPS) against low-threat benchmark ${lowThreatName} (${lowThreatJtiFmt} JTI) on ${dataRefPhrase}.`;
        leadNarrative = `Auditing operational shifts alongside threat containment on ${dataRefPhrase}, the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a> shows ${topCmdName} Command (CP ${topCmdCp}) holding first place at ${topSpsFmt} SPS while ${dropperName} Command (CP ${dropperCp}) adjusts ${dropperDeltaFmt} to ${dropperSpsFmt} SPS and ${lowThreatName} maintains a federation-low ${lowThreatJtiFmt} JTI.`;
      }
    }

    const regionalSentence = buildRegionalMeanBullet(jurisdictions, {
      primaryKeys: ["SPS", "sps", "sps_score", "score", "primary_score"],
      secondaryKeys: ["JTI", "jti", "jti_score", "secondary_score"],
      primaryUnit: "SPS",
      secondaryUnit: "JTI",
      entityLabel: "state and FCT commands"
    });

    subP1 =
      `Across the <a href="${POLICING_MACRO_URL}">Daily Policing Macro Intelligence</a> grid on ${dataRefPhrase}, ` +
      `${regionalSentence} Second-placed ${secondCmd.entity} Command (CP ${resolveCommissionerName(secondCmd.entity, registryMap)}) holds ${formatNum(secondCmd.SPS ?? secondCmd.sps ?? 0, 1)} SPS, keeping pressure on national pace-setter ${topCmdName} (${topSpsFmt} SPS).`;

    const top3WatchText = rankedJti.slice(0, 3).length
      ? formatList(
          rankedJti.slice(0, 3),
          (r) => `${r.entity} (CP ${resolveCommissionerName(r.entity, registryMap)}, ${formatNum(r.JTI ?? r.jti ?? 0, 1)} JTI)`
        )
      : `${threatCmdName} (${threatJtiFmt} JTI)`;

    subP2 =
      `On the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a>, top Jurisdiction Threat Index readings are logged in ${top3WatchText}. ` +
      `Every state and FCT command is recalibrated daily against operational incident logs and deployment telemetry before updating the 37-jurisdiction sheet below.`;
  }

  const featuredCpProfile = resolveCommissionerProfile(featuredCmdName, registryMap);
  const featuredZoneCode = resolveZone({ entity: featuredCmdName });
  const featuredZoneLabel = ZONE_LABELS[featuredZoneCode] || leadZone.zoneLabel;
  const tableHtml = buildPolicingSubdomainTableHtml(
    jurisdictions,
    effectiveDataDate,
    registryMap,
    rollupCtx
  );

  return {
    state: featuredCmdName,
    commissioner: featuredCpProfile.executive,
    effectiveDataDate,
    title,
    summary,
    leadNarrative,
    storyBody: [subP1, subP2],
    tableHtml,
    labels: [
      "Policing Intel",
      "Diploman Policing Intel",
      rollupCtx.isSaturdayWeekly
        ? "Weekly Chart Toppers"
        : rollupCtx.isSundayMonthly
        ? "Monthly Chart Toppers"
        : featuredZoneLabel,
      featuredCmdName,
      "37-Jurisdiction Telemetry"
    ],
    featuredImage: {
      src: featuredCpProfile.src,
      alt: featuredCpProfile.alt,
      aria_label: featuredCpProfile.aria_label,
      target_url: POLICING_SUBDOMAIN_URL
    }
  };
}

function buildPolicingDraft(selection, metrics, dateStr, registryMap = {}) {
  const primaryKey = "SPS";
  const secondaryKey = "JTI";
  const metricLabel = "Security Performance Score";
  const secLabel = "Jurisdiction Threat Index";
  const verticalTag = "Policing Intel";

  const effectiveDataDate = normalizeUtcDate(
    selection.effective_data_date || metrics.effective_data_date || dateStr,
    dateStr
  );
  const isCarryover = effectiveDataDate !== dateStr;
  const dataRefPhrase = isCarryover
    ? `${dateStr} (Friday data baseline ${effectiveDataDate})`
    : dateStr;

  const rollupCtx = resolveRollupContext(selection, metrics, dateStr);
  const angleId = String(selection.selected_angle_id || "01").padStart(2, "0");
  const isWeeklyAngle23 = angleId === "23";
  const topEntity = metrics.top_primary_entity || "Lagos";
  const topScore = metrics.top_primary_score ?? 0;
  const maxPos = formatDelta(metrics.maxPositiveDelta);
  const maxNeg = formatDelta(metrics.maxNegativeDelta);

  const leaders = metrics.leaders || {};
  const primaryTop3 = Array.isArray(leaders.primary_top3) ? leaders.primary_top3 : [];
  const secondaryTop = Array.isArray(leaders.secondary_top_watch) ? leaders.secondary_top_watch : [];

  const jurisdictions = Array.isArray(metrics.jurisdictions) ? metrics.jurisdictions : [];
  const trailing = jurisdictions.slice(-3).reverse();

  const sortedByPosDelta = jurisdictions
    .slice()
    .sort((a, b) => Number(b[`${primaryKey}_delta`] ?? 0) - Number(a[`${primaryKey}_delta`] ?? 0));
  const sortedByNegDelta = jurisdictions
    .slice()
    .sort((a, b) => Number(a[`${primaryKey}_delta`] ?? 0) - Number(b[`${primaryKey}_delta`] ?? 0));
  const sortedBySecondary = jurisdictions
    .slice()
    .sort((a, b) => Number(b[secondaryKey] ?? 0) - Number(a[secondaryKey] ?? 0));
  const sortedByLowestSecondary = jurisdictions
    .slice()
    .sort((a, b) => Number(a[secondaryKey] ?? 0) - Number(b[secondaryKey] ?? 0));

  const runnerUp = primaryTop3[1] || sortedByPosDelta[1] || { entity: "FCT", score: topScore, delta: 0 };
  const thirdPlace = primaryTop3[2] || sortedByPosDelta[2] || runnerUp;
  const leadMover = sortedByPosDelta[0] || {
    entity: topEntity,
    [primaryKey]: topScore,
    [`${primaryKey}_delta`]: maxPos
  };
  const secondMover = sortedByPosDelta[1] || runnerUp;
  const dropper = sortedByNegDelta[0] || {
    entity: trailing[0] ? trailing[0].entity : topEntity,
    [primaryKey]: topScore,
    [`${primaryKey}_delta`]: maxNeg
  };
  const secWatchLeader = secondaryTop[0] || sortedBySecondary[0] || {
    entity: topEntity,
    score: 0,
    [secondaryKey]: 0,
    delta: 0
  };
  const secWatchSecond = secondaryTop[1] || sortedBySecondary[1] || secWatchLeader;
  const lowSecEntity = sortedByLowestSecondary[0] || {
    entity: topEntity,
    [secondaryKey]: 0,
    [primaryKey]: topScore
  };
  const tailOne = trailing[0] || { entity: "Yobe", [primaryKey]: 0, [`${primaryKey}_delta`]: 0 };
  const tailTwo = trailing[1] || tailOne;
  const tailThree = trailing[2] || tailTwo;

  const zoneStats = {};
  for (const r of jurisdictions) {
    const z = resolveZone(r);
    if (!zoneStats[z]) zoneStats[z] = { zone: z, sum: 0, count: 0, leader: r };
    zoneStats[z].sum += Number(r[primaryKey] ?? 0);
    zoneStats[z].count += 1;
    if (Number(r[primaryKey] ?? 0) > Number(zoneStats[z].leader[primaryKey] ?? -999)) {
      zoneStats[z].leader = r;
    }
  }
  const topZoneObj = Object.values(zoneStats).sort(
    (a, b) => b.sum / Math.max(1, b.count) - a.sum / Math.max(1, a.count)
  )[0] || { zone: "SW", sum: topScore, count: 1, leader: { entity: topEntity } };

  const moverDelta = formatDelta(leadMover[`${primaryKey}_delta`]);
  const moverScore = leadMover[primaryKey] ?? topScore;
  const dropDelta = formatDelta(dropper[`${primaryKey}_delta`]);
  const dropScore = dropper[primaryKey] ?? topScore;
  const secScore = secWatchLeader.score ?? secWatchLeader[secondaryKey] ?? 0;
  const lowSecScore = lowSecEntity[secondaryKey] ?? 0;
  const lowSecSpsFmt = formatNum(lowSecEntity[primaryKey] ?? topScore, 1);

  const topScoreFmt = formatNum(topScore, 1);
  const runnerUpScoreFmt = formatNum(runnerUp.score ?? topScore, 1);
  const thirdPlaceScoreFmt = formatNum(thirdPlace.score ?? topScore, 1);
  const moverScoreFmt = formatNum(moverScore, 1);
  const dropScoreFmt = formatNum(dropScore, 1);
  const secScoreFmt = formatNum(secScore, 1);
  const lowSecScoreFmt = formatNum(lowSecScore, 1);
  const tailOneScoreFmt = formatNum(tailOne[primaryKey] ?? 0, 1);
  const tailTwoScoreFmt = formatNum(tailTwo[primaryKey] ?? 0, 1);
  const tailThreeScoreFmt = formatNum(tailThree[primaryKey] ?? 0, 1);
  const topZoneLeaderScoreFmt = formatNum(
    topZoneObj.leader && topZoneObj.leader[primaryKey] != null ? topZoneObj.leader[primaryKey] : topScore,
    1
  );

  const top3Margin = formatNum(Math.max(0, Number(topScore) - Number(thirdPlace.score ?? topScore)), 1);
  const runnerUpMargin = formatNum(Math.max(0, Number(topScore) - Number(runnerUp.score ?? topScore)), 1);

  const wTop1 = (rollupCtx.weekly.top3 && rollupCtx.weekly.top3[0]) || null;
  const wTop2 = (rollupCtx.weekly.top3 && rollupCtx.weekly.top3[1]) || wTop1;
  const wTop3 = (rollupCtx.weekly.top3 && rollupCtx.weekly.top3[2]) || wTop2;
  const wMover = rollupCtx.weekly.top_mover || wTop1;
  const wLow1 = (rollupCtx.weekly.bottom3 && rollupCtx.weekly.bottom3[0]) || tailOne;
  const wLow2 = (rollupCtx.weekly.bottom3 && rollupCtx.weekly.bottom3[1]) || tailTwo;
  const wLow3 = (rollupCtx.weekly.bottom3 && rollupCtx.weekly.bottom3[2]) || tailThree;

  const mTop1 = (rollupCtx.monthly.top3 && rollupCtx.monthly.top3[0]) || null;
  const mTop2 = (rollupCtx.monthly.top3 && rollupCtx.monthly.top3[1]) || mTop1;
  const mTop3 = (rollupCtx.monthly.top3 && rollupCtx.monthly.top3[2]) || mTop2;
  const mMover = rollupCtx.monthly.top_mover || mTop1;
  const mLow1 = (rollupCtx.monthly.bottom3 && rollupCtx.monthly.bottom3[0]) || tailOne;
  const mLow2 = (rollupCtx.monthly.bottom3 && rollupCtx.monthly.bottom3[1]) || tailTwo;
  const mLow3 = (rollupCtx.monthly.bottom3 && rollupCtx.monthly.bottom3[2]) || tailThree;

  const moverIsLeader = sameEntity(leadMover.entity, topEntity);
  const dropperIsLeader = sameEntity(dropper.entity, topEntity);

  // Featured entity & portrait always follow the SPS leader/mover/tier rather than static JTI leader
  const featuredState =
    (rollupCtx.isSaturdayWeekly || isWeeklyAngle23) && wTop1
      ? wTop1.entity
      : isWeeklyAngle23 && selection.weekend_rollup_context?.weekly_top_command
      ? selection.weekend_rollup_context.weekly_top_command
      : rollupCtx.isSundayMonthly && mTop1
      ? mTop1.entity
      : ["01", "08", "12", "17", "19", "25"].includes(angleId)
      ? leadMover.entity
      : ["02"].includes(angleId)
      ? dropper.entity
      : ["07", "09"].includes(angleId)
      ? lowSecEntity.entity
      : ["04", "15"].includes(angleId)
      ? runnerUp.entity
      : ["05"].includes(angleId)
      ? thirdPlace.entity
      : ["14", "27"].includes(angleId)
      ? tailOne.entity
      : ["28"].includes(angleId)
      ? topZoneObj.leader && topZoneObj.leader.entity ? topZoneObj.leader.entity : topEntity
      : topEntity;

  let title;
  let summary;
  let leadNarrative;

  switch (angleId) {
    case "01": {
      if (moverIsLeader) {
        title = `${topEntity} Command Surges ${moverDelta} to Lead Federation at ${topScoreFmt} SPS`;
        summary = `${topEntity} posted the sharpest SPS gain (${moverDelta}) to hold first place at ${topScoreFmt} SPS ahead of ${runnerUp.entity} (${runnerUpScoreFmt}).`;
        leadNarrative = `${topEntity} logged the sharpest single-day SPS surge at ${moverDelta} to command the overall ${metricLabel} lead at ${topScoreFmt} SPS on ${dataRefPhrase}, ahead of ${runnerUp.entity} (${runnerUpScoreFmt} SPS). Movements across the 37 jurisdictions spanned ${maxNeg} to ${maxPos}.`;
      } else {
        title = `${leadMover.entity} Command Climbs ${moverDelta} to ${moverScoreFmt} SPS as ${topEntity} Leads Federation`;
        summary = `${leadMover.entity} posted the sharpest SPS gain (${moverDelta}) while ${topEntity} held first place at ${topScoreFmt} SPS.`;
        leadNarrative = `${leadMover.entity} logged the sharpest single-day SPS surge at ${moverDelta} to reach ${moverScoreFmt} SPS on ${dataRefPhrase}, while ${topEntity} maintained the overall ${metricLabel} lead at ${topScoreFmt} SPS. Movements across the 37 jurisdictions spanned ${maxNeg} to ${maxPos}.`;
      }
      break;
    }
    case "02": {
      if (dropperIsLeader) {
        title = `${topEntity} Retains Lead at ${topScoreFmt} SPS Despite ${dropDelta} Pullback`;
        summary = `${topEntity} absorbed a ${dropDelta} SPS pullback while staying ahead of ${runnerUp.entity} (${runnerUpScoreFmt} SPS).`;
        leadNarrative = `${topEntity} absorbed a ${dropDelta} SPS pullback to sit at ${topScoreFmt} SPS on ${dataRefPhrase}, staying ahead of runner-up ${runnerUp.entity} (${runnerUpScoreFmt} SPS) as command-wide shifts ranged between ${maxNeg} and ${maxPos}.`;
      } else {
        title = `${dropper.entity} Drops ${dropDelta} to ${dropScoreFmt} SPS as Operational Tempo Tests Baseline`;
        summary = `${dropper.entity} recorded a ${dropDelta} SPS pullback while ${topEntity} retained first place on ${topScoreFmt} SPS.`;
        leadNarrative = `${dropper.entity} recorded the steepest SPS contraction at ${dropDelta} to sit at ${dropScoreFmt} SPS on ${dataRefPhrase}, contrasting with frontrunner ${topEntity} at ${topScoreFmt} SPS. Command-wide shifts ranged between ${maxNeg} and ${maxPos}.`;
      }
      break;
    }
    case "03": {
      title = `Top Enforcement Baselines Hold Steady Behind ${topEntity} (${topScoreFmt} SPS) as ${secWatchLeader.entity} (${secScoreFmt} JTI) Persists`;
      summary = `${topEntity} (${topScoreFmt} SPS) and ${runnerUp.entity} (${runnerUpScoreFmt} SPS) anchor the primary table while threat baselines hold at ${secScoreFmt} JTI in ${secWatchLeader.entity} on ${dataRefPhrase}.`;
      leadNarrative = `Primary ${metricLabel} standings remain anchored by ${topEntity} (${topScoreFmt} SPS) and ${runnerUp.entity} (${runnerUpScoreFmt} SPS) on ${dataRefPhrase}, while secondary threat baselines hold steady at ${secScoreFmt} ${secondaryKey} in ${secWatchLeader.entity} alongside ${secWatchSecond.entity}.`;
      break;
    }
    case "04": {
      title = `${runnerUp.entity} Normalizes at ${runnerUpScoreFmt} SPS Behind Frontrunner ${topEntity} (${topScoreFmt} SPS)`;
      summary = `${runnerUp.entity} holds second place at ${runnerUpScoreFmt} SPS behind ${topEntity} (${topScoreFmt} SPS).`;
      leadNarrative = `${runnerUp.entity} settled at ${runnerUpScoreFmt} SPS in second place across the 37 jurisdictions on ${dataRefPhrase}, trailing leader ${topEntity} (${topScoreFmt} SPS) as shifts ranged from ${maxNeg} to ${maxPos}.`;
      break;
    }
    case "05": {
      title = `Steady Tactical Output Pushes ${thirdPlace.entity} to ${thirdPlaceScoreFmt} SPS in Top-Three Tier`;
      summary = `${thirdPlace.entity} anchors the SPS podium at ${thirdPlaceScoreFmt} alongside ${topEntity} and ${runnerUp.entity}.`;
      leadNarrative = `Sustained cycle-over-cycle consistency keeps ${thirdPlace.entity} inside the national ${metricLabel} top three at ${thirdPlaceScoreFmt} SPS on ${dataRefPhrase}, behind ${topEntity} (${topScoreFmt} SPS) and ${runnerUp.entity} (${runnerUpScoreFmt} SPS).`;
      break;
    }
    case "06": {
      title = `${topEntity} Leads Enforcement at ${topScoreFmt} SPS Even as ${secWatchLeader.entity} (${secScoreFmt} JTI) Tops Threat Watch`;
      summary = `${topEntity} leads SPS (${topScoreFmt}) while ${secWatchLeader.entity} tops JTI watch readings (${secScoreFmt}).`;
      leadNarrative = `Divergence between primary enforcement output and secondary threat pressure defines the 37-jurisdiction board on ${dataRefPhrase}: ${topEntity} leads ${metricLabel} at ${topScoreFmt} SPS, while ${secWatchLeader.entity} registers the highest ${secLabel} reading at ${secScoreFmt} JTI.`;
      break;
    }
    case "07": {
      title = `${lowSecEntity.entity} Trails at ${lowSecSpsFmt} SPS Despite Quiet ${lowSecScoreFmt} JTI Threat Reading`;
      summary = `${lowSecEntity.entity} sits at ${lowSecSpsFmt} SPS behind ${topEntity} (${topScoreFmt} SPS) despite a low JTI reading (${lowSecScoreFmt}).`;
      leadNarrative = `${lowSecEntity.entity} registers ${lowSecSpsFmt} SPS behind frontrunner ${topEntity} (${topScoreFmt} SPS) on ${dataRefPhrase}, contrasting with its low ${secLabel} reading of ${lowSecScoreFmt} JTI and illustrating how low surface threat scores can coexist with moderate ${metricLabel} output.`;
      break;
    }
    case "08": {
      title = `Enforcement Tempo Lifts ${leadMover.entity} (${moverDelta} SPS) While ${secWatchLeader.entity} Leads JTI Watch`;
      summary = `${leadMover.entity} gained ${moverDelta} SPS while ${secWatchLeader.entity} led JTI watch readings (${secScoreFmt}).`;
      leadNarrative = `Primary ${metricLabel} gains in ${leadMover.entity} (${moverDelta} to ${moverScoreFmt} SPS) run alongside elevated ${secLabel} readings in ${secWatchLeader.entity} (${secScoreFmt} JTI) on ${dataRefPhrase}, highlighting uneven conversion between immediate tactical output and threat containment.`;
      break;
    }
    case "09": {
      title = `${lowSecEntity.entity} Holds ${lowSecSpsFmt} SPS Enforcement Pace Alongside ${lowSecScoreFmt} JTI Containment`;
      summary = `${lowSecEntity.entity} pairs ${lowSecSpsFmt} SPS with a federation-low JTI reading (${lowSecScoreFmt}) behind SPS leader ${topEntity} (${topScoreFmt}).`;
      leadNarrative = `Tight containment discipline pairs ${lowSecEntity.entity}'s ${lowSecSpsFmt} SPS standing with a federation-low ${lowSecScoreFmt} JTI on ${dataRefPhrase}, anchoring operational stability while ${topEntity} paces the primary ${metricLabel} table at ${topScoreFmt} SPS.`;
      break;
    }
    case "10": {
      title = `${topEntity} Commands Top Tier on Both Enforcement (${topScoreFmt} SPS) and Containment`;
      summary = `${topEntity} holds the federation-wide SPS lead at ${topScoreFmt} ahead of ${runnerUp.entity} (${runnerUpScoreFmt}).`;
      leadNarrative = `${topEntity} commands the top tier across the 37 jurisdictions at ${topScoreFmt} SPS on ${dataRefPhrase}, outpacing runner-up ${runnerUp.entity} (${runnerUpScoreFmt} SPS) and third-placed ${thirdPlace.entity} (${thirdPlaceScoreFmt} SPS).`;
      break;
    }
    case "11": {
      title = `${topZoneObj.zone} Commands Lead Regional Telemetry Behind ${topZoneObj.leader.entity} (${topZoneLeaderScoreFmt} SPS Top)`;
      summary = `${topZoneObj.zone} leads geopolitical zone averages while ${topEntity} holds first place at ${topScoreFmt} SPS.`;
      leadNarrative = `Geopolitical zone aggregation on ${dataRefPhrase} puts ${topZoneObj.zone} at the forefront of command ${metricLabel} telemetry, anchored by ${topZoneObj.leader.entity} alongside national frontrunner ${topEntity} (${topScoreFmt} SPS).`;
      break;
    }
    case "12": {
      const pairSecond = sameEntity(leadMover.entity, secondMover.entity) ? runnerUp : secondMover;
      title = `Joint Regional Gains Lift ${leadMover.entity} (${moverDelta}) and ${pairSecond.entity} SPS Baselines`;
      summary = `${leadMover.entity} (${moverDelta}) and ${pairSecond.entity} led upward SPS movement on ${dataRefPhrase}.`;
      leadNarrative = `Coordinated upward movement across tracked jurisdictions lifted ${leadMover.entity} (${moverDelta} to ${moverScoreFmt} SPS) and ${pairSecond.entity} on ${dataRefPhrase}, reinforcing the upper tier anchored by ${topEntity} (${topScoreFmt} SPS).`;
      break;
    }
    case "13": {
      title = `Three Commands Cluster Within ${top3Margin} SPS Points Behind ${topEntity} (${topScoreFmt} SPS)`;
      summary = `Only ${top3Margin} SPS points separate ${topEntity}, ${runnerUp.entity}, and ${thirdPlace.entity} at the summit.`;
      leadNarrative = `A ${top3Margin}-point spread separates the top three jurisdictions on the ${metricLabel} board as of ${dataRefPhrase}, with ${topEntity} (${topScoreFmt} SPS) narrowly ahead of ${runnerUp.entity} (${runnerUpScoreFmt} SPS) and ${thirdPlace.entity} (${thirdPlaceScoreFmt} SPS).`;
      break;
    }
    case "14": {
      title = `${tailOne.entity} (${tailOneScoreFmt} SPS) and ${tailTwo.entity} (${tailTwoScoreFmt} SPS) Trail Enforcement Median Amid ${secWatchLeader.entity} JTI Watch`;
      summary = `${tailOne.entity} (${tailOneScoreFmt} SPS) and ${tailTwo.entity} (${tailTwoScoreFmt} SPS) trail frontrunner ${topEntity} (${topScoreFmt} SPS) while ${secWatchLeader.entity} posts ${secScoreFmt} JTI.`;
      leadNarrative = `Lower-tier commands ${tailOne.entity} (${tailOneScoreFmt} SPS) and ${tailTwo.entity} (${tailTwoScoreFmt} SPS) trail enforcement frontrunner ${topEntity} (${topScoreFmt} SPS) on ${dataRefPhrase}, while elevated ${secLabel} pressure persists in ${secWatchLeader.entity} (${secScoreFmt} JTI).`;
      break;
    }
    case "15": {
      title = `${runnerUp.entity} (${runnerUpScoreFmt} SPS) Consolidates Top-Three Enforcement Tier Behind ${topEntity}`;
      summary = `${runnerUp.entity} holds second place at ${runnerUpScoreFmt} SPS behind ${topEntity} (${topScoreFmt} SPS).`;
      leadNarrative = `Sustained performance keeps ${runnerUp.entity} firmly inside the top three at ${runnerUpScoreFmt} SPS on ${dataRefPhrase}, trailing frontrunner ${topEntity} (${topScoreFmt} SPS) by ${runnerUpMargin} points.`;
      break;
    }
    case "16": {
      title = moverIsLeader
        ? `Operational Readiness Reinforces ${topEntity} Lead at ${topScoreFmt} SPS (${moverDelta}) Across 37 Jurisdictions`
        : `Operational Readiness Reinforces ${topEntity} Lead at ${topScoreFmt} SPS Across 37 Jurisdictions`;
      summary = moverIsLeader
        ? `${topEntity} maintains its SPS lead at ${topScoreFmt} with a ${moverDelta} gain.`
        : `${topEntity} maintains its SPS lead at ${topScoreFmt} while ${leadMover.entity} gains ${moverDelta}.`;
      leadNarrative = moverIsLeader
        ? `Operational readiness keeps ${topEntity} at the summit of the ${metricLabel} standings on ${dataRefPhrase}, posting the sharpest upward shift at ${moverDelta} SPS.`
        : `Operational readiness keeps ${topEntity} at the summit of the ${metricLabel} standings on ${dataRefPhrase}, while ${leadMover.entity} posts the sharpest upward shift at ${moverDelta} SPS.`;
      break;
    }
    case "17": {
      title = `Command Tempo Coincides With ${moverDelta} SPS Shift in ${leadMover.entity} Division`;
      summary = moverIsLeader
        ? `${topEntity} shifted ${moverDelta} SPS to lead the board at ${topScoreFmt} SPS.`
        : `${leadMover.entity} shifted ${moverDelta} SPS to ${moverScoreFmt} as ${topEntity} held ${topScoreFmt} SPS.`;
      leadNarrative = moverIsLeader
        ? `Tactical and command adjustments coincided with a ${moverDelta} SPS shift in ${topEntity} (now ${topScoreFmt} SPS) on ${dataRefPhrase}, keeping the command in first place nationwide ahead of ${runnerUp.entity} (${runnerUpScoreFmt} SPS).`
        : `Tactical and command adjustments coincided with a ${moverDelta} SPS shift in ${leadMover.entity} (now ${moverScoreFmt} SPS) on ${dataRefPhrase}, while ${topEntity} retained first place nationwide at ${topScoreFmt} SPS.`;
      break;
    }
    case "18": {
      title = `${topEntity} (${topScoreFmt} SPS) Anchors Enforcement Telemetry as ${secWatchLeader.entity} (${secScoreFmt} JTI) Tracks Accountability`;
      summary = `${topEntity} (${topScoreFmt} SPS) leads primary enforcement while ${secWatchLeader.entity} (${secScoreFmt} JTI) anchors secondary accountability metrics on ${dataRefPhrase}.`;
      leadNarrative = `Accountability and throughput benchmarks across the 37 jurisdictions on ${dataRefPhrase} place ${topEntity} first on ${topScoreFmt} SPS, while ${secWatchLeader.entity} registers ${secScoreFmt} JTI on the threat watch index.`;
      break;
    }
    case "19": {
      title = moverIsLeader
        ? `Tactical Highs Lift ${topEntity} (${moverDelta}) to ${topScoreFmt} SPS Federation Lead`
        : `Tactical Highs Lift ${leadMover.entity} (${moverDelta}) as ${topEntity} Holds ${topScoreFmt} SPS`;
      summary = moverIsLeader
        ? `${topEntity} gained ${moverDelta} SPS on tactical execution to hold first place at ${topScoreFmt}.`
        : `${leadMover.entity} gained ${moverDelta} SPS on tactical execution behind leader ${topEntity} (${topScoreFmt}).`;
      leadNarrative = moverIsLeader
        ? `Field and tactical execution lifted ${topEntity} by ${moverDelta} to ${topScoreFmt} SPS on ${dataRefPhrase}, anchoring the top of the federation table ahead of ${runnerUp.entity} (${runnerUpScoreFmt} SPS).`
        : `Field and tactical execution lifted ${leadMover.entity} by ${moverDelta} to ${moverScoreFmt} SPS on ${dataRefPhrase}, while ${topEntity} remained atop the federation table at ${topScoreFmt} SPS.`;
      break;
    }
    case "20": {
      title = `${topEntity} Holds ${topScoreFmt} SPS Lead as Security Friction Pushes ${secWatchLeader.entity} to ${secScoreFmt} JTI`;
      summary = `${topEntity} tops SPS (${topScoreFmt}) while localized pressure pushes ${secWatchLeader.entity} to ${secScoreFmt} JTI on the threat watch board.`;
      leadNarrative = `${topEntity} maintains the overall ${metricLabel} lead at ${topScoreFmt} SPS on ${dataRefPhrase}, even as localized friction keeps ${secWatchLeader.entity} on the ${secLabel} watch board at ${secScoreFmt} JTI.`;
      break;
    }
    case "21": {
      title = `${topEntity} Rolling Enforcement Trajectory Holds ${topScoreFmt} SPS Ahead of Weekly Rollover`;
      summary = `${topEntity} sustains its rolling SPS lead at ${topScoreFmt} ahead of ${runnerUp.entity} (${runnerUpScoreFmt}).`;
      leadNarrative = `Progressive rolling telemetry across the 37 jurisdictions on ${dataRefPhrase} keeps ${topEntity} ahead at ${topScoreFmt} SPS, maintaining momentum over ${runnerUp.entity} (${runnerUpScoreFmt} SPS).`;
      break;
    }
    case "22": {
      title = `Midweek Tactical Operations Shift Command Baselines Across ${topZoneObj.zone} Jurisdictions`;
      summary = `Midweek SPS shifts span ${maxNeg} to ${maxPos} with ${topEntity} leading at ${topScoreFmt} SPS.`;
      leadNarrative = moverIsLeader
        ? `Midweek telemetry across all 37 jurisdictions on ${dataRefPhrase} records SPS shifts ranging from ${maxNeg} to ${maxPos}, with frontrunner ${topEntity} (${moverDelta}) posting the sharpest gain to reach ${topScoreFmt} SPS.`
        : `Midweek telemetry across all 37 jurisdictions on ${dataRefPhrase} records SPS shifts ranging from ${maxNeg} to ${maxPos}, with ${leadMover.entity} (${moverDelta}) posting the sharpest gain behind ${topEntity} (${topScoreFmt} SPS).`;
      break;
    }
    case "23": {
      const leadName = wTop1 ? wTop1.entity : (selection.weekend_rollup_context?.weekly_top_command || topEntity);
      const leadMean = wTop1
        ? formatNum(wTop1.weekly_mean_primary, 1)
        : formatNum(selection.weekend_rollup_context?.weekly_top_mean_sps ?? topScore, 1);
      const leadDays = Number(
        rollupCtx.weekly.tracked_days ?? selection.weekend_rollup_context?.weekly_tracked_days ?? 5
      );
      const leadShift = wTop1 ? formatDelta(wTop1.weekly_net_delta) : "";
      title = `Weekly Policing Rollover: ${leadName} Tops ${leadDays}-Day Enforcement at ${leadMean} Mean SPS`;
      summary = `Friday weekly rollover (${leadDays} tracked days) confirms ${leadName} at ${leadMean} mean SPS${leadShift ? ` (${leadShift} net shift)` : ""} across the 37 jurisdictions.`;
      leadNarrative = `Closing the Friday weekly rollover window on ${dataRefPhrase} (${leadDays} tracked sessions), ${leadName} finishes atop the 37-jurisdiction ${metricLabel} standings at ${leadMean} mean SPS, while ${secWatchLeader.entity} registers ${secScoreFmt} JTI.`;
      break;
    }
    case "24": {
      title = `${topEntity} Holds Top Enforcement Ranking at ${topScoreFmt} SPS Against ${runnerUp.entity}`;
      summary = `${topEntity} defends first place on ${topScoreFmt} SPS ahead of ${runnerUp.entity} (${runnerUpScoreFmt} SPS).`;
      leadNarrative = `${topEntity} extends its hold on first place across the 37 jurisdictions at ${topScoreFmt} SPS on ${dataRefPhrase}, keeping runner-up ${runnerUp.entity} (${runnerUpScoreFmt} SPS) and ${thirdPlace.entity} (${thirdPlaceScoreFmt} SPS) behind.`;
      break;
    }
    case "25": {
      title = moverIsLeader
        ? `Command Shift Telemetry: ${topEntity} Leads ${moverDelta} SPS Gains at ${topScoreFmt} SPS`
        : `Command Shift Telemetry: ${leadMover.entity} Leads ${moverDelta} SPS Gains Behind ${topEntity}`;
      summary = moverIsLeader
        ? `${topEntity} leads ${moverDelta} SPS shifts while anchoring first place at ${topScoreFmt} SPS.`
        : `${leadMover.entity} leads ${moverDelta} SPS shifts while ${topEntity} holds ${topScoreFmt} SPS.`;
      leadNarrative = moverIsLeader
        ? `Multi-session command shift telemetry across the 37 jurisdictions as of ${dataRefPhrase} highlights frontrunner ${topEntity} (${moverDelta} SPS) for the sharpest upward movement while anchoring the overall ${metricLabel} table at ${topScoreFmt} SPS.`
        : `Multi-session command shift telemetry across the 37 jurisdictions as of ${dataRefPhrase} highlights ${leadMover.entity} (${moverDelta} SPS) for upward movement while ${topEntity} anchors the overall ${metricLabel} table at ${topScoreFmt} SPS.`;
      break;
    }
    case "26": {
      const leadName = wTop1 ? wTop1.entity : topEntity;
      const leadMean = wTop1 ? formatNum(wTop1.weekly_mean_primary, 1) : topScoreFmt;
      const secondName = wTop2 ? wTop2.entity : runnerUp.entity;
      const secondMean = wTop2 ? formatNum(wTop2.weekly_mean_primary, 1) : runnerUpScoreFmt;
      const wLabel = rollupCtx.isoWeek || "Week Ending Friday";
      const wDays = rollupCtx.weekly.tracked_days;
      title = `Weekly Policing Chart-Toppers (${wLabel}): ${leadName} (${leadMean} Mean SPS) Leads ${wDays}-Session Table`;
      summary = `${leadName} (${leadMean} weekly mean SPS, ${formatDelta(wTop1?.weekly_net_delta ?? 0)} net shift) tops ${wLabel} (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}) ahead of ${secondName} (${secondMean}).`;
      leadNarrative = `Across the ${wDays}-session ${wLabel} cycle (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}), ${leadName} Command (CP ${resolveCommissionerName(leadName, registryMap)}) finished at the top of the 37-jurisdiction Policing Intel table with a ${leadMean} weekly mean SPS (${formatDelta(wTop1?.weekly_net_delta ?? 0)} weekly net shift), ahead of ${secondName} (${secondMean} mean SPS), while ${secWatchLeader.entity} topped secondary threat watch at ${secScoreFmt} JTI.`;
      break;
    }
    case "27": {
      const leadName = wTop1 ? wTop1.entity : topEntity;
      const leadMean = wTop1 ? formatNum(wTop1.weekly_mean_primary, 1) : topScoreFmt;
      const moverName = wMover ? wMover.entity : leadMover.entity;
      const moverNet = wMover ? formatDelta(wMover.weekly_net_delta) : moverDelta;
      const wLabel = rollupCtx.isoWeek || "Week Ending Friday";
      const wDays = rollupCtx.weekly.tracked_days;
      const wSame = sameEntity(leadName, moverName);
      title = wSame
        ? `Weekly Policing Rollup (${wLabel}): ${leadName} (${leadMean} Mean SPS, ${moverNet} Shift) Paces 37 Commands`
        : `Weekly Policing Rollup (${wLabel}): ${leadName} (${leadMean} Mean SPS) & ${moverName} (${moverNet}) Pace 37 Commands`;
      summary = `${wDays}-session weekly rollup for ${wLabel} (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}) contrasts chart-topper ${leadName} (${leadMean} mean SPS) with lower-tier ${wLow1.entity} (${formatNum(wLow1.weekly_mean_primary ?? tailOne[primaryKey], 1)} SPS).`;
      leadNarrative = wSame
        ? `Auditing full ${wDays}-session movement for ${wLabel} (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}), ${leadName} Command (CP ${resolveCommissionerName(leadName, registryMap)}) anchors both the summit at ${leadMean} weekly mean SPS and top net gain at ${moverNet} SPS, contrasting with lower-tier commands ${wLow1.entity} (${formatNum(wLow1.weekly_mean_primary ?? tailOne[primaryKey], 1)} mean SPS), ${wLow2.entity} (${formatNum(wLow2.weekly_mean_primary ?? tailTwo[primaryKey], 1)} mean SPS), and ${wLow3.entity} (${formatNum(wLow3.weekly_mean_primary ?? tailThree[primaryKey], 1)} mean SPS).`
        : `Auditing full ${wDays}-session movement for ${wLabel} (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}), ${leadName} Command (CP ${resolveCommissionerName(leadName, registryMap)}) anchors the summit at ${leadMean} weekly mean SPS alongside top net gainer ${moverName} (${moverNet} SPS), contrasting with lower-tier commands ${wLow1.entity} (${formatNum(wLow1.weekly_mean_primary ?? tailOne[primaryKey], 1)} mean SPS), ${wLow2.entity} (${formatNum(wLow2.weekly_mean_primary ?? tailTwo[primaryKey], 1)} mean SPS), and ${wLow3.entity} (${formatNum(wLow3.weekly_mean_primary ?? tailThree[primaryKey], 1)} mean SPS).`;
      break;
    }
    case "28": {
      const leadName = wTop1 ? wTop1.entity : topEntity;
      const leadMean = wTop1 ? formatNum(wTop1.weekly_mean_primary, 1) : topScoreFmt;
      const wZone = (rollupCtx.weekly.zone_rankings && rollupCtx.weekly.zone_rankings[0]) || null;
      const zoneCode = wZone ? wZone.zone : topZoneObj.zone;
      const zoneMean = wZone ? formatNum(wZone.zone_mean_score, 1) : topZoneLeaderScoreFmt;
      const wLabel = rollupCtx.isoWeek || "Week Ending Friday";
      const wDays = rollupCtx.weekly.tracked_days;
      title = `Weekly Zonal Policing Chart (${wLabel}): ${zoneCode} (${zoneMean} Mean SPS) & ${leadName} Lead Federation`;
      summary = `${wDays}-session zonal summary for ${wLabel} (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}) ranks ${zoneCode} (${zoneMean} mean SPS) first behind chart-topper ${leadName} (${leadMean} mean SPS).`;
      leadNarrative = `Aggregating ${wDays}-session command telemetry across all six geopolitical zones for ${wLabel} (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}), ${zoneCode} leads regional averages at ${zoneMean} mean SPS while ${leadName} Command (CP ${resolveCommissionerName(leadName, registryMap)}) tops the national weekly table at ${leadMean} mean SPS.`;
      break;
    }
    case "29": {
      const leadName = mTop1 ? mTop1.entity : topEntity;
      const leadMean = mTop1 ? formatNum(mTop1.mtd_mean_primary, 1) : topScoreFmt;
      const leadShift = mTop1 ? formatDelta(mTop1.mtd_net_delta) : moverDelta;
      const secondName = mTop2 ? mTop2.entity : runnerUp.entity;
      const secondMean = mTop2 ? formatNum(mTop2.mtd_mean_primary, 1) : runnerUpScoreFmt;
      const thirdName = mTop3 ? mTop3.entity : thirdPlace.entity;
      const thirdMean = mTop3 ? formatNum(mTop3.mtd_mean_primary, 1) : thirdPlaceScoreFmt;
      title = `Month-to-Date Policing Average Chart (${rollupCtx.monthKey}): ${leadName} (${leadMean} Mean SPS, ${leadShift} Shift) Leads ${rollupCtx.monthly.tracked_days}-Session Table`;
      summary = `${leadName} (${leadMean} MTD mean SPS, ${leadShift} net shift) tops the ${rollupCtx.monthKey} standings through ${rollupCtx.monthly.end_date} ahead of ${secondName} (${secondMean}) and ${thirdName} (${thirdMean}).`;
      leadNarrative = `Synthesizing ${rollupCtx.monthly.tracked_days} active tracking days in ${rollupCtx.monthKey} through Friday ${rollupCtx.monthly.end_date}, ${leadName} Command (CP ${resolveCommissionerName(leadName, registryMap)}) tops the ${metricLabel} average chart with ${leadMean} mean SPS (${leadShift} MTD net shift), ahead of ${secondName} (${secondMean} mean SPS) and ${thirdName} (${thirdMean} mean SPS).`;
      break;
    }
    case "30": {
      const leadName = mTop1 ? mTop1.entity : topEntity;
      const leadMean = mTop1 ? formatNum(mTop1.mtd_mean_primary, 1) : topScoreFmt;
      title = `Monthly Mean & Threat Watch (${rollupCtx.monthKey}): ${leadName} (${leadMean} Mean SPS) vs. ${secWatchLeader.entity} (${secScoreFmt} JTI)`;
      summary = `Sunday monthly synthesis pairs mean leader ${leadName} (${leadMean} SPS) with JTI watch frontrunner ${secWatchLeader.entity} (${secScoreFmt} JTI).`;
      leadNarrative = `Reviewing month-to-date mean enforcement alongside secondary threat pressure through Friday ${rollupCtx.monthly.end_date} (${rollupCtx.monthKey}, ${rollupCtx.monthly.tracked_days} sessions), ${leadName} Command holds the mean enforcement lead at ${leadMean} SPS while ${secWatchLeader.entity} (${secScoreFmt} JTI) and ${secWatchSecond.entity} anchor the threat watch board.`;
      break;
    }
    case "31":
    default: {
      const leadName = mTop1 ? mTop1.entity : topEntity;
      const leadMean = mTop1 ? formatNum(mTop1.mtd_mean_primary, 1) : topScoreFmt;
      const moverName = mMover ? mMover.entity : leadMover.entity;
      const moverNet = mMover ? formatDelta(mMover.mtd_net_delta) : moverDelta;
      const mSame = sameEntity(leadName, moverName);
      title = mSame
        ? `Pre-Monday Monthly Policing Benchmark (${rollupCtx.monthKey}): ${leadName} (${leadMean} Mean SPS, ${moverNet} Shift) Sets Pace`
        : `Pre-Monday Monthly Policing Benchmark (${rollupCtx.monthKey}): ${leadName} (${leadMean} Mean SPS) & ${moverName} (${moverNet}) Set Pace`;
      summary = mSame
        ? `Sunday pre-Monday benchmark (${rollupCtx.monthKey}) highlights mean and shift leader ${leadName} (${leadMean} SPS, ${moverNet}).`
        : `Sunday pre-Monday benchmark (${rollupCtx.monthKey}) highlights mean leader ${leadName} (${leadMean} SPS) and top monthly shift ${moverName} (${moverNet}).`;
      leadNarrative = mSame
        ? `Setting baseline reference thresholds ahead of Monday's active cycle, ${rollupCtx.monthKey} session telemetry through Friday ${rollupCtx.monthly.end_date} (${rollupCtx.monthly.tracked_days} sessions) places ${leadName} Command first on both ${leadMean} mean SPS and month-to-date net shift (${moverNet} SPS).`
        : `Setting baseline reference thresholds ahead of Monday's active cycle, ${rollupCtx.monthKey} session telemetry through Friday ${rollupCtx.monthly.end_date} (${rollupCtx.monthly.tracked_days} sessions) places ${leadName} Command first on ${leadMean} mean SPS while ${moverName} leads month-to-date net shift at ${moverNet} SPS.`;
      break;
    }
  }

  const featuredCpProfile = resolveCommissionerProfile(featuredState, registryMap);

  const top3Text =
    rollupCtx.isSaturdayWeekly && Array.isArray(rollupCtx.weekly.top3) && rollupCtx.weekly.top3.length
      ? formatList(
          rollupCtx.weekly.top3,
          (r, idx) =>
            `${idx + 1}. ${r.entity} (${formatNum(r.weekly_mean_primary, 1)} mean SPS, ${formatDelta(r.weekly_net_delta)} shift, ${formatNum(r.friday_score, 1)} Fri close)`
        )
      : rollupCtx.isSundayMonthly && Array.isArray(rollupCtx.monthly.top3) && rollupCtx.monthly.top3.length
      ? formatList(
          rollupCtx.monthly.top3,
          (r, idx) =>
            `${idx + 1}. ${r.entity} (${formatNum(r.mtd_mean_primary, 1)} mean SPS, ${formatDelta(r.mtd_net_delta)} shift, ${formatNum(r.friday_score, 1)} Fri close)`
        )
      : primaryTop3.length
      ? formatList(
          primaryTop3,
          (r, idx) => `${idx + 1}. ${r.entity} (${formatNum(r.score, 1)} SPS, ${formatDelta(r.delta)})`
        )
      : `${topEntity} (${topScoreFmt} SPS)`;

  const wDaysText = rollupCtx.weekly.tracked_days;
  const p1 = rollupCtx.isSaturdayWeekly
    ? `${wDaysText}-session ${metricLabel} chart-toppers for ${rollupCtx.isoWeek || "the week"} (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}) stand at ${top3Text}. ${wMover ? `${wMover.entity} Command (CP ${resolveCommissionerName(wMover.entity, registryMap)}) recorded the sharpest weekly net shift at ${formatDelta(wMover.weekly_net_delta)} SPS across the ${wDaysText} sessions.` : ""}`.trim()
    : rollupCtx.isSundayMonthly
    ? `Month-to-date mean ${metricLabel} leaders for ${rollupCtx.monthKey} (${rollupCtx.monthly.tracked_days} sessions through ${rollupCtx.monthly.end_date}) stand at ${top3Text}. ${mMover ? `${mMover.entity} Command (CP ${resolveCommissionerName(mMover.entity, registryMap)}) posted the steepest month-to-date net shift at ${formatDelta(mMover.mtd_net_delta)} SPS.` : ""}`.trim()
    : `Leading ${metricLabel} positions across the 37 jurisdictions on ${dataRefPhrase} stand at ${top3Text}. ` +
      (runnerUp
        ? `${topEntity} holds a ${runnerUpMargin}-point margin over ${runnerUp.entity} in the primary ranking.`
        : `Daily SPS readings reflect comparative performance across state police commands.`);

  const secText = secondaryTop.length
    ? formatList(
        secondaryTop,
        (r) => `${r.entity} (${formatNum(r.score, 1)} JTI, ${formatDelta(r.delta)})`
      )
    : "";

  const p2 = secText
    ? `On the ${secLabel} side, notable readings include ${secText}, ` +
      `highlighting jurisdictions where secondary threat or accountability indicators behave differently from top SPS readings.`
    : `Secondary JTI readings across the 37 jurisdictions continue to be tracked alongside SPS movement.`;

  const p3 = rollupCtx.isSaturdayWeekly
    ? `Lower-ranked commands on the ${rollupCtx.isoWeek || "weekly"} ${wDaysText}-session average table include ${wLow1.entity} (${formatNum(wLow1.weekly_mean_primary ?? tailOne[primaryKey], 1)} mean SPS, ${formatDelta(wLow1.weekly_net_delta ?? tailOne[`${primaryKey}_delta`])} shift), ${wLow2.entity} (${formatNum(wLow2.weekly_mean_primary ?? tailTwo[primaryKey], 1)} mean SPS, ${formatDelta(wLow2.weekly_net_delta ?? tailTwo[`${primaryKey}_delta`])} shift), and ${wLow3.entity} (${formatNum(wLow3.weekly_mean_primary ?? tailThree[primaryKey], 1)} mean SPS, ${formatDelta(wLow3.weekly_net_delta ?? tailThree[`${primaryKey}_delta`])} shift).`
    : rollupCtx.isSundayMonthly
    ? `Lower-ranked commands on the ${rollupCtx.monthKey} mean-score table include ${mLow1.entity} (${formatNum(mLow1.mtd_mean_primary ?? tailOne[primaryKey], 1)} mean SPS, ${formatDelta(mLow1.mtd_net_delta ?? tailOne[`${primaryKey}_delta`])} shift), ${mLow2.entity} (${formatNum(mLow2.mtd_mean_primary ?? tailTwo[primaryKey], 1)} mean SPS, ${formatDelta(mLow2.mtd_net_delta ?? tailTwo[`${primaryKey}_delta`])} shift), and ${mLow3.entity} (${formatNum(mLow3.mtd_mean_primary ?? tailThree[primaryKey], 1)} mean SPS, ${formatDelta(mLow3.mtd_net_delta ?? tailThree[`${primaryKey}_delta`])} shift).`
    : trailing.length
    ? `Lower-ranked jurisdictions on the SPS board include ${formatList(
        trailing,
        (r) => `${r.entity} (${formatNum(r[primaryKey], 1)} SPS, ${formatDelta(r[`${primaryKey}_delta`])})`
      )}, illustrating the spread between frontrunners and trailing commands as of ${dataRefPhrase}.`
    : `Rankings across all 37 jurisdictions remain updated for ${dataRefPhrase}.`;

  const p4 =
    (rollupCtx.isSaturdayWeekly && rollupCtx.weekly.rankings.length
      ? buildRegionalMeanBullet(rollupCtx.weekly.rankings, {
          primaryKeys: ["weekly_mean_primary"],
          secondaryKeys: ["secondary_mean"],
          primaryUnit: primaryKey,
          secondaryUnit: secondaryKey,
          entityLabel: "commands"
        })
      : rollupCtx.isSundayMonthly && rollupCtx.monthly.rankings.length
      ? buildRegionalMeanBullet(rollupCtx.monthly.rankings, {
          primaryKeys: ["mtd_mean_primary"],
          secondaryKeys: ["mtd_secondary_mean"],
          primaryUnit: primaryKey,
          secondaryUnit: secondaryKey,
          entityLabel: "commands"
        })
      : buildRegionalMeanBullet(jurisdictions, {
          primaryKeys: [primaryKey, "sps", "sps_score", "score", "primary_score"],
          secondaryKeys: [secondaryKey, "jti", "jti_score", "secondary_score"],
          primaryUnit: primaryKey,
          secondaryUnit: secondaryKey,
          entityLabel: "commands"
        })) +
    ` Full 37-jurisdiction command scores and daily operational trackers are maintained on <a href="${POLICING_SUBDOMAIN_URL}/">Diploman Policing Intel</a>.`;

  return {
    state: featuredState,
    commissioner: featuredCpProfile.executive,
    effectiveDataDate,
    weekendCarryoverFromFriday: isCarryover,
    title,
    summary,
    leadNarrative,
    storyBody: [p1, p2, p3, p4],
    labels: [
      "News Report",
      "Diploman Times",
      verticalTag,
      featuredState,
      `Angle ${angleId}`
    ],
    featuredImage: {
      src: featuredCpProfile.src,
      alt: featuredCpProfile.alt,
      aria_label: featuredCpProfile.aria_label,
      target_url: POLICING_SUBDOMAIN_URL
    }
  };
}

function queueScoredBrief({ vertical = "policingintel", selectionPath, metricsPath, queuePath, subdomainQueuePath }) {
  const activeVertical = vertical || "policingintel";
  const selection = loadJson(selectionPath, null);
  if (!selection) {
    throw new Error(`Missing angle selection file at: ${selectionPath}`);
  }
  const metrics = loadJson(metricsPath, {});
  const existingQueue = loadJson(queuePath, { newsReports: [] });
  const resolvedQueueDir = path.dirname(path.resolve(queuePath));
  const resolvedSubdomainQueuePath =
    subdomainQueuePath || path.join(resolvedQueueDir, "subdomain-queue.json");
  const existingSubdomainQueue = loadJson(resolvedSubdomainQueuePath, { newsReports: [] });

  const repoRoot = /^[a-z]{3}\d{4}$/i.test(path.basename(resolvedQueueDir))
    ? path.dirname(resolvedQueueDir)
    : resolvedQueueDir;

  const registryMap = loadCommissionersRegistry(repoRoot);

  const nowIso = new Date().toISOString();
  const todayUtc = nowIso.slice(0, 10);

  const sched = getVerticalSchedule(activeVertical);
  const prefix = sched.prefix;
  const subPrefix = sched.subdomainPrefix;
  const runDate = normalizeUtcDate(selection.run_date_utc || metrics.run_date_utc, todayUtc);
  const angleId = String(selection.selected_angle_id || "01").padStart(2, "0");
  const dailySlotId = `${prefix}-${runDate}`;
  const subDailySlotId = `${subPrefix}-${runDate}`;

  const rawList = Array.isArray(existingQueue)
    ? existingQueue
    : Array.isArray(existingQueue.newsReports)
    ? existingQueue.newsReports
    : Array.isArray(existingQueue.items)
    ? existingQueue.items
    : [];

  const existingList = promoteDueScheduledItems(rawList, nowIso, false);

  const writeQueue = (reports) => {
    const ordered = sortAndDedupeQueueChronologically(reports);
    if (existingQueue && typeof existingQueue === "object" && !Array.isArray(existingQueue)) {
      saveJson(queuePath, { ...existingQueue, newsReports: ordered });
    } else {
      saveJson(queuePath, { newsReports: ordered });
    }
  };

  // --- 1. Queue Subdomain Dispatch (policingintel.diplomantimes.com) ---
  const rawSubList = Array.isArray(existingSubdomainQueue)
    ? existingSubdomainQueue
    : Array.isArray(existingSubdomainQueue.newsReports)
    ? existingSubdomainQueue.newsReports
    : Array.isArray(existingSubdomainQueue.items)
    ? existingSubdomainQueue.items
    : [];

  const existingSubList = promoteDueScheduledItems(rawSubList, nowIso, true);
  const subAlreadyPublished = existingSubList.find(
    (item) =>
      item &&
      String(item.vertical || "").toLowerCase() === activeVertical &&
      item.published === true &&
      (item.id === subDailySlotId ||
        String(item.id || "").startsWith(`${subDailySlotId}-`) ||
        item.run_date_utc === runDate ||
        item.published_utc_date === runDate)
  );

  const writeSubdomainQueue = (reports) => {
    const ordered = sortAndDedupeQueueChronologically(reports);
    if (existingSubdomainQueue && typeof existingSubdomainQueue === "object" && !Array.isArray(existingSubdomainQueue)) {
      saveJson(resolvedSubdomainQueuePath, { ...existingSubdomainQueue, newsReports: ordered });
    } else {
      saveJson(resolvedSubdomainQueuePath, { newsReports: ordered });
    }
  };

  let subdomainEntry = null;
  if (subAlreadyPublished) {
    writeSubdomainQueue(existingSubList);
  } else {
    const subDraft = buildPolicingSubdomainDispatch(
      { ...selection, run_date_utc: runDate },
      metrics,
      runDate,
      registryMap
    );
    const subScheduleMeta = resolveScheduleFields(runDate, activeVertical, nowIso, true);
    const subSocialExcerpt = buildSocialExcerpt({
      vertical: activeVertical,
      title: subDraft.title,
      summary: subDraft.summary,
      url: POLICING_SUBDOMAIN_URL
    });

    subdomainEntry = {
      type: "subdomain_dispatch",
      id: subDailySlotId,
      run_date_utc: subScheduleMeta.run_date_utc,
      effective_data_date: subDraft.effectiveDataDate,
      cadence_mode: selection.cadence_mode || metrics.cadence_mode || "weekday_active",
      iso_week: selection.iso_week || metrics.iso_week || null,
      week_number: selection.week_number || metrics.week_number || null,
      month_key: selection.month_key || metrics.month_key || runDate.slice(0, 7),
      status: subScheduleMeta.status,
      published: false,
      publish_after_utc: subScheduleMeta.publish_after_utc,
      publish_window_utc: subScheduleMeta.publish_window_utc,
      publish_window_wat: subScheduleMeta.publish_window_wat,
      prepared_at_utc: subScheduleMeta.prepared_at_utc,
      queued_at_utc: subScheduleMeta.queued_at_utc,
      target_url: POLICING_SUBDOMAIN_URL,
      vertical: activeVertical,
      state: subDraft.state,
      commissioner: subDraft.commissioner,
      source_domain: POLICING_SUBDOMAIN_URL,
      angle_id: angleId,
      ...(selection.policing_context ? { policing_context: selection.policing_context } : {}),
      ...(selection.weekend_rollup_context ? { weekend_rollup_context: selection.weekend_rollup_context } : {}),
      title: subDraft.title,
      summary: subDraft.summary,
      social_excerpt: subSocialExcerpt,
      labels: subDraft.labels,
      featured_image: subDraft.featuredImage,
      lead_narrative: subDraft.leadNarrative,
      story_body: subDraft.storyBody,
      table_html: subDraft.tableHtml
    };

    assertNoScopeLeak(subdomainEntry);

    const filteredSubList = existingSubList.filter((item) => {
      if (!item) return false;
      const sameVertical = String(item.vertical || "").toLowerCase() === activeVertical;
      const sameDate =
        item.id === subDailySlotId ||
        String(item.id || "").startsWith(`${subDailySlotId}-`) ||
        item.run_date_utc === runDate;
      return !(sameVertical && sameDate && !item.published);
    });

    writeSubdomainQueue([...filteredSubList, subdomainEntry]);
  }

  // --- 2. Queue Main Hub Brief (www.diplomantimes.com) ---
  const alreadyPublishedForDate = existingList.find(
    (item) =>
      item &&
      String(item.vertical || "").toLowerCase() === activeVertical &&
      item.published === true &&
      (item.id === dailySlotId ||
        String(item.id || "").startsWith(`${dailySlotId}-`) ||
        item.run_date_utc === runDate ||
        item.published_utc_date === runDate)
  );

  if (alreadyPublishedForDate) {
    writeQueue(existingList);
    return {
      status: "SKIPPED_ALREADY_PUBLISHED_FOR_DATE",
      run_date_utc: runDate,
      vertical: activeVertical,
      existing_id: alreadyPublishedForDate.id,
      subdomain_status: subAlreadyPublished ? "SKIPPED_ALREADY_PUBLISHED" : "QUEUED"
    };
  }

  const draft = buildPolicingDraft({ ...selection, run_date_utc: runDate }, metrics, runDate, registryMap);
  const socialExcerpt = buildSocialExcerpt({
    vertical: activeVertical,
    title: draft.title,
    summary: draft.summary,
    url: DIPLOMAN_TIMES_URL
  });

  const scheduleMeta = resolveScheduleFields(runDate, activeVertical, nowIso, false);

  const entry = {
    type: "scored_brief",
    id: dailySlotId,
    run_date_utc: scheduleMeta.run_date_utc,
    effective_data_date: draft.effectiveDataDate,
    weekend_carryover_from_friday: draft.weekendCarryoverFromFriday,
    cadence_mode: selection.cadence_mode || metrics.cadence_mode || (draft.weekendCarryoverFromFriday ? "weekend_friday_carryover_shift" : "weekday_active"),
    iso_week: selection.iso_week || metrics.iso_week || null,
    week_number: selection.week_number || metrics.week_number || null,
    month_key: selection.month_key || metrics.month_key || runDate.slice(0, 7),
    status: scheduleMeta.status,
    published: false,
    publish_after_utc: scheduleMeta.publish_after_utc,
    publish_window_utc: scheduleMeta.publish_window_utc,
    publish_window_wat: scheduleMeta.publish_window_wat,
    prepared_at_utc: scheduleMeta.prepared_at_utc,
    queued_at_utc: scheduleMeta.queued_at_utc,
    target_url: DIPLOMAN_TIMES_URL,
    vertical: activeVertical,
    state: draft.state,
    commissioner: draft.commissioner,
    source_domain: selection.domain || DIPLOMAN_TIMES_URL,
    angle_id: angleId,
    angle_name: selection.angle_name || "",
    angle_family: selection.family || "general",
    opening_class: selection.opening_class || "entity_first",
    headline_skeleton: selection.headline_skeleton || "",
    lede_rule: selection.lede_rule || "",
    ...(selection.policing_context ? { policing_context: selection.policing_context } : {}),
    ...(selection.weekend_rollup_context ? { weekend_rollup_context: selection.weekend_rollup_context } : {}),
    title: draft.title,
    summary: draft.summary,
    social_excerpt: socialExcerpt,
    labels: draft.labels,
    featured_image: draft.featuredImage,
    lead_narrative: draft.leadNarrative,
    story_body: draft.storyBody
  };

  assertNoScopeLeak(entry);

  const filteredList = existingList.filter((item) => {
    if (!item) return false;
    const sameVertical = String(item.vertical || "").toLowerCase() === activeVertical;
    const sameDate =
      item.id === dailySlotId ||
      String(item.id || "").startsWith(`${dailySlotId}-`) ||
      item.run_date_utc === runDate;
    return !(sameVertical && sameDate && !item.published);
  });

  const updatedReports = [...filteredList, entry];
  writeQueue(updatedReports);

  return {
    status: scheduleMeta.status === "queued" ? "QUEUED" : "SCHEDULED_FOR_RUN_DATE",
    target_url: DIPLOMAN_TIMES_URL,
    entry,
    subdomain_entry: subdomainEntry
  };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const getArg = (flag, def = "") => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
  };

  try {
    const vertical = getArg("--vertical", "policingintel");
    const selectionPath = getArg("--selection", path.join("state", vertical, "latest_selection.json"));
    const metricsPath = getArg("--metrics", path.join("state", vertical, "daily_metrics_summary.json"));
    const queuePath = getArg("--queue", "news-queue.json");
    const subdomainQueuePath = getArg("--subdomain-queue", "");

    const result = queueScoredBrief({ vertical, selectionPath, metricsPath, queuePath, subdomainQueuePath });
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ status: "ERROR", message: err.message }, null, 2));
    process.exit(1);
  }
}

module.exports = {
  queueScoredBrief,
  buildSocialExcerpt,
  resolveScheduleFields,
  promoteDueScheduledItems,
  sortAndDedupeQueueChronologically,
  buildRegionalMeanBullet,
  resolveCommissionerName,
  resolveCommissionerProfile,
  loadCommissionersRegistry,
  assertNoScopeLeak
};
