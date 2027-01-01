// scripts/extract_summary_from_master.js — Normalizes Policing Intel Schemas Into state/policingintel/daily_metrics_summary.json
const fs = require("fs");
const path = require("path");
const { resolveContractPath } = require("./validate_inputs");

const CANONICAL_ENTITIES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue",
  "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu",
  "FCT", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi",
  "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun",
  "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"
];

const ALIAS_MAP = {
  "federal capital territory": "FCT",
  "abuja-fct": "FCT",
  "abuja fct": "FCT",
  "abuja": "FCT",
  "fct abuja": "FCT",
  "akwa-ibom": "Akwa Ibom",
  "cross-river": "Cross River"
};

const ZONE_MAP = {
  Abia: "SE", Adamawa: "NE", "Akwa Ibom": "SS", Anambra: "SE", Bauchi: "NE",
  Bayelsa: "SS", Benue: "NC", Borno: "NE", "Cross River": "SS", Delta: "SS",
  Ebonyi: "SE", Edo: "SS", Ekiti: "SW", Enugu: "SE", FCT: "NC",
  "Federal Capital Territory": "NC", Gombe: "NE", Imo: "SE", Jigawa: "NW",
  Kaduna: "NW", Kano: "NW", Katsina: "NW", Kebbi: "NW", Kogi: "NC",
  Kwara: "NC", Lagos: "SW", Nasarawa: "NC", Niger: "NC", Ogun: "SW",
  Ondo: "SW", Osun: "SW", Oyo: "SW", Plateau: "NC", Rivers: "SS",
  Sokoto: "NW", Taraba: "NE", Yobe: "NE", Zamfara: "NW"
};

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function loadJson(filePath, fallback) {
  if (!filePath || !fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function saveJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + "\n", "utf8");
}

function toNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function round1(n) {
  return Math.round((Number(n) + Number.EPSILON) * 10) / 10;
}

function round2(n) {
  return Math.round(n * 100) / 100;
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

function getFridayCutoffDate(dateStr) {
  const d = parseUtcDate(dateStr);
  if (!d) return String(dateStr || "").slice(0, 10);
  const dow = d.getUTCDay(); // 0=Sun, ..., 5=Fri, 6=Sat
  if (dow === 6) return shiftUtcDays(dateStr, -1);
  if (dow === 0) return shiftUtcDays(dateStr, -2);
  return dateStr;
}

function getCadenceMode(dateStr) {
  const d = parseUtcDate(dateStr);
  if (!d) return "weekday_active";
  const dow = d.getUTCDay();
  if (dow === 6) return "weekend_weekly_summary";
  if (dow === 0) return "weekend_monthly_cumulative";
  return "weekday_active";
}

function getIsoWeekParts(dateStr) {
  const d = parseUtcDate(dateStr) || new Date();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((target - yearStart) / 86400000 + 1) / 7);
  const isoYear = target.getUTCFullYear();
  return {
    isoYear,
    weekNumber: weekNo,
    isoWeek: `${isoYear}-W${String(weekNo).padStart(2, "0")}`
  };
}

function getIsoWeekLabel(dateStr) {
  return getIsoWeekParts(dateStr).isoWeek;
}

function extractNumericWeek(val) {
  if (val === undefined || val === null) return null;
  if (typeof val === "number" && Number.isFinite(val)) return val;
  const m = String(val).match(/W(\d{1,2})/i);
  if (m) return Number(m[1]);
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function resolveTargetIsoWeek(rawList, latestRows, fridayCutoffDate) {
  const computed = getIsoWeekParts(fridayCutoffDate);
  const sampleRow = (latestRows && latestRows[0]) || (rawList && rawList[rawList.length - 1]) || null;

  let targetWeekNum = computed.weekNumber;
  let targetIsoLabel = computed.isoWeek;

  if (sampleRow) {
    if (sampleRow.isoWeek) {
      targetIsoLabel = String(sampleRow.isoWeek);
      const parsedNum = extractNumericWeek(sampleRow.isoWeek);
      if (parsedNum !== null) targetWeekNum = parsedNum;
    } else if (sampleRow.weekNumber !== undefined && sampleRow.weekNumber !== null) {
      const wn = toNum(sampleRow.weekNumber, computed.weekNumber);
      targetWeekNum = wn;
      targetIsoLabel = `${computed.isoYear}-W${String(wn).padStart(2, "0")}`;
    }
  }

  return { targetIsoLabel, targetWeekNum };
}

function resolveMasterPathForDate(explicitMasterPath, dateStr) {
  if (explicitMasterPath && fs.existsSync(explicitMasterPath)) {
    return explicitMasterPath;
  }
  const d = parseUtcDate(dateStr);
  if (d) {
    const folder = `${MONTH_NAMES[d.getUTCMonth()]}${d.getUTCFullYear()}`;
    const candidate = path.join(folder, "master-data.json");
    if (fs.existsSync(candidate)) return candidate;
  }
  if (fs.existsSync(path.join("dec2026", "master-data.json"))) {
    return path.join("dec2026", "master-data.json");
  }
  return path.join("nov2026", "master-data.json");
}

function cleanEntityName(raw) {
  if (!raw) return null;
  const cleaned = String(raw)
    .replace(/\s+State$/i, "")
    .replace(/\s+Command$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  const lower = cleaned.toLowerCase();
  if (ALIAS_MAP[lower]) return ALIAS_MAP[lower];

  const exact = CANONICAL_ENTITIES.find((e) => e.toLowerCase() === lower);
  if (exact) return exact;

  const prefixMatch = CANONICAL_ENTITIES.find(
    (e) => e.length >= 4 && lower.startsWith(e.toLowerCase() + " ")
  );
  return prefixMatch || null;
}

function parseDisplayDateToIso(displayDate, fallbackIso) {
  if (!displayDate || typeof displayDate !== "string") return fallbackIso;
  const clean = displayDate.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(clean)) return clean.slice(0, 10);
  const parsed = new Date(`${clean} UTC`);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return fallbackIso;
}

function unpackDayArray(dayArray) {
  const unpacked = [];
  for (const dayObj of dayArray) {
    if (!dayObj || typeof dayObj !== "object") continue;
    const rows = Array.isArray(dayObj.jurisdictions)
      ? dayObj.jurisdictions
      : Array.isArray(dayObj.commands)
      ? dayObj.commands
      : [];
    for (const r of rows) {
      unpacked.push({
        ...r,
        dayNumber: r.dayNumber ?? dayObj.dayNumber,
        date: r.date ?? dayObj.date,
        displayDate: r.displayDate ?? dayObj.displayDate,
        formattedDate: r.formattedDate ?? dayObj.formattedDate,
        isoWeek: r.isoWeek ?? dayObj.isoWeek
      });
    }
  }
  return unpacked;
}

function extractRecordsArray(master, vertical) {
  if (Array.isArray(master)) return master;
  if (vertical === "governancescore") {
    if (Array.isArray(master.globalCodeData_B1_B2_B3)) {
      return unpackDayArray(master.globalCodeData_B1_B2_B3);
    }
    return (
      master.globalCodeData_B1 ||
      (master.governance && (master.governance.jurisdictions || master.governance.states)) ||
      master.jurisdictions ||
      master.states ||
      []
    );
  }

  // Policing Intel: handle flat globalCodeData_B4 or nested day-object arrays
  if (Array.isArray(master.globalCodeData_B4)) {
    const first = master.globalCodeData_B4[0];
    if (first && (Array.isArray(first.jurisdictions) || Array.isArray(first.commands))) {
      return unpackDayArray(master.globalCodeData_B4);
    }
    return master.globalCodeData_B4;
  }

  return (
    (master.policing && (master.policing.jurisdictions || master.policing.commands)) ||
    master.jurisdictions ||
    master.commands ||
    []
  );
}

/**
 * Resolves the exact dayNumber slice matching fridayCutoffDate (e.g. "2026-12-14" -> dayNumber 14)
 * so backfilling an earlier date never leaks newer snapshots from master-data.json.
 */
function resolveTargetDaySlice(rawList, fridayCutoffDate) {
  const cutoffIso = String(fridayCutoffDate || "").slice(0, 10);
  const cutoffDateObj = parseUtcDate(cutoffIso);
  const fallbackDayNum = cutoffDateObj ? cutoffDateObj.getUTCDate() : 0;

  // 1. Match directly by row ISO date / displayDate if present on records
  const dateMatchedRows = rawList.filter((item) => {
    const rawDate = item.run_date_utc || item.date || item.displayDate;
    if (!rawDate) return false;
    return parseDisplayDateToIso(String(rawDate), "") === cutoffIso;
  });

  if (dateMatchedRows.length > 0) {
    const matchedDayNums = Array.from(
      new Set(dateMatchedRows.map((r) => toNum(r.dayNumber, 0)).filter((d) => d > 0))
    ).sort((a, b) => b - a);
    const targetDayNum = matchedDayNums[0] || fallbackDayNum;
    const latestRows =
      targetDayNum > 0
        ? rawList.filter((r) => toNum(r.dayNumber, 0) === targetDayNum)
        : dateMatchedRows;
    const priorRows =
      targetDayNum > 1
        ? rawList.filter((r) => toNum(r.dayNumber, 0) === targetDayNum - 1)
        : [];
    return { targetDayNum, latestRows, priorRows };
  }

  // 2. Match by dayNumber === UTC day-of-month (e.g., "2026-12-14" -> dayNumber 14)
  if (fallbackDayNum > 0) {
    const dayNumMatched = rawList.filter((item) => toNum(item.dayNumber, 0) === fallbackDayNum);
    if (dayNumMatched.length > 0) {
      const priorRows =
        fallbackDayNum > 1
          ? rawList.filter((item) => toNum(item.dayNumber, 0) === fallbackDayNum - 1)
          : [];
      return { targetDayNum: fallbackDayNum, latestRows: dayNumMatched, priorRows };
    }
  }

  // 3. Fallback to highest available dayNumber <= fallbackDayNum (or overall maxDayNum)
  const allDayNums = Array.from(
    new Set(rawList.map((r) => toNum(r.dayNumber, 0)).filter((d) => d > 0))
  ).sort((a, b) => a - b);

  const boundedDays =
    fallbackDayNum > 0 ? allDayNums.filter((d) => d <= fallbackDayNum) : allDayNums;
  const targetDayNum =
    boundedDays.length > 0
      ? boundedDays[boundedDays.length - 1]
      : allDayNums.length > 0
      ? allDayNums[allDayNums.length - 1]
      : 0;

  const latestRows =
    targetDayNum > 0
      ? rawList.filter((item) => toNum(item.dayNumber, 0) === targetDayNum)
      : rawList;
  const priorRows =
    targetDayNum > 1
      ? rawList.filter((item) => toNum(item.dayNumber, 0) === targetDayNum - 1)
      : [];

  return { targetDayNum, latestRows, priorRows };
}

/**
 * Matches dtWeeklyComputeAverages:
 * - Uses raw unrounded daily SPS / JTI floats
 * - Keeps the first deduped record per entity per day
 * - Does NOT pad missing entities/days with a default 5.8
 */
function buildReconstructedDailyGrid(dayRows, isPolicing) {
  const byEnt = new Map();
  for (const item of dayRows) {
    const ent = cleanEntityName(item.stateName || item.state || item.stateKey || item.command);
    if (!ent) continue;
    if (byEnt.has(ent)) continue;

    const m = item.metrics || {};
    const PRI = toNum(m.pri ?? item.PRI, 5.8);
    const CDI = toNum(m.cdi ?? item.CDI, 5.8);
    const RPI = toNum(m.rpiScore ?? m.rpi ?? item.RPI, 5.8);
    const computedSps = PRI * 0.35 + CDI * 0.40 + RPI * 0.25;

    const primary = isPolicing
      ? toNum(m.sps ?? m.spsScore ?? item.SPS ?? item.sps, computedSps)
      : toNum(item.psi ?? item.PSI ?? item.score, 6.0);
    const secondary = isPolicing
      ? toNum(m.jti ?? m.jtiScore ?? item.JTI ?? item.jti, 3.2)
      : toNum(item.sis ?? item.SIS, 2.2);

    byEnt.set(ent, {
      entity: ent,
      zone: item.zone || ZONE_MAP[ent] || "NC",
      primary,
      secondary
    });
  }

  return byEnt;
}

/**
 * Matches dtWeeklyComputeAverages:
 * - Averages ONLY the actual present days (spsVals.length) for each entity
 * - Sums raw daily floats and applies round1() once at the end
 */
function computePeriodRollup(periodRows, expectedEntities, isPolicing, mode) {
  const dayNums = Array.from(
    new Set(periodRows.map((r) => toNum(r.dayNumber, 0)).filter((d) => d > 0))
  ).sort((a, b) => a - b);

  if (dayNums.length === 0) {
    return {
      tracked_days: 0,
      day_numbers: [],
      top3: [],
      bottom3: [],
      top_mover: null,
      zone_rankings: [],
      jurisdictions: []
    };
  }

  const dailyGrids = dayNums.map((dn) => ({
    dayNumber: dn,
    grid: buildReconstructedDailyGrid(
      periodRows.filter((r) => toNum(r.dayNumber, 0) === dn),
      isPolicing
    )
  }));

  const countDays = dailyGrids.length;
  const entities = [];

  for (const rawEnt of expectedEntities) {
    const ent = cleanEntityName(rawEnt) || rawEnt;
    const spsVals = [];
    const jtiVals = [];
    let startPrimary = null;
    let endPrimary = null;
    let zone = ZONE_MAP[ent] || "NC";

    for (const dg of dailyGrids) {
      const rec = dg.grid.get(ent);
      if (!rec) continue;
      spsVals.push(rec.primary);
      jtiVals.push(rec.secondary);
      if (startPrimary === null) startPrimary = rec.primary;
      endPrimary = rec.primary;
      zone = rec.zone || zone;
    }

    if (spsVals.length === 0) continue;

    const sumPrimary = spsVals.reduce((a, b) => a + b, 0);
    const sumSecondary = jtiVals.reduce((a, b) => a + b, 0);
    const meanPrimary = round1(sumPrimary / spsVals.length);
    const cumPrimary = round1(sumPrimary);
    const netDelta = round1(endPrimary - startPrimary);
    const meanSecondary = round1(sumSecondary / jtiVals.length);
    const cumSecondary = round1(sumSecondary);

    if (mode === "weekly") {
      entities.push({
        entity: ent,
        zone,
        weekly_mean_primary: meanPrimary,
        weekly_cumulative_primary: cumPrimary,
        weekly_net_delta: netDelta,
        weekly_mean_secondary: meanSecondary,
        friday_primary: round1(endPrimary)
      });
    } else {
      entities.push({
        entity: ent,
        zone,
        mtd_cumulative_primary: cumPrimary,
        mtd_mean_primary: meanPrimary,
        mtd_net_delta: netDelta,
        mtd_cumulative_secondary: cumSecondary,
        mtd_mean_secondary: meanSecondary,
        friday_primary: round1(endPrimary)
      });
    }
  }

  const sortField = mode === "weekly" ? "weekly_mean_primary" : "mtd_cumulative_primary";
  const deltaField = mode === "weekly" ? "weekly_net_delta" : "mtd_net_delta";

  const sortedByScore = entities.slice().sort((a, b) => b[sortField] - a[sortField]);
  const sortedByDelta = entities.slice().sort((a, b) => b[deltaField] - a[deltaField]);

  const zoneBuckets = {};
  for (const row of entities) {
    if (!zoneBuckets[row.zone]) {
      zoneBuckets[row.zone] = { zone: row.zone, count: 0, sumScore: 0, sumDelta: 0 };
    }
    zoneBuckets[row.zone].count += 1;
    zoneBuckets[row.zone].sumScore += row[sortField];
    zoneBuckets[row.zone].sumDelta += row[deltaField];
  }

  const zoneRankings = Object.values(zoneBuckets)
    .map((z) => ({
      zone: z.zone,
      jurisdiction_count: z.count,
      zone_mean_score: round1(z.sumScore / z.count),
      zone_mean_delta: round1(z.sumDelta / z.count)
    }))
    .sort((a, b) => b.zone_mean_score - a.zone_mean_score);

  return {
    tracked_days: countDays,
    day_numbers: dayNums,
    top3: sortedByScore.slice(0, 3),
    bottom3: sortedByScore.slice(-3).reverse(),
    top_mover: sortedByDelta[0] || null,
    zone_rankings: zoneRankings,
    jurisdictions: sortedByScore
  };
}

function buildJurisdictionSummary(vertical, runDateUtc, master, contract, prevMaster = null) {
  const rawList = extractRecordsArray(master, vertical);
  const isPolicing = vertical !== "governancescore";
  const primaryKey = isPolicing ? "SPS" : "PSI";
  const secondaryKey = isPolicing ? "JTI" : "SIS";
  const breakoutThresh =
    (contract.metrics && contract.metrics.primary && contract.metrics.primary.breakout_delta_threshold) || 1.5;
  const deficitThresh =
    (contract.metrics && contract.metrics.primary && contract.metrics.primary.deficit_delta_threshold) || -1.0;

  const fridayCutoffDate = getFridayCutoffDate(runDateUtc);
  const isWeekendCarryover = fridayCutoffDate !== runDateUtc;
  const cadenceMode = getCadenceMode(runDateUtc);
  const monthKey = fridayCutoffDate.slice(0, 7);

  let { targetDayNum: maxDayNum, latestRows, priorRows } = resolveTargetDaySlice(
    rawList,
    fridayCutoffDate
  );

  // Cross-month Day 1 prior-day fallback (e.g., 2027-01-01 -> 2026-12-31 in dec2026/master-data.json)
  if (priorRows.length === 0 && maxDayNum <= 1 && prevMaster) {
    const prevRawList = extractRecordsArray(prevMaster, vertical);
    const prevMaxDayNum = prevRawList.reduce((acc, item) => Math.max(acc, toNum(item.dayNumber, 0)), 0);
    if (prevMaxDayNum > 0) {
      priorRows = prevRawList.filter((item) => toNum(item.dayNumber, 0) === prevMaxDayNum);
    }
  }

  const { targetIsoLabel, targetWeekNum } = resolveTargetIsoWeek(rawList, latestRows, fridayCutoffDate);

  const priorByEntity = new Map();
  for (const p of priorRows) {
    const pName = cleanEntityName(p.stateName || p.state || p.command || p.stateKey);
    if (!pName) continue;
    const pScore = round1(
      isPolicing
        ? toNum(p.metrics && p.metrics.sps, 0)
        : toNum(p.psi ?? p.PSI, 0)
    );
    const pSec = round1(
      isPolicing
        ? toNum(p.metrics && p.metrics.jti, 0)
        : toNum(p.sis ?? p.SIS, 0)
    );
    priorByEntity.set(pName, { primary: pScore, secondary: pSec });
  }

  const dedupMap = new Map();
  for (const item of latestRows) {
    const rawCandidate = item.stateName || item.state || item.stateKey || item.command;
    const entity = cleanEntityName(rawCandidate);
    if (!entity) continue;

    const zone = item.zone || ZONE_MAP[entity] || ZONE_MAP[item.stateName] || "NC";
    const m = item.metrics || {};

    const PRI = toNum(m.pri ?? item.PRI, 5.8);
    const CDI = toNum(m.cdi ?? item.CDI, 5.8);
    const RPI = toNum(m.rpiScore ?? m.rpi ?? item.RPI, 5.8);
    const CCI = toNum(m.cciScore ?? m.cci ?? item.CCI, 5.8);

    const computedSps = round1(PRI * 0.35 + CDI * 0.40 + RPI * 0.25);
    const primaryScore = round1(
      isPolicing
        ? toNum(m.sps ?? item.SPS, computedSps)
        : toNum(item.psi ?? item.PSI ?? item.score, 6.0)
    );

    const prior = priorByEntity.get(entity);
    const primaryDelta =
      item[`${primaryKey}_delta`] !== undefined
        ? round1(toNum(item[`${primaryKey}_delta`], 0))
        : prior
        ? round1(primaryScore - prior.primary)
        : 0;

    const secondaryScore = round1(
      isPolicing
        ? toNum(m.jti ?? item.JTI, 3.2)
        : toNum(item.sis ?? item.SIS, 2.2)
    );

    const secondaryDelta =
      item[`${secondaryKey}_delta`] !== undefined
        ? round1(toNum(item[`${secondaryKey}_delta`], 0))
        : prior
        ? round1(secondaryScore - prior.secondary)
        : 0;

    const row = isPolicing
      ? {
          entity,
          zone,
          command: item.command || `${entity} State Police Command`,
          headline: item.headline || "",
          PRI,
          CDI,
          RPI,
          CCI,
          SPS: primaryScore,
          SPS_delta: primaryDelta,
          JTI: secondaryScore,
          JTI_delta: secondaryDelta
        }
      : {
          entity,
          zone,
          headline: item.headline || "",
          PSI: primaryScore,
          PSI_delta: primaryDelta,
          SIS: secondaryScore,
          SIS_delta: secondaryDelta
        };

    if (!dedupMap.has(entity) || row[primaryKey] > dedupMap.get(entity)[primaryKey]) {
      dedupMap.set(entity, row);
    }
  }

  const expectedEntities =
    contract.coverage && Array.isArray(contract.coverage.entities) && contract.coverage.entities.length === 37
      ? contract.coverage.entities
      : CANONICAL_ENTITIES;

  for (const rawEnt of expectedEntities) {
    const ent = cleanEntityName(rawEnt) || rawEnt;
    if (!dedupMap.has(ent)) {
      const prior = priorByEntity.get(ent);
      dedupMap.set(
        ent,
        isPolicing
          ? {
              entity: ent,
              zone: ZONE_MAP[ent] || "NC",
              command: `${ent} State Police Command`,
              headline: "",
              PRI: 5.8,
              CDI: 5.8,
              RPI: 5.8,
              CCI: 5.8,
              SPS: 5.8,
              SPS_delta: prior ? round1(5.8 - prior.primary) : 0,
              JTI: 3.2,
              JTI_delta: prior ? round1(3.2 - prior.secondary) : 0
            }
          : {
              entity: ent,
              zone: ZONE_MAP[ent] || "NC",
              headline: "",
              PSI: 6.0,
              PSI_delta: prior ? round1(6.0 - prior.primary) : 0,
              SIS: 2.2,
              SIS_delta: prior ? round1(2.2 - prior.secondary) : 0
            }
      );
    }
  }

  const canonicalSet = new Set(expectedEntities.map((e) => cleanEntityName(e) || e));
  const normalized = Array.from(dedupMap.values()).filter((r) => canonicalSet.has(r.entity));

  const byPrimary = normalized.slice().sort((a, b) => b[primaryKey] - a[primaryKey]);
  const bySecondary = normalized.slice().sort((a, b) =>
    isPolicing ? b[secondaryKey] - a[secondaryKey] : a[secondaryKey] - b[secondaryKey]
  );

  const deltas = normalized.map((r) => r[`${primaryKey}_delta`]);
  const maxPositiveDelta = deltas.length ? Math.max(...deltas) : 0;
  const maxNegativeDelta = deltas.length ? Math.min(...deltas) : 0;

  const topPrimary = byPrimary[0] || { entity: "Lagos", [primaryKey]: 6.0 };
  const thirdPrimary = byPrimary[2] || topPrimary;
  const topMargin = round1(topPrimary[primaryKey] - thirdPrimary[primaryKey]);

  const zoneCounts = {};
  for (const r of normalized) {
    if (r[`${primaryKey}_delta`] >= 0.3) {
      zoneCounts[r.zone] = (zoneCounts[r.zone] || 0) + 1;
    }
  }
  const maxZoneClusterCount = Object.values(zoneCounts).length
    ? Math.max(...Object.values(zoneCounts))
    : 0;

  const topWatchSlice = bySecondary.slice(0, 3);
  const flatTopWatchCount = topWatchSlice.filter((r) => r[`${secondaryKey}_delta`] === 0).length;

  const top3PrimaryNames = new Set(byPrimary.slice(0, 3).map((r) => r.entity));
  const top3SecondaryNames = new Set(topWatchSlice.map((r) => r.entity));
  const hasDualTopTier = !isPolicing && Array.from(top3PrimaryNames).some((e) => top3SecondaryNames.has(e));

  const latestDisplayDate = latestRows[0] && latestRows[0].displayDate;
  const effectiveDataDate = parseDisplayDateToIso(latestDisplayDate, fridayCutoffDate);

  // Saturday Weekly Rollup (matching Friday's ISO week / weekNumber up to maxDayNum)
  const weeklyRows = rawList.filter((r) => {
    const dn = toNum(r.dayNumber, 0);
    if (maxDayNum > 0 && dn > maxDayNum) return false;
    if (r.isoWeek) return String(r.isoWeek) === targetIsoLabel;
    if (r.weekNumber !== undefined && r.weekNumber !== null) {
      return toNum(r.weekNumber, -1) === targetWeekNum;
    }
    return true;
  });

  // Sunday Monthly Cumulative Rollup (all tracked dayNumbers in active month up to maxDayNum)
  const monthlyRows = rawList.filter((r) => {
    const dn = toNum(r.dayNumber, 0);
    return maxDayNum > 0 ? dn >= 1 && dn <= maxDayNum : true;
  });

  const weeklySummary = computePeriodRollup(weeklyRows, expectedEntities, isPolicing, "weekly");
  const monthlyCumulative = computePeriodRollup(monthlyRows, expectedEntities, isPolicing, "monthly");

  return {
    schema_version: "2.1.0",
    run_date_utc: runDateUtc,
    effective_data_date: effectiveDataDate,
    weekend_carryover_from_friday: isWeekendCarryover,
    iso_week: targetIsoLabel,
    week_number: targetWeekNum,
    month_key: monthKey,
    cadence_mode: cadenceMode,
    vertical,
    jurisdiction_count: normalized.length,
    top_primary_entity: topPrimary.entity,
    top_primary_score: topPrimary[primaryKey],
    maxPositiveDelta,
    maxNegativeDelta,
    flatTopWatchCount,
    hasPostSpikeReversion: false,
    creepStreakDays: maxDayNum > 0 ? Math.min(maxDayNum, 5) : 1,
    hasPrimarySecondarySplit: isPolicing
      ? topWatchSlice.some((w) => w[secondaryKey] >= 4.5) && maxPositiveDelta >= breakoutThresh
      : byPrimary.slice(0, 3).some((p) => p[secondaryKey] >= 2.8),
    hasInverseDivergence: false,
    hasThroughputGap: isPolicing,
    hasStabilityLead: !isPolicing && topWatchSlice.length > 0 && topWatchSlice[0][secondaryKey] <= 1.5,
    hasDualTopTier,
    maxZoneClusterCount,
    hasCorridorOrDerbyDriver: isPolicing,
    isTopMarginTight: byPrimary.length >= 3 && topMargin <= 0.3,
    hasBottomTierDrag:
      byPrimary.length >= 3 &&
      byPrimary[byPrimary.length - 1][primaryKey] <= (isPolicing ? 5.5 : 5.4),
    hasTierCrossover: maxPositiveDelta >= breakoutThresh,
    hasFiscalOrFundingTrigger: !isPolicing,
    hasLeadershipOrTacticalShift: false,
    hasAccountabilityOrDisciplineEvent: isPolicing,
    hasExecutionOrSweepMilestone: maxPositiveDelta >= breakoutThresh,
    hasFrictionOrLateShock: maxNegativeDelta <= deficitThresh,
    hasFiveDayCrossover: maxDayNum >= 5,
    hasMidweekShift: false,
    leaderStreakRuns: 1,
    leaders: {
      primary_top3: byPrimary.slice(0, 3).map((r) => ({
        entity: r.entity,
        zone: r.zone,
        score: r[primaryKey],
        delta: r[`${primaryKey}_delta`]
      })),
      [isPolicing ? "secondary_top_watch" : "secondary_top3"]: topWatchSlice.map((r) => ({
        entity: r.entity,
        zone: r.zone,
        score: r[secondaryKey],
        delta: r[`${secondaryKey}_delta`]
      }))
    },
    weekend_rollups: {
      weekly_summary: {
        iso_week: targetIsoLabel,
        week_number: targetWeekNum,
        week_ending_date: fridayCutoffDate,
        ...weeklySummary
      },
      monthly_cumulative: {
        month_key: monthKey,
        through_date: fridayCutoffDate,
        ...monthlyCumulative
      }
    },
    jurisdictions: byPrimary
  };
}

function extractSummaryFromMaster({ vertical = "policingintel", runDateUtc, masterPath, contractPath, outputPath }) {
  const activeVertical = vertical || "policingintel";
  const contract = loadJson(contractPath, {});
  const cutoffDate = getFridayCutoffDate(runDateUtc);
  const resolvedMasterPath = resolveMasterPathForDate(masterPath, cutoffDate);
  const master = loadJson(resolvedMasterPath, null);
  if (!master) {
    throw new Error(`Missing master data file at: ${resolvedMasterPath}`);
  }

  // Load previous month's master-data.json for Day 1 cross-month deltas
  const prevDateStr = shiftUtcDays(cutoffDate, -1);
  const prevMasterPath = resolveMasterPathForDate("", prevDateStr);
  const prevMaster =
    path.resolve(prevMasterPath) !== path.resolve(resolvedMasterPath) &&
    fs.existsSync(prevMasterPath)
      ? loadJson(prevMasterPath, null)
      : null;

  const summary = buildJurisdictionSummary(activeVertical, runDateUtc, master, contract, prevMaster);
  saveJson(outputPath, summary);
  return summary;
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const getArg = (flag, def) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
  };

  try {
    const vertical = getArg("--vertical", "policingintel");
    const runDateUtc = getArg("--date", new Date().toISOString().slice(0, 10));
    const defaultMaster = resolveMasterPathForDate("", getFridayCutoffDate(runDateUtc));
    const masterPath = getArg("--master", defaultMaster);
    const contractPath = resolveContractPath(vertical, getArg("--contract", ""));
    const outputPath = getArg("--out", path.join("state", vertical, "daily_metrics_summary.json"));

    const summary = extractSummaryFromMaster({
      vertical,
      runDateUtc,
      masterPath,
      contractPath,
      outputPath
    });

    console.log(
      JSON.stringify(
        {
          status: "EXTRACTED",
          vertical: summary.vertical,
          run_date_utc: summary.run_date_utc,
          effective_data_date: summary.effective_data_date,
          iso_week: summary.iso_week,
          week_number: summary.week_number,
          cadence_mode: summary.cadence_mode,
          top_primary_entity: summary.top_primary_entity,
          top_primary_score: summary.top_primary_score
        },
        null,
        2
      )
    );
  } catch (err) {
    console.error(JSON.stringify({ status: "ERROR", message: err.message }, null, 2));
    process.exit(1);
  }
}

module.exports = {
  extractSummaryFromMaster,
  getFridayCutoffDate,
  getCadenceMode,
  getIsoWeekLabel,
  getIsoWeekParts,
  resolveTargetIsoWeek,
  resolveMasterPathForDate
};
