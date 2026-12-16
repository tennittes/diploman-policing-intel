// scripts/select_angle.js — Selects Policing Intel Angle From 31-Angle Matrix With 7-Day Cadence
const fs = require("fs");
const path = require("path");
const { resolveContractPath } = require("./validate_inputs");

function loadJson(filePath, fallback) {
  if (!filePath || !fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function saveJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function parseUtcDate(dateStr) {
  const clean = String(dateStr || "").slice(0, 10);
  const d = new Date(`${clean}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function shiftUtcDays(dateStr, deltaDays) {
  const d = parseUtcDate(dateStr);
  if (!d) return String(dateStr || "").slice(0, 10);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function getUtcDayOfWeek(dateStr) {
  const d = parseUtcDate(dateStr);
  return d ? d.getUTCDay() : 1; // 0=Sun, 1=Mon, ..., 5=Fri, 6=Sat
}

function resolvePolicingCadence(runDateUtc, metrics) {
  const dow = getUtcDayOfWeek(runDateUtc);
  const isFriday = dow === 5;
  const isSaturday = dow === 6;
  const isSunday = dow === 0;
  const isWeekend = isSaturday || isSunday;

  const fridayDate = isSaturday
    ? shiftUtcDays(runDateUtc, -1)
    : isSunday
      ? shiftUtcDays(runDateUtc, -2)
      : runDateUtc;

  const effectiveDataDate = isWeekend
    ? metrics.effective_data_date || fridayDate
    : metrics.run_date_utc || runDateUtc;

  const mode =
    metrics.cadence_mode ||
    (isSaturday
      ? "weekend_weekly_summary"
      : isSunday
        ? "weekend_monthly_cumulative"
        : isFriday
          ? "friday_rollover_anchor"
          : "weekday_active");

  return {
    mode,
    effective_data_date: effectiveDataDate,
    friday_anchor_date: fridayDate,
    iso_week: metrics.iso_week || null,
    week_number: metrics.week_number || null,
    month_key: metrics.month_key || fridayDate.slice(0, 7),
    is_friday_rollover: isFriday,
    weekend_carryover_from_friday: isWeekend,
    is_weekend: isWeekend,
    is_saturday: isSaturday,
    is_sunday: isSunday
  };
}

function evaluateCondition(cond, m) {
  if (!cond || typeof cond !== "object") return true;

  for (const [key, expected] of Object.entries(cond)) {
    if (key === "maxPositiveDelta_gte") {
      if (Number(m.maxPositiveDelta || 0) < Number(expected)) return false;
    } else if (key === "maxNegativeDelta_lte") {
      if (Number(m.maxNegativeDelta || 0) > Number(expected)) return false;
    } else if (key === "flatTopWatchCount_gte") {
      if (Number(m.flatTopWatchCount || 0) < Number(expected)) return false;
    } else if (key === "creepStreakDays_gte") {
      if (Number(m.creepStreakDays || 0) < Number(expected)) return false;
    } else if (key === "maxZoneClusterCount_gte") {
      if (Number(m.maxZoneClusterCount || 0) < Number(expected)) return false;
    } else if (key === "leaderStreakRuns_gte") {
      if (Number(m.leaderStreakRuns || 0) < Number(expected)) return false;
    } else {
      if (Boolean(m[key]) !== Boolean(expected)) return false;
    }
  }
  return true;
}

function getAngleRole(angle) {
  const numId = parseInt(String(angle.id || ""), 10);
  if (angle.role) return String(angle.role);
  if (numId === 23) return "friday_anchor";
  if (numId >= 26 && numId <= 28) return "saturday_deep_dive";
  if (numId >= 29 && numId <= 31) return "sunday_synthesis";
  return "standard";
}

function isWeekendOnlyAngle(angle) {
  const numId = parseInt(String(angle.id || ""), 10);
  const role = getAngleRole(angle);
  const family = String(angle.family || "").toLowerCase();
  const hasWeekendDays = Array.isArray(angle.weekend_days) && angle.weekend_days.length > 0;
  return (
    (numId >= 26 && numId <= 31) ||
    role === "saturday_deep_dive" ||
    role === "sunday_synthesis" ||
    family === "weekend_and_quiet_cycle_synthesis" ||
    Boolean(angle.weekend_slot) ||
    hasWeekendDays
  );
}

function isAngleEligibleForPolicing(angle, cadence) {
  const numId = parseInt(String(angle.id || ""), 10);
  const role = getAngleRole(angle);

  if (numId === 23 || role === "friday_anchor") {
    return cadence.is_friday_rollover;
  }
  if (isWeekendOnlyAngle(angle)) {
    if (!cadence.is_weekend) return false;
    if (cadence.is_saturday && Array.isArray(angle.weekend_days) && angle.weekend_days.length) {
      return angle.weekend_days.includes("saturday");
    }
    if (cadence.is_sunday && Array.isArray(angle.weekend_days) && angle.weekend_days.length) {
      return angle.weekend_days.includes("sunday");
    }
    return true;
  }
  return true;
}

function selectDailyAngle({ vertical, runDateUtc, anglesPath, metricsPath, historyPath, contractPath }) {
  const activeVertical = vertical || "policingintel";
  const contract = loadJson(contractPath, { domain: "https://www.diplomantimes.com/" });
  const anglesDoc = loadJson(anglesPath, { angles: [] });
  const allAngles = Array.isArray(anglesDoc.angles) ? anglesDoc.angles : [];
  const metrics = loadJson(metricsPath, {});
  const historyDoc = loadJson(historyPath, { entries: [] });
  const historyEntries = Array.isArray(historyDoc.entries) ? historyDoc.entries : [];

  const cadence = resolvePolicingCadence(runDateUtc, metrics);
  const priorEntries = historyEntries.filter(
    (e) => !(e.run_date_utc === runDateUtc && e.vertical === activeVertical)
  );

  // Cooldown across 31 angles + weekend family separation (Fri -> Sat -> Sun)
  const recentIds = new Set(priorEntries.slice(-25).map((e) => String(e.angle_id)));
  const recentFamilies = new Set(priorEntries.slice(-2).map((e) => e.family).filter(Boolean));
  const lastEntry = priorEntries.length ? priorEntries[priorEntries.length - 1] : null;
  const lastOpeningClass = lastEntry ? lastEntry.opening_class : null;

  const blockedFamilies = new Set(recentFamilies);
  if (cadence.is_weekend) {
    priorEntries.slice(-3).forEach((e) => {
      if (e.family) blockedFamilies.add(e.family);
    });
  }

  const basePolicingAngles = allAngles.filter((a) => {
    const hasSyntax = a.syntax && typeof a.syntax === "object" && Boolean(a.syntax[activeVertical]);
    const hasVerticalArray = Array.isArray(a.verticals) && a.verticals.includes(activeVertical);
    return hasSyntax || hasVerticalArray;
  });

  if (basePolicingAngles.length === 0) {
    throw new Error(`No angles configured for vertical "${activeVertical}" in ${anglesPath}`);
  }

  let eligibleAngles = basePolicingAngles.filter((a) => isAngleEligibleForPolicing(a, cadence));
  if (eligibleAngles.length === 0) {
    eligibleAngles = basePolicingAngles.filter((a) => {
      const numId = parseInt(String(a.id || ""), 10);
      if (numId === 23 && !cadence.is_friday_rollover) return false;
      if (!cadence.is_weekend && isWeekendOnlyAngle(a)) return false;
      return true;
    });
  }
  if (eligibleAngles.length === 0) {
    eligibleAngles = basePolicingAngles;
  }

  let chosen = null;

  if (cadence.is_friday_rollover) {
    chosen = eligibleAngles.find((a) => String(a.id) === "23") || null;
  } else if (cadence.is_saturday) {
    const satPool = eligibleAngles.filter((a) => {
      const n = parseInt(String(a.id || ""), 10);
      return (n >= 26 && n <= 28) || a.weekend_slot === "saturday";
    });
    if (satPool.length > 0) eligibleAngles = satPool;
  } else if (cadence.is_sunday) {
    const sunPool = eligibleAngles.filter((a) => {
      const n = parseInt(String(a.id || ""), 10);
      return (n >= 29 && n <= 31) || a.weekend_slot === "sunday";
    });
    if (sunPool.length > 0) eligibleAngles = sunPool;
  }

  if (!chosen) {
    const tiers = [
      (a) =>
        !recentIds.has(String(a.id)) &&
        (!a.family || !blockedFamilies.has(a.family)) &&
        (!lastOpeningClass || a.opening_class !== lastOpeningClass) &&
        evaluateCondition(a.condition, metrics),
      (a) =>
        !recentIds.has(String(a.id)) &&
        (!a.family || !blockedFamilies.has(a.family)) &&
        evaluateCondition(a.condition, metrics),
      (a) => !recentIds.has(String(a.id)) && evaluateCondition(a.condition, metrics),
      (a) => !recentIds.has(String(a.id)),
      (a) => {
        const last7 = new Set(priorEntries.slice(-7).map((e) => String(e.angle_id)));
        return !last7.has(String(a.id));
      },
      () => true
    ];

    let candidates = [];
    for (const pred of tiers) {
      candidates = eligibleAngles.filter(pred);
      if (candidates.length > 0) break;
    }

    const seedStr = `${runDateUtc}:${cadence.effective_data_date}:${activeVertical}:${priorEntries.length}`;
    let hash = 0;
    for (let i = 0; i < seedStr.length; i++) {
      hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
    }
    chosen = candidates[hash % candidates.length];
  }

  const resolvedSkeleton =
    (chosen.syntax && chosen.syntax[activeVertical]) || chosen.headline_skeleton || "";

  const secondaryWatchList = Array.isArray(metrics.leaders && metrics.leaders.secondary_top_watch)
    ? metrics.leaders.secondary_top_watch
    : [];

  const rollups = metrics.weekend_rollups || {};
  const weeklySummary = rollups.weekly_summary || {};
  const monthlyCumulative = rollups.monthly_cumulative || {};

  const selection = {
    schema_version: "2.1.0",
    angle_bank_size: 31,
    run_date_utc: runDateUtc,
    effective_data_date: cadence.effective_data_date,
    friday_anchor_date: cadence.friday_anchor_date,
    iso_week: cadence.iso_week,
    week_number: cadence.week_number,
    month_key: cadence.month_key,
    cadence_mode: cadence.mode,
    vertical: activeVertical,
    domain: contract.domain || "https://www.diplomantimes.com/",
    is_friday_rollover: cadence.is_friday_rollover,
    weekend_carryover_from_friday: cadence.weekend_carryover_from_friday,
    is_weekend: cadence.is_weekend,
    is_saturday: cadence.is_saturday,
    is_sunday: cadence.is_sunday,
    selected_angle_id: String(chosen.id),
    angle_name: chosen.name || "",
    family: chosen.family || "general",
    role: getAngleRole(chosen),
    opening_class: chosen.opening_class || "entity_first",
    headline_skeleton: resolvedSkeleton,
    lede_rule: chosen.lede_rule || "",
    policing_context: {
      jurisdiction_count: Number(metrics.jurisdiction_count || 37),
      top_command: metrics.top_primary_entity || null,
      top_sps: Number(metrics.top_primary_score || 0),
      max_positive_delta: Number(metrics.maxPositiveDelta || 0),
      max_negative_delta: Number(metrics.maxNegativeDelta || 0),
      flat_top_watch_count: Number(metrics.flatTopWatchCount || 0),
      threat_watch_count: secondaryWatchList.length
    },
    weekend_rollup_context: {
      weekly_tracked_days: Number(weeklySummary.tracked_days || 0),
      weekly_top_command:
        (weeklySummary.top3 && weeklySummary.top3[0] && weeklySummary.top3[0].entity) || null,
      weekly_top_mean_sps:
        (weeklySummary.top3 && weeklySummary.top3[0] && weeklySummary.top3[0].weekly_mean_primary) || null,
      monthly_tracked_days: Number(monthlyCumulative.tracked_days || 0),
      monthly_top_command:
        (monthlyCumulative.top3 && monthlyCumulative.top3[0] && monthlyCumulative.top3[0].entity) || null,
      monthly_top_cumulative_sps:
        (monthlyCumulative.top3 && monthlyCumulative.top3[0] && monthlyCumulative.top3[0].mtd_cumulative_primary) ||
        null
    },
    excluded_recent_ids: Array.from(recentIds),
    excluded_recent_families: Array.from(blockedFamilies)
  };

  const nextEntries = priorEntries
    .concat({
      run_date_utc: runDateUtc,
      effective_data_date: cadence.effective_data_date,
      vertical: activeVertical,
      angle_id: String(chosen.id),
      angle_name: chosen.name || "",
      family: chosen.family || "general",
      opening_class: chosen.opening_class || "entity_first"
    })
    .slice(-45);

  return {
    selection,
    updatedHistory: {
      schema_version: "2.1.0",
      vertical: activeVertical,
      entries: nextEntries
    }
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
    const runDateUtc = getArg("--date", new Date().toISOString().slice(0, 10));
    const defaultAnglesFile = fs.existsSync(path.join("config", "angles-31-master.json"))
      ? path.join("config", "angles-31-master.json")
      : path.join("config", "angles-25-master.json");
    const anglesPath = getArg("--angles", defaultAnglesFile);
    const metricsPath = getArg("--metrics", path.join("state", vertical, "daily_metrics_summary.json"));
    const historyPath = getArg("--history", path.join("state", vertical, "angle_history.json"));
    const outPath = getArg("--out", path.join("state", vertical, "latest_selection.json"));
    const contractPath = resolveContractPath(vertical, getArg("--contract", ""));

    const { selection, updatedHistory } = selectDailyAngle({
      vertical,
      runDateUtc,
      anglesPath,
      metricsPath,
      historyPath,
      contractPath
    });

    saveJson(outPath, selection);
    saveJson(historyPath, updatedHistory);

    console.log(JSON.stringify(selection, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ status: "ERROR", message: err.message }, null, 2));
    process.exit(1);
  }
}

module.exports = { selectDailyAngle, resolvePolicingCadence };
