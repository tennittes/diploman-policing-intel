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
    SW: { primary: [], secondary: [], delta: [], leader: null, leaderScore: -999 },
    SS: { primary: [], secondary: [], delta: [], leader: null, leaderScore: -999 },
    SE: { primary: [], secondary: [], delta: [], leader: null, leaderScore: -999 },
    NC: { primary: [], secondary: [], delta: [], leader: null, leaderScore: -999 },
    NE: { primary: [], secondary: [], delta: [], leader: null, leaderScore: -999 },
    NW: { primary: [], secondary: [], delta: [], leader: null, leaderScore: -999 }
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
    const dKeys = opts.deltaKeys || ["SPS_delta", "sps_delta"];
    const dVal = dKeys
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
    if (Number.isFinite(dVal)) buckets[z].delta.push(dVal);
  }

  return Object.entries(buckets)
    .map(([zone, vals]) => {
      const pMean = vals.primary.length
        ? vals.primary.reduce((a, b) => a + b, 0) / vals.primary.length
        : 0;
      const sMean = vals.secondary.length
        ? vals.secondary.reduce((a, b) => a + b, 0) / vals.secondary.length
        : 0;
      const dMean = vals.delta.length
        ? vals.delta.reduce((a, b) => a + b, 0) / vals.delta.length
        : 0;
      return {
        zone,
        zoneLabel: ZONE_LABELS[zone] || zone,
        count: vals.primary.length || vals.secondary.length,
        pMean: Number(pMean.toFixed(2)),
        sMean: Number(sMean.toFixed(2)),
        dMean: Number(dMean.toFixed(2)),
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

function formatDelta(val, decimals = 1) {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n)) return (0).toFixed(decimals);
  const rounded = Math.abs(Number(n.toFixed(decimals))) === 0 ? 0 : Number(n.toFixed(decimals));
  if (rounded > 0) return `+${rounded.toFixed(decimals)}`;
  return rounded.toFixed(decimals);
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

function getItemPortalScope(item) {
  const portal = String(item?.target_portal || "").toLowerCase();
  if (portal === "subdomain" || portal === "main") return portal;
  const type = String(item?.type || "").toLowerCase();
  if (type === "subdomain_dispatch") return "subdomain";
  if (type === "scored_brief") return "main";
  const id = String(item?.id || "").toLowerCase();
  if (id.startsWith("sub-")) return "subdomain";
  return "main";
}

/**
 * Deduplicates by (vertical, portal, run_date_utc) and sorts strictly chronologically
 * (oldest run_date_utc first -> newest run_date_utc last).
 */
function sortAndDedupeQueueChronologically(items) {
  const bySlot = new Map();
  const passthrough = [];

  for (const item of items || []) {
    if (!item || typeof item !== "object") continue;
    const vert = String(item.vertical || "").toLowerCase();
    const portal = getItemPortalScope(item);
    const runDate = String(item.run_date_utc || "").slice(0, 10);
    if (!vert || !runDate) {
      passthrough.push(item);
      continue;
    }
    const key = `${vert}|${portal}|${runDate}`;
    const existing = bySlot.get(key);
    if (!existing) {
      bySlot.set(key, item);
    } else if (item.published === true && existing.published !== true) {
      bySlot.set(key, item);
    } else if (existing.published !== true && item.published !== true) {
      const itemTs = String(item.prepared_at_utc || item.queued_at_utc || "");
      const existTs = String(existing.prepared_at_utc || existing.queued_at_utc || "");
      if (itemTs >= existTs) {
        bySlot.set(key, item);
      }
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
  const dow = getUtcDow(clean);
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
    isWeekendDay &&
    (dow === 6 ||
      role === "saturday_weekly_summary" ||
      cadenceMode === "weekend_weekly_summary" ||
      summaryType === "weekly_ending_friday" ||
      (angleId >= 26 && angleId <= 28));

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
 * Saturday weekly headlines.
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

  // WEEKLY ROLLUP TABLE (SATURDAY WEEKLY ONLY)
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

/* ===========================
   SUBDOMAIN DISPATCH (INDIVIDUAL COMMANDS & CPs)
   =========================== */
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
    // WEEKDAY SUBDOMAIN: Individual Commands & Commissioners of Police (Micro / Unit-Level Ledger)
    if (angleId === "03" || modeSelector === 4) {
      featuredCmdName = topCmdName;
      title = `Policing Enforcement & Threat Ledger (${dataRefPhrase}): ${topCmdName} (${topSpsFmt} SPS) Leads as ${threatCmdName} (${threatJtiFmt} JTI) Holds Steady`;
      summary = `Enforcement leader ${topCmdName} (${topSpsFmt} SPS) and runner-up ${secondCmdName} (${secondSpsFmt} SPS) pace the 37-command ledger alongside steady threat watch readings in ${threatCmdName} (${threatJtiFmt} JTI) on ${dataRefPhrase}.`;
      leadNarrative = `Tracking individual command enforcement alongside secondary threat baselines on ${dataRefPhrase}, the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a> places ${topCmdName} Command (CP ${topCmdCp}) first on ${topSpsFmt} SPS ahead of ${secondCmdName} (${secondSpsFmt} SPS), while ${threatCmdName} Command (CP ${threatCmdCp}) holds steady at ${threatJtiFmt} JTI alongside ${secondThreatName} (${secondThreatJtiFmt} JTI).`;
    } else if (modeSelector === 0) {
      featuredCmdName = topCmdName;
      title = `Policing Command Ledger (${dataRefPhrase}): ${topCmdName} (${topSpsFmt} SPS) Leads 37-Command Telemetry`;
      summary = `Full 37-jurisdiction Policing Intel command ledger led by ${topCmdName} Command under CP ${topCmdCp} (${topSpsFmt} SPS) on ${dataRefPhrase}.`;
      leadNarrative = `Updated on ${dataRefPhrase}, the <a href="${POLICING_SUBDOMAIN_URL}/">Diploman Policing Intel</a> 37-jurisdiction ledger places ${topCmdName} Command—headed by Commissioner of Police ${topCmdCp}—at the top of the Security Performance Score table with ${topSpsFmt} SPS (${formatDelta(topCmd.SPS_delta ?? 0)}) and ${topJtiFmt} JTI, tracked live on the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a>.`;
    } else if (modeSelector === 1) {
      featuredCmdName = topCmdName;
      title = `Policing Podium & Command Audit (${dataRefPhrase}): ${topCmdName} (${topSpsFmt} SPS) & ${secondCmdName} (${secondSpsFmt} SPS) Top 37 Commands`;
      summary = `Individual command rankings for ${dataRefPhrase} place ${topCmdName} Command (CP ${topCmdCp}, ${topSpsFmt} SPS) ahead of ${secondCmdName} (${secondSpsFmt} SPS).`;
      leadNarrative = `Command-level telemetry logged on ${dataRefPhrase} places ${topCmdName} Command (CP ${topCmdCp}) at rank #1 with ${topSpsFmt} SPS (${formatDelta(topCmd.SPS_delta ?? 0)} daily shift), followed by ${secondCmdName} Command (${secondSpsFmt} SPS) on the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a>.`;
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

    const top3WatchText = rankedJti.slice(0, 3).length
      ? formatList(
          rankedJti.slice(0, 3),
          (r) => `${r.entity} (CP ${resolveCommissionerName(r.entity, registryMap)}, ${formatNum(r.JTI ?? r.jti ?? 0, 1)} JTI)`
        )
      : `${threatCmdName} (${threatJtiFmt} JTI)`;

    subP1 =
      `Individual command movement on the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a> for ${dataRefPhrase} puts ${moverName} Command (CP ${moverCp}) atop daily gainers at ${moverDeltaFmt} SPS (now ${moverSpsFmt} SPS), while second-placed ${secondCmdName} Command (CP ${resolveCommissionerName(secondCmdName, registryMap)}) holds ${secondSpsFmt} SPS behind national pace-setter ${topCmdName} (${topSpsFmt} SPS).`;

    subP2 =
      `Elevated Jurisdiction Threat Index readings are logged in ${top3WatchText}. Every state and FCT command is recalibrated daily against operational incident logs and deployment telemetry before updating the 37-jurisdiction sheet below.`;
  }

  const featuredCpProfile = resolveCommissionerProfile(featuredCmdName, registryMap);
  const featuredZoneCode = resolveZone({ entity: featuredCmdName });
  const featuredZoneLabel = ZONE_LABELS[featuredZoneCode] || "National";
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

/* ===========================
   MAIN DOMAIN BRIEF (COLLECTIVE 6-ZONE SYNTHESIS)
   =========================== */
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
  const topEntity = metrics.top_primary_entity || "Lagos";
  const topScore = metrics.top_primary_score ?? 0;
  const maxPos = formatDelta(metrics.maxPositiveDelta);

  const leaders = metrics.leaders || {};
  const primaryTop3 = Array.isArray(leaders.primary_top3) ? leaders.primary_top3 : [];
  const secondaryTop = Array.isArray(leaders.secondary_top_watch) ? leaders.secondary_top_watch : [];

  const jurisdictions = Array.isArray(metrics.jurisdictions) ? metrics.jurisdictions : [];
  const trailing = jurisdictions.slice(-3).reverse();

  const sortedByPosDelta = jurisdictions
    .slice()
    .sort((a, b) => Number(b[`${primaryKey}_delta`] ?? 0) - Number(a[`${primaryKey}_delta`] ?? 0));
  const sortedBySecondary = jurisdictions
    .slice()
    .sort((a, b) => Number(b[secondaryKey] ?? 0) - Number(a[secondaryKey] ?? 0));

  const runnerUp = primaryTop3[1] || sortedByPosDelta[1] || { entity: "FCT", score: topScore, delta: 0 };
  const thirdPlace = primaryTop3[2] || sortedByPosDelta[2] || runnerUp;
  const leadMover = sortedByPosDelta[0] || {
    entity: topEntity,
    [primaryKey]: topScore,
    [`${primaryKey}_delta`]: maxPos
  };
  const secWatchLeader = secondaryTop[0] || sortedBySecondary[0] || {
    entity: topEntity,
    score: 0,
    [secondaryKey]: 0,
    delta: 0
  };
  const tailOne = trailing[0] || { entity: "Yobe", [primaryKey]: 0, [`${primaryKey}_delta`]: 0 };
  const tailTwo = trailing[1] || tailOne;
  const tailThree = trailing[2] || tailTwo;

  const topScoreFmt = formatNum(topScore, 1);
  const moverDelta = formatDelta(leadMover[`${primaryKey}_delta`]);

  // Collective 6-zone telemetry for Main Domain weekdays
  const zoneStats = computeZoneStats(jurisdictions, {
    primaryKeys: [primaryKey, "sps", "sps_score", "score", "primary_score"],
    secondaryKeys: [secondaryKey, "jti", "jti_score", "secondary_score"],
    deltaKeys: [`${primaryKey}_delta`, "sps_delta"]
  });
  const zonesBySps = [...zoneStats].sort((a, b) => b.pMean - a.pMean);
  const zonesByDelta = [...zoneStats].sort((a, b) => b.dMean - a.dMean);
  const zonesByJti = [...zoneStats].sort((a, b) => b.sMean - a.sMean);

  const topZone = zonesBySps[0] || {
    zone: "SW",
    zoneLabel: "South-West",
    pMean: Number(topScore),
    sMean: 3.5,
    dMean: 0,
    count: 6,
    leader: { entity: topEntity }
  };
  const secondZone = zonesBySps[1] || topZone;
  const thirdZone = zonesBySps[2] || secondZone;
  const lowZone = zonesBySps[zonesBySps.length - 1] || topZone;
  const moverZone = zonesByDelta[0] || topZone;
  const jtiTopZone = zonesByJti[0] || topZone;
  const jtiLowZone = zonesByJti[zonesByJti.length - 1] || topZone;
  const risingZoneCount = zoneStats.filter((z) => z.dMean > 0).length;
  const zoneSpread = formatNum(topZone.pMean - lowZone.pMean, 2);
  const zoneTopTwoGap = formatNum(topZone.pMean - secondZone.pMean, 2);

  const wTop1 = (rollupCtx.weekly.top3 && rollupCtx.weekly.top3[0]) || null;
  const wTop2 = (rollupCtx.weekly.top3 && rollupCtx.weekly.top3[1]) || wTop1;
  const wMover = rollupCtx.weekly.top_mover || wTop1;
  const wLow1 = (rollupCtx.weekly.bottom3 && rollupCtx.weekly.bottom3[0]) || tailOne;
  const wLow2 = (rollupCtx.weekly.bottom3 && rollupCtx.weekly.bottom3[1]) || tailTwo;

  const mTop1 = (rollupCtx.monthly.top3 && rollupCtx.monthly.top3[0]) || null;
  const mTop2 = (rollupCtx.monthly.top3 && rollupCtx.monthly.top3[1]) || mTop1;
  const mMover = rollupCtx.monthly.top_mover || mTop1;
  const mLow1 = (rollupCtx.monthly.bottom3 && rollupCtx.monthly.bottom3[0]) || tailOne;
  const mLow2 = (rollupCtx.monthly.bottom3 && rollupCtx.monthly.bottom3[1]) || tailTwo;

  const isWeekend = rollupCtx.isSaturdayWeekly || rollupCtx.isSundayMonthly;
  const angleNum = Number(angleId || 0);
  const isMoverAngle = [1, 8, 12, 17, 19, 22, 25].includes(angleNum);
  const isSpreadAngle = [3, 6, 7, 9, 13, 18, 20].includes(angleNum);
  const isFloorAngle = [2, 14].includes(angleNum);

  let featuredState;
  let title;
  let summary;
  let leadNarrative;
  let storyBody;

  if (rollupCtx.isSaturdayWeekly) {
    // Saturday Main Domain: 6-Zone Weekly Synthesis (individual leaders strictly as supporting context)
    const wZones = rollupCtx.weekly.zone_rankings || [];
    const wTopZone = wZones[0] || { zone: topZone.zone, zone_mean_score: topZone.pMean, entity_count: topZone.count };
    const wLowZone = wZones[wZones.length - 1] || { zone: lowZone.zone, zone_mean_score: lowZone.pMean, entity_count: lowZone.count };
    const wTopZoneLabel = ZONE_LABELS[wTopZone.zone] || wTopZone.zone;
    const wLowZoneLabel = ZONE_LABELS[wLowZone.zone] || wLowZone.zone;
    const wZoneSummary = wZones.length
      ? wZones.map((z) => `${z.zone} (${formatNum(z.zone_mean_score, 1)} avg SPS)`).join(", ")
      : zonesBySps.map((z) => `${z.zone} (${formatNum(z.pMean, 1)} avg SPS)`).join(", ");

    const wTopZoneStats = computeZoneStats(rollupCtx.weekly.rankings, {
      primaryKeys: ["weekly_mean_primary"],
      secondaryKeys: ["secondary_mean"]
    }).sort((a, b) => b.pMean - a.pMean)[0];
    featuredState = (wTopZoneStats?.leader?.entity) || (wTop1 ? wTop1.entity : topEntity);

    const wLabel = rollupCtx.isoWeek || "Week Ending Friday";
    const wDays = rollupCtx.weekly.tracked_days;
    const leadName = wTop1 ? wTop1.entity : topEntity;
    const leadMean = wTop1 ? formatNum(wTop1.weekly_mean_primary, 1) : topScoreFmt;
    const secondName = wTop2 ? wTop2.entity : runnerUp.entity;
    const secondMean = wTop2 ? formatNum(wTop2.weekly_mean_primary, 1) : formatNum(runnerUp.score ?? topScore, 1);
    const moverName = wMover ? wMover.entity : leadMover.entity;
    const moverNet = wMover ? formatDelta(wMover.weekly_net_delta) : moverDelta;

    title = `6-Zone Weekly Policing Synthesis (${wLabel}, ${rollupCtx.weekStartDate}–${rollupCtx.weekEndDate}): ${wTopZoneLabel} Leads at ${formatNum(wTopZone.zone_mean_score, 1)} Avg SPS`;
    summary = `Weekly 6-zone rollup for ${wLabel}: ${wTopZoneLabel} leads regional averages (${formatNum(wTopZone.zone_mean_score, 1)} avg SPS) across ${wZoneSummary}, while ${leadName} anchors the 37-command table.`;
    leadNarrative = `Across the ${wDays}-session ${wLabel} cycle (${rollupCtx.weekStartDate} to ${rollupCtx.weekEndDate}), regional aggregation on <a href="${POLICING_SUBDOMAIN_URL}/">Diploman Policing Intel</a> places ${wTopZoneLabel} (${wTopZone.zone}) at the top of Nigeria's six geopolitical zones (${formatNum(wTopZone.zone_mean_score, 1)} avg SPS), framing ${wZoneSummary}.`;

    storyBody = [
      `Geopolitical zone ${wDays}-session averages rank ${wZoneSummary} across all 37 commands, with ${wTopZoneLabel} pacing the federation ahead of baseline zone ${wLowZoneLabel} (${formatNum(wLowZone.zone_mean_score, 1)} avg SPS).`,
      `Individual chart-toppers supporting the weekly synthesis include ${leadName} (${leadMean} avg SPS, ${formatDelta(wTop1?.weekly_net_delta ?? 0)} weekly net), ${secondName} (${secondMean} avg SPS), and ${moverName} (${moverNet} weekly shift), alongside lower-tier baselines ${wLow1.entity} (${formatNum(wLow1.weekly_mean_primary ?? tailOne[primaryKey], 1)} mean SPS) and ${wLow2.entity} (${formatNum(wLow2.weekly_mean_primary ?? tailTwo[primaryKey], 1)} mean SPS).`,
      `Inspect the full Monday–Friday 37-jurisdiction command ledger on <a href="${POLICING_SUBDOMAIN_URL}/">Diploman Policing Intel</a>.`
    ];
  } else if (rollupCtx.isSundayMonthly) {
    // Sunday Main Domain: 6-Zone MTD Average & Shift Matrix (individual leaders strictly as supporting context)
    const mZones = rollupCtx.monthly.zone_rankings || [];
    const mTopZone = mZones[0] || { zone: topZone.zone, zone_mean_score: topZone.pMean, entity_count: topZone.count };
    const mTopZoneLabel = ZONE_LABELS[mTopZone.zone] || mTopZone.zone;
    const mZoneSummary = mZones.length
      ? mZones.map((z) => `${z.zone} (${formatNum(z.zone_mean_score, 1)} avg SPS)`).join(", ")
      : zonesBySps.map((z) => `${z.zone} (${formatNum(z.pMean, 1)} avg SPS)`).join(", ");

    const mTopZoneStats = computeZoneStats(rollupCtx.monthly.rankings, {
      primaryKeys: ["mtd_mean_primary"],
      secondaryKeys: ["mtd_secondary_mean"]
    }).sort((a, b) => b.pMean - a.pMean)[0];
    featuredState = (mTopZoneStats?.leader?.entity) || (mTop1 ? mTop1.entity : topEntity);

    const leadName = mTop1 ? mTop1.entity : topEntity;
    const leadMean = mTop1 ? formatNum(mTop1.mtd_mean_primary, 1) : topScoreFmt;
    const leadShift = mTop1 ? formatDelta(mTop1.mtd_net_delta) : moverDelta;
    const moverName = mMover ? mMover.entity : leadMover.entity;
    const moverNet = mMover ? formatDelta(mMover.mtd_net_delta) : moverDelta;
    const isPreMondayBenchmark = angleId === "31";

    title = isPreMondayBenchmark
      ? `Pre-Monday 6-Zone Policing Benchmark (${rollupCtx.monthKey}): ${mTopZoneLabel} Sets Regional Threshold (${formatNum(mTopZone.zone_mean_score, 1)} Avg SPS)`
      : `6-Zone ${rollupCtx.monthKey} Policing Matrix (${rollupCtx.monthly.tracked_days} Sessions): ${mTopZoneLabel} Leads at ${formatNum(mTopZone.zone_mean_score, 1)} Avg SPS`;
    summary = `Month-to-date 6-zone average synthesis through ${rollupCtx.monthly.end_date}: ${mTopZoneLabel} tops zonal averages (${formatNum(mTopZone.zone_mean_score, 1)} avg SPS) across ${mZoneSummary}.`;
    leadNarrative = `Aggregating ${rollupCtx.monthly.tracked_days} tracked operational sessions in ${rollupCtx.monthKey} through ${rollupCtx.monthly.end_date} (carryover from ${effectiveDataDate}), <a href="${POLICING_SUBDOMAIN_URL}/">Diploman Policing Intel</a> places ${mTopZoneLabel} (${mTopZone.zone}) first among Nigeria's six geopolitical zones (${formatNum(mTopZone.zone_mean_score, 1)} avg SPS), framing ${mZoneSummary}.`;

    storyBody = [
      `Geopolitical zone month-to-date averages rank ${mZoneSummary} across all 37 commands, with ${mLow1.entity} (${formatNum(mLow1.mtd_mean_primary ?? tailOne[primaryKey], 1)} mean SPS) and ${mLow2.entity} (${formatNum(mLow2.mtd_mean_primary ?? tailTwo[primaryKey], 1)} mean SPS) anchoring lower-tier baselines.`,
      `Top individual leaders supporting the ${rollupCtx.monthKey} synthesis remain ${leadName} (${leadMean} avg SPS, ${leadShift} shift) and ${moverName} (${moverNet} MTD shift), while secondary threat watch is tracked against ${secWatchLeader.entity} (${formatNum(secWatchLeader.score ?? secWatchLeader[secondaryKey] ?? 0, 1)} JTI).`,
      `Full period ledgers are archived on <a href="${POLICING_SUBDOMAIN_URL}/">Diploman Policing Intel</a>.`
    ];
  } else {
    // WEEKDAY MAIN DOMAIN: Collective 6-Zone Assessment (Macro / Regional Synthesis)
    featuredState = isMoverAngle
      ? (moverZone.leader && moverZone.leader.entity) || topEntity
      : (topZone.leader && topZone.leader.entity) || topEntity;

    if (angleId === "23") {
      title = `Weekly Policing Rollover: ${topZone.zoneLabel} (${formatNum(topZone.pMean, 2)} Avg SPS) Closes Friday Ahead of Weekend Audit`;
      summary = `Friday rollover closes with ${topZone.zoneLabel} leading 6 geopolitical zones (${formatNum(topZone.pMean, 2)} avg SPS) ahead of ${secondZone.zoneLabel} (${formatNum(secondZone.pMean, 2)}), as ${risingZoneCount}/6 zones advance.`;
      leadNarrative = `Closing the Friday weekly rollover window on ${dataRefPhrase}, collective aggregation across all 37 police commands places ${topZone.zoneLabel} (${topZone.zone}) atop the 6-zone ${metricLabel} matrix at ${formatNum(topZone.pMean, 2)} average SPS ahead of ${secondZone.zoneLabel} (${formatNum(secondZone.pMean, 2)} avg SPS), while ${jtiTopZone.zoneLabel} carries the highest regional threat mean at ${formatNum(jtiTopZone.sMean, 2)} JTI.`;
    } else if (isMoverAngle) {
      title = `${moverZone.zoneLabel} Posts ${formatDelta(moverZone.dMean, 2)} Avg SPS Shift as ${topZone.zoneLabel} Leads 6-Zone Security Matrix (${formatNum(topZone.pMean, 2)})`;
      summary = `${risingZoneCount} of 6 geopolitical zones record net positive SPS movement on ${dataRefPhrase}; ${moverZone.zoneLabel} posts the widest collective gain (${formatDelta(moverZone.dMean, 2)} avg SPS) while ${topZone.zoneLabel} retains the regional lead (${formatNum(topZone.pMean, 2)} avg SPS).`;
      leadNarrative = `Collective regional momentum on ${dataRefPhrase} centered on the ${moverZone.zoneLabel} (${moverZone.zone}) geopolitical zone, which averaged a ${formatDelta(moverZone.dMean, 2)} net SPS shift across its ${moverZone.count} commands, even as ${topZone.zoneLabel} (${formatNum(topZone.pMean, 2)} avg SPS) held the top zonal ranking ahead of ${secondZone.zoneLabel} (${formatNum(secondZone.pMean, 2)} avg SPS).`;
    } else if (isSpreadAngle) {
      title = `Regional Policing Spread (${dataRefPhrase}): ${topZone.zoneLabel} (${formatNum(topZone.pMean, 2)}) vs. ${jtiTopZone.zoneLabel} Threat Posture (${formatNum(jtiTopZone.sMean, 2)} Avg JTI)`;
      summary = `A ${zoneTopTwoGap}-point gap separates leading zone ${topZone.zoneLabel} from ${secondZone.zoneLabel} on ${dataRefPhrase}, while zonal JTI threat averages span ${formatNum(jtiLowZone.sMean, 2)} (${jtiLowZone.zoneLabel}) to ${formatNum(jtiTopZone.sMean, 2)} (${jtiTopZone.zoneLabel}).`;
      leadNarrative = `Comparing regional enforcement strength against collective threat exposure on ${dataRefPhrase}, ${topZone.zoneLabel} (${formatNum(topZone.pMean, 2)} avg SPS) holds a ${zoneTopTwoGap}-point edge over ${secondZone.zoneLabel} (${formatNum(secondZone.pMean, 2)} avg SPS), while ${jtiTopZone.zoneLabel} registers the highest zonal ${secLabel} average at ${formatNum(jtiTopZone.sMean, 2)} JTI.`;
    } else if (isFloorAngle) {
      title = `6-Zone Policing Gap (${dataRefPhrase}): ${topZone.zoneLabel} (${formatNum(topZone.pMean, 2)}) Outpaces ${lowZone.zoneLabel} (${formatNum(lowZone.pMean, 2)}) by ${zoneSpread} Avg SPS`;
      summary = `A ${zoneSpread}-point average SPS gap separates top geopolitical zone ${topZone.zoneLabel} (${formatNum(topZone.pMean, 2)}) from lower-tier ${lowZone.zoneLabel} (${formatNum(lowZone.pMean, 2)}) across Nigeria's 37 commands on ${dataRefPhrase}.`;
      leadNarrative = `Collective scoring on ${dataRefPhrase} reveals a ${zoneSpread}-point operational divide between Nigeria's top geopolitical zone, ${topZone.zoneLabel} (${formatNum(topZone.pMean, 2)} avg SPS), and baseline zone ${lowZone.zoneLabel} (${formatNum(lowZone.pMean, 2)} avg SPS) across all 37 state and FCT commands.`;
    } else {
      title = `6-Zone Policing Assessment (${dataRefPhrase}): ${topZone.zoneLabel} Leads at ${formatNum(topZone.pMean, 2)} Avg SPS Ahead of ${secondZone.zoneLabel}`;
      summary = `${topZone.zoneLabel} (${formatNum(topZone.pMean, 2)} avg SPS) tops all six geopolitical zones on ${dataRefPhrase} ahead of ${secondZone.zoneLabel} (${formatNum(secondZone.pMean, 2)}), with ${risingZoneCount}/6 zones posting net positive daily shifts.`;
      leadNarrative = `Regional aggregation on ${dataRefPhrase} places ${topZone.zoneLabel} (${topZone.zone}) at the top of Nigeria's six geopolitical zones with a ${formatNum(topZone.pMean, 2)} average SPS (${formatDelta(topZone.dMean, 2)} zonal shift), followed by ${secondZone.zoneLabel} (${formatNum(secondZone.pMean, 2)} avg SPS) and ${thirdZone.zoneLabel} (${formatNum(thirdZone.pMean, 2)} avg SPS) across all 37 tracked commands.`;
    }

    const zSummary = zonesBySps
      .map((z) => `${z.zone} (${formatNum(z.pMean, 2)} avg SPS, ${formatDelta(z.dMean, 2)} Δ)`)
      .join(", ");

    // Main Domain body: Collective 6-zone synthesis FIRST, individual commands strictly as supporting anchors
    storyBody = [
      `Across Nigeria's six geopolitical zones on ${dataRefPhrase}, mean ${metricLabel} standings ranked ${zSummary}, creating a ${zoneSpread}-point spread between ${topZone.zone} and ${lowZone.zone}.`,
      `In collective daily momentum, ${moverZone.zoneLabel} (${moverZone.zone}) recorded the widest average regional shift at ${formatDelta(moverZone.dMean, 2)} SPS across its ${moverZone.count} commands, while zonal ${secLabel} averages held between ${formatNum(jtiLowZone.sMean, 2)} JTI (${jtiLowZone.zoneLabel}) and ${formatNum(jtiTopZone.sMean, 2)} JTI (${jtiTopZone.zoneLabel}).`,
      `Individual command leaders anchoring the top of the table include ${topEntity} (${topScoreFmt} SPS) and ${leadMover.entity} (${moverDelta} daily shift). Inspect the full 37-jurisdiction individual command ledger on <a href="${POLICING_SUBDOMAIN_URL}/">Diploman Policing Intel</a>.`
    ];
  }

  const featuredCpProfile = resolveCommissionerProfile(featuredState, registryMap);

  return {
    state: featuredState,
    commissioner: featuredCpProfile.executive,
    effectiveDataDate,
    weekendCarryoverFromFriday: isCarryover,
    title,
    summary,
    leadNarrative,
    storyBody,
    labels: [
      "News Report",
      "Diploman Times",
      verticalTag,
      "Macro Synthesis",
      isWeekend ? "Weekend Rollup" : "Zonal Assessment",
      `Angle ${angleId}`
    ],
    featuredImage: {
      src: featuredCpProfile.src,
      alt: featuredCpProfile.alt,
      aria_label: featuredCpProfile.aria_label,
      target_url: DIPLOMAN_TIMES_URL
    }
  };
}

function isSameVerticalAndDate(item, slotId, runDate, vertical, expectedType = "") {
  if (!item) return false;
  const sameVertical = String(item.vertical || "").toLowerCase() === vertical;
  const sameType = !expectedType || !item.type || String(item.type).toLowerCase() === expectedType;
  const sameDate =
    item.id === slotId ||
    String(item.id || "").startsWith(`${slotId}-`) ||
    item.run_date_utc === runDate ||
    item.published_utc_date === runDate;
  return sameVertical && sameType && sameDate;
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
  const runDow = getUtcDow(runDate);
  const isWeekendRollupDay = runDow === 0 || runDow === 6;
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
      isSameVerticalAndDate(item, subDailySlotId, runDate, activeVertical, "subdomain_dispatch") &&
      item.published === true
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
      target_portal: "subdomain",
      vertical: activeVertical,
      state: subDraft.state,
      commissioner: subDraft.commissioner,
      source_domain: POLICING_SUBDOMAIN_URL,
      angle_id: angleId,
      ...(selection.policing_context ? { policing_context: selection.policing_context } : {}),
      weekend_rollup_context: isWeekendRollupDay ? (selection.weekend_rollup_context || null) : null,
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

    const filteredSubList = existingSubList.filter(
      (item) =>
        !(
          isSameVerticalAndDate(item, subDailySlotId, runDate, activeVertical, "subdomain_dispatch") &&
          !item.published
        )
    );

    writeSubdomainQueue([...filteredSubList, subdomainEntry]);
  }

  // --- 2. Queue Main Hub Brief (www.diplomantimes.com) ---
  const alreadyPublishedForDate = existingList.find(
    (item) =>
      isSameVerticalAndDate(item, dailySlotId, runDate, activeVertical, "scored_brief") &&
      item.published === true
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
    target_portal: "main",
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
    weekend_rollup_context: isWeekendRollupDay ? (selection.weekend_rollup_context || null) : null,
    title: draft.title,
    summary: draft.summary,
    social_excerpt: socialExcerpt,
    labels: draft.labels,
    featured_image: draft.featuredImage,
    lead_narrative: draft.leadNarrative,
    story_body: draft.storyBody
  };

  assertNoScopeLeak(entry);

  const filteredList = existingList.filter(
    (item) =>
      !(
        isSameVerticalAndDate(item, dailySlotId, runDate, activeVertical, "scored_brief") &&
        !item.published
      )
  );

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
  getItemPortalScope,
  isSameVerticalAndDate,
  computeZoneStats,
  buildRegionalMeanBullet,
  resolveCommissionerName,
  resolveCommissionerProfile,
  loadCommissionersRegistry,
  assertNoScopeLeak
};
