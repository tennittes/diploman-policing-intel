// scripts/queue_scored_brief.js — Generates Dynamic, Boilerplate-Free Policing Intel Briefs Into news-queue.json
const fs = require("fs");
const path = require("path");

const DIPLOMAN_TIMES_URL = "https://www.diplomantimes.com";

// WAT (UTC+1) target windows:
// footballtally:   06:00–08:00 WAT => 05:00–07:00 UTC (default publish_after: 06:00 UTC)
// policingintel:   12:00–14:00 WAT => 11:00–13:00 UTC (default publish_after: 12:00 UTC)
// governancescore: 16:00–18:00 WAT => 15:00–17:00 UTC (default publish_after: 16:00 UTC)
const VERTICAL_SCHEDULE_CONFIG = {
  footballtally: {
    prefix: "scored-ftb",
    publishAfterTimeUtc: "06:00:00.000Z",
    windowUtc: "05:00-07:00 UTC",
    windowWat: "06:00-08:00 WAT"
  },
  policingintel: {
    prefix: "scored-pol",
    publishAfterTimeUtc: "12:00:00.000Z",
    windowUtc: "11:00-13:00 UTC",
    windowWat: "12:00-14:00 WAT"
  },
  governancescore: {
    prefix: "scored-gov",
    publishAfterTimeUtc: "16:00:00.000Z",
    windowUtc: "15:00-17:00 UTC",
    windowWat: "16:00-18:00 WAT"
  }
};

const ZONE_BY_STATE = {
  "abia": "SE", "adamawa": "NE", "akwa ibom": "SS", "anambra": "SE",
  "bauchi": "NE", "bayelsa": "SS", "benue": "NC", "borno": "NE",
  "cross river": "SS", "delta": "SS", "ebonyi": "SE", "edo": "SS",
  "ekiti": "SW", "enugu": "SE", "fct": "NC", "abuja": "NC", "gombe": "NE",
  "imo": "SE", "jigawa": "NW", "kaduna": "NW", "kano": "NW",
  "katsina": "NW", "kebbi": "NW", "kogi": "NC", "kwara": "NC",
  "lagos": "SW", "nasarawa": "NC", "niger": "NC", "ogun": "SW",
  "ondo": "SW", "osun": "SW", "oyo": "SW", "plateau": "NC",
  "rivers": "SS", "sokoto": "NW", "taraba": "NE", "yobe": "NE",
  "zamfara": "NW"
};

const COMMISSIONERS_BY_COMMAND = {
  "abia": "Afolabi Wilfred Olutokunbo",
  "adamawa": "Dankombo Morris",
  "akwa ibom": "Baba Mohammed Azare",
  "anambra": "Nnanna Oji Ama",
  "bauchi": "Sani-Omolori Aliyu",
  "bayelsa": "Saka Adewale Ajao",
  "benue": "Cletus C.N. Nwadiogbu",
  "borno": "Naziru Abdulmajid",
  "cross river": "Ajo Geoffrey Ordue",
  "delta": "Samuel Erale Etaifo",
  "ebonyi": "Hope Urunwa Okafor",
  "edo": "Patrick Daaor",
  "ekiti": "Joseph Eribo",
  "enugu": "Fidelis Ndubuisi Ogarabe",
  "fct": "Miller Dantawaye",
  "gombe": "Umar Ahmed Chuso",
  "imo": "Audu Garba Bosso",
  "jigawa": "Tijani Murtala",
  "kaduna": "Rabiu Muhammad",
  "kano": "Ibrahim Adamu Bakori",
  "katsina": "Bello Shehu",
  "kebbi": "Umar Mohammed Hadejia",
  "kogi": "Naziru Bello Kankarofi",
  "kwara": "Ojo Adekimi",
  "lagos": "Tijani Olatunji Fatai",
  "nasarawa": "Shettima Jauro Mohammed",
  "niger": "Salisu Bello Fago",
  "ogun": "Lanre Ogunlowo",
  "ondo": "Johnson Ayo Babalola",
  "osun": "Ibrahim Zungura",
  "oyo": "Olugbenga Ayodeji Abimbola",
  "plateau": "Ayodeji Faniyan",
  "rivers": "Olugbenga A. Adepoju",
  "sokoto": "Ahmed Musa",
  "taraba": "Bretet Emmanuel Simon",
  "yobe": "Usman Jibrin",
  "zamfara": "Ahmad Muhammad Bello"
};

function resolveZone(row) {
  const rawZone = String(row.zone || row.geopolitical_zone || row.region || "").trim().toUpperCase();
  if (["SW", "SS", "SE", "NC", "NE", "NW"].includes(rawZone)) return rawZone;
  const st = String(row.entity || row.state || row.command || row.jurisdiction || "").trim().toLowerCase();
  return ZONE_BY_STATE[st] || "OTHER";
}

function resolveCommissionerName(commandState) {
  const key = String(commandState || "")
    .toLowerCase()
    .replace(/\b(state|command|police|force|of|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return COMMISSIONERS_BY_COMMAND[key] || `${commandState} Command`;
}

function buildRegionalMeanBullet(records, opts) {
  const buckets = {
    SW: { primary: [], secondary: [] },
    SS: { primary: [], secondary: [] },
    SE: { primary: [], secondary: [] },
    NC: { primary: [], secondary: [] },
    NE: { primary: [], secondary: [] },
    NW: { primary: [], secondary: [] }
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

    if (Number.isFinite(pVal)) buckets[z].primary.push(pVal);
    if (Number.isFinite(sVal)) buckets[z].secondary.push(sVal);
  }

  const zoneStats = Object.entries(buckets)
    .map(([zone, vals]) => {
      const pMean = vals.primary.length
        ? vals.primary.reduce((a, b) => a + b, 0) / vals.primary.length
        : 0;
      const sMean = vals.secondary.length
        ? vals.secondary.reduce((a, b) => a + b, 0) / vals.secondary.length
        : 0;
      return {
        zone,
        count: vals.primary.length || vals.secondary.length,
        pMean: Number(pMean.toFixed(2)),
        sMean: Number(sMean.toFixed(2))
      };
    })
    .filter((z) => z.count > 0);

  if (!zoneStats.length) {
    return `Subnational comparisons span all 37 ${opts.entityLabel} nationwide.`;
  }

  const byPrimary = [...zoneStats].sort((a, b) => b.pMean - a.pMean);
  const bySecondary = [...zoneStats].sort((a, b) => b.sMean - a.sMean);

  const rankedPrimaryStr = byPrimary
    .map((z) => `${z.zone} (${z.pMean.toFixed(2)} ${opts.primaryUnit})`)
    .join(", ");

  const topSecondary = bySecondary[0];
  const lowSecondary = bySecondary[bySecondary.length - 1];

  return `Regional mean ${opts.primaryUnit} averages rank ${rankedPrimaryStr}, while mean ${opts.secondaryUnit} ranges from ${topSecondary.zone} (${topSecondary.sMean.toFixed(2)} ${opts.secondaryUnit}) to ${lowSecondary.zone} (${lowSecondary.sMean.toFixed(2)} ${opts.secondaryUnit}) across all 37 ${opts.entityLabel}.`;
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
  if (!Number.isFinite(n)) return "0";
  if (n > 0) return `+${n}`;
  return `${n}`;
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

function getVerticalSchedule(vertical) {
  const key = String(vertical || "policingintel").toLowerCase();
  return (
    VERTICAL_SCHEDULE_CONFIG[key] || {
      prefix: `scored-${key || "pol"}`,
      publishAfterTimeUtc: "12:00:00.000Z",
      windowUtc: "11:00-13:00 UTC",
      windowWat: "12:00-14:00 WAT"
    }
  );
}

function resolveScheduleFields(runDateUtc, vertical, nowIso = new Date().toISOString()) {
  const todayUtc = nowIso.slice(0, 10);
  const targetDate = normalizeUtcDate(runDateUtc, todayUtc);
  const isDue = targetDate <= todayUtc;
  const sched = getVerticalSchedule(vertical);

  return {
    run_date_utc: targetDate,
    status: isDue ? "queued" : "scheduled_future",
    queued_at_utc: isDue ? nowIso : null,
    publish_after_utc: `${targetDate}T${sched.publishAfterTimeUtc}`,
    publish_window_utc: sched.windowUtc,
    publish_window_wat: sched.windowWat,
    prepared_at_utc: nowIso
  };
}

function promoteDueScheduledItems(items, nowIso = new Date().toISOString()) {
  const todayUtc = nowIso.slice(0, 10);
  return items.map((item) => {
    if (!item || item.published === true) return item;
    const itemRunDate = normalizeUtcDate(item.run_date_utc, todayUtc);
    const isDue = itemRunDate <= todayUtc;
    const sched = getVerticalSchedule(item.vertical);
    if (isDue && (item.status === "scheduled_future" || !item.queued_at_utc)) {
      return {
        ...item,
        status: "queued",
        queued_at_utc: nowIso,
        publish_after_utc: item.publish_after_utc || `${itemRunDate}T${sched.publishAfterTimeUtc}`,
        publish_window_utc: item.publish_window_utc || sched.windowUtc,
        publish_window_wat: item.publish_window_wat || sched.windowWat
      };
    }
    return item;
  });
}

function buildPolicingDraft(selection, metrics, dateStr) {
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

  const angleId = String(selection.selected_angle_id || "01").padStart(2, "0");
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

  const featuredState = ["01", "12", "17", "19", "25"].includes(angleId)
    ? leadMover.entity
    : ["02"].includes(angleId)
    ? dropper.entity
    : ["03", "06", "08", "14", "18", "20", "30"].includes(angleId)
    ? secWatchLeader.entity
    : ["07", "09", "26"].includes(angleId)
    ? lowSecEntity.entity
    : ["04", "15"].includes(angleId)
    ? runnerUp.entity
    : ["05"].includes(angleId)
    ? thirdPlace.entity
    : ["27"].includes(angleId)
    ? tailOne.entity
    : ["28"].includes(angleId)
    ? topZoneObj.leader && topZoneObj.leader.entity ? topZoneObj.leader.entity : topEntity
    : topEntity;

  let title;
  let summary;
  let leadNarrative;

  switch (angleId) {
    case "01": {
      title = `${leadMover.entity} Command Climbs ${moverDelta} to ${moverScoreFmt} SPS as ${topEntity} Leads Federation`;
      summary = `${leadMover.entity} posted the sharpest SPS gain (${moverDelta}) while ${topEntity} held first place at ${topScoreFmt} SPS.`;
      leadNarrative = `${leadMover.entity} logged the sharpest single-day SPS surge at ${moverDelta} to reach ${moverScoreFmt} SPS on ${dataRefPhrase}, while ${topEntity} maintained the overall ${metricLabel} lead at ${topScoreFmt} SPS. Movements across the 37 jurisdictions spanned ${maxNeg} to ${maxPos}.`;
      break;
    }
    case "02": {
      title = `${dropper.entity} Drops ${dropDelta} to ${dropScoreFmt} SPS as Operational Tempo Tests Baseline`;
      summary = `${dropper.entity} recorded a ${dropDelta} SPS pullback while ${topEntity} retained first place on ${topScoreFmt} SPS.`;
      leadNarrative = `${dropper.entity} recorded the steepest SPS contraction at ${dropDelta} to sit at ${dropScoreFmt} SPS on ${dataRefPhrase}, contrasting with frontrunner ${topEntity} at ${topScoreFmt} SPS. Command-wide shifts ranged between ${maxNeg} and ${maxPos}.`;
      break;
    }
    case "03": {
      title = `Threat Baselines Hold Unchanged at ${secScoreFmt} JTI in ${secWatchLeader.entity} and ${secWatchSecond.entity}`;
      summary = `Threat watch baselines held steady at ${secScoreFmt} JTI in ${secWatchLeader.entity} and ${secWatchSecond.entity} on ${dataRefPhrase}.`;
      leadNarrative = `Elevated threat baselines held steady at ${secScoreFmt} ${secondaryKey} in ${secWatchLeader.entity} alongside ${secWatchSecond.entity} on ${dataRefPhrase}, while active enforcement movement lifted ${leadMover.entity} by ${moverDelta} SPS.`;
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
      title = `${secWatchLeader.entity} Registers ${secScoreFmt} JTI Threat Watch as ${topEntity} Leads on ${topScoreFmt} SPS`;
      summary = `${topEntity} leads SPS (${topScoreFmt}) while ${secWatchLeader.entity} tops JTI watch readings (${secScoreFmt}).`;
      leadNarrative = `Divergence between primary enforcement output and secondary threat pressure defines the 37-jurisdiction board on ${dataRefPhrase}: ${topEntity} leads ${metricLabel} at ${topScoreFmt} SPS, while ${secWatchLeader.entity} registers the highest ${secLabel} reading at ${secScoreFmt} JTI.`;
      break;
    }
    case "07": {
      title = `Quiet Threat Reading (${lowSecScoreFmt} JTI) Contrasts With SPS Gap in ${lowSecEntity.entity}`;
      summary = `${lowSecEntity.entity} records a low JTI reading (${lowSecScoreFmt}) despite trailing ${topEntity} (${topScoreFmt} SPS).`;
      leadNarrative = `A low ${secLabel} reading of ${lowSecScoreFmt} JTI in ${lowSecEntity.entity} contrasts with its primary SPS standing on ${dataRefPhrase}, illustrating how low surface threat readings can coexist with moderate ${metricLabel} output behind ${topEntity} (${topScoreFmt} SPS).`;
      break;
    }
    case "08": {
      title = `Enforcement Tempo Lifts ${leadMover.entity} (${moverDelta} SPS) While ${secWatchLeader.entity} Leads JTI Watch`;
      summary = `${leadMover.entity} gained ${moverDelta} SPS while ${secWatchLeader.entity} led JTI watch readings (${secScoreFmt}).`;
      leadNarrative = `Primary ${metricLabel} gains in ${leadMover.entity} (${moverDelta} to ${moverScoreFmt} SPS) run alongside elevated ${secLabel} readings in ${secWatchLeader.entity} (${secScoreFmt} JTI) on ${dataRefPhrase}, highlighting uneven conversion between immediate tactical output and threat containment.`;
      break;
    }
    case "09": {
      title = `Containment Discipline Keeps ${lowSecEntity.entity} at ${lowSecScoreFmt} JTI Baseline Across Federation`;
      summary = `${lowSecEntity.entity} holds the lowest JTI reading (${lowSecScoreFmt}) while ${topEntity} leads SPS (${topScoreFmt}).`;
      leadNarrative = `Tight containment discipline keeps ${lowSecEntity.entity} at a federation-low ${lowSecScoreFmt} JTI on ${dataRefPhrase}, anchoring operational stability while ${topEntity} paces the primary ${metricLabel} table at ${topScoreFmt} SPS.`;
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
      title = `Joint Regional Gains Lift ${leadMover.entity} (${moverDelta}) and ${secondMover.entity} SPS Baselines`;
      summary = `${leadMover.entity} (${moverDelta}) and ${secondMover.entity} led upward SPS movement on ${dataRefPhrase}.`;
      leadNarrative = `Coordinated upward movement across tracked jurisdictions lifted ${leadMover.entity} (${moverDelta} to ${moverScoreFmt} SPS) and ${secondMover.entity} on ${dataRefPhrase}, reinforcing the upper tier behind ${topEntity} (${topScoreFmt} SPS).`;
      break;
    }
    case "13": {
      title = `Three Commands Cluster Within ${top3Margin} SPS Points Behind ${topEntity} (${topScoreFmt} SPS)`;
      summary = `Only ${top3Margin} SPS points separate ${topEntity}, ${runnerUp.entity}, and ${thirdPlace.entity} at the summit.`;
      leadNarrative = `A ${top3Margin}-point spread separates the top three jurisdictions on the ${metricLabel} board as of ${dataRefPhrase}, with ${topEntity} (${topScoreFmt} SPS) narrowly ahead of ${runnerUp.entity} (${runnerUpScoreFmt} SPS) and ${thirdPlace.entity} (${thirdPlaceScoreFmt} SPS).`;
      break;
    }
    case "14": {
      title = `Persistent Threat Readings Keep ${secWatchLeader.entity} (${secScoreFmt} JTI) on High Watch`;
      summary = `${secWatchLeader.entity} posts ${secScoreFmt} JTI on the threat watch board while ${topEntity} leads SPS at ${topScoreFmt}.`;
      leadNarrative = `Elevated ${secLabel} pressure in ${secWatchLeader.entity} (${secScoreFmt} JTI) and ${secWatchSecond.entity} remains a focal point on ${dataRefPhrase}, contrasting with enforcement frontrunner ${topEntity} at ${topScoreFmt} SPS.`;
      break;
    }
    case "15": {
      title = `${runnerUp.entity} (${runnerUpScoreFmt} SPS) Consolidates Top-Three Enforcement Tier Behind ${topEntity}`;
      summary = `${runnerUp.entity} holds second place at ${runnerUpScoreFmt} SPS behind ${topEntity} (${topScoreFmt} SPS).`;
      leadNarrative = `Sustained performance keeps ${runnerUp.entity} firmly inside the top three at ${runnerUpScoreFmt} SPS on ${dataRefPhrase}, trailing frontrunner ${topEntity} (${topScoreFmt} SPS) by ${runnerUpMargin} points.`;
      break;
    }
    case "16": {
      title = `Operational Readiness Reinforces ${topEntity} Lead at ${topScoreFmt} SPS Across 37 Jurisdictions`;
      summary = `${topEntity} maintains its SPS lead at ${topScoreFmt} while ${leadMover.entity} gains ${moverDelta}.`;
      leadNarrative = `Operational readiness keeps ${topEntity} at the summit of the ${metricLabel} standings on ${topScoreFmt} SPS as of ${dataRefPhrase}, while ${leadMover.entity} posts the sharpest upward shift at ${moverDelta} SPS.`;
      break;
    }
    case "17": {
      title = `Command Tempo Coincides With ${moverDelta} SPS Shift in ${leadMover.entity} Division`;
      summary = `${leadMover.entity} shifted ${moverDelta} SPS to ${moverScoreFmt} as ${topEntity} held ${topScoreFmt} SPS.`;
      leadNarrative = `Tactical and command adjustments coincided with a ${moverDelta} SPS shift in ${leadMover.entity} (now ${moverScoreFmt} SPS) on ${dataRefPhrase}, while ${topEntity} retained first place nationwide at ${topScoreFmt} SPS.`;
      break;
    }
    case "18": {
      title = `Accountability & Throughput Metrics Track ${secWatchLeader.entity} (${secScoreFmt} JTI) and ${topEntity}`;
      summary = `${topEntity} (${topScoreFmt} SPS) and ${secWatchLeader.entity} (${secScoreFmt} JTI) anchor accountability telemetry on ${dataRefPhrase}.`;
      leadNarrative = `Accountability and throughput benchmarks across the 37 jurisdictions on ${dataRefPhrase} place ${topEntity} first on ${topScoreFmt} SPS, while ${secWatchLeader.entity} registers ${secScoreFmt} JTI on the threat watch index.`;
      break;
    }
    case "19": {
      title = `Tactical Highs Lift ${leadMover.entity} (${moverDelta}) as ${topEntity} Holds ${topScoreFmt} SPS`;
      summary = `${leadMover.entity} gained ${moverDelta} SPS on tactical execution behind leader ${topEntity} (${topScoreFmt}).`;
      leadNarrative = `Field and tactical execution lifted ${leadMover.entity} by ${moverDelta} to ${moverScoreFmt} SPS on ${dataRefPhrase}, while ${topEntity} remained atop the federation table at ${topScoreFmt} SPS.`;
      break;
    }
    case "20": {
      title = `Security Friction Tests ${secWatchLeader.entity} (${secScoreFmt} JTI) While ${topEntity} Leads on ${topScoreFmt} SPS`;
      summary = `${secWatchLeader.entity} leads JTI watch readings (${secScoreFmt}) while ${topEntity} tops SPS (${topScoreFmt}).`;
      leadNarrative = `Localized pressure keeps ${secWatchLeader.entity} on the ${secLabel} watch board at ${secScoreFmt} JTI on ${dataRefPhrase}, even as ${topEntity} maintains the overall ${metricLabel} lead at ${topScoreFmt} SPS.`;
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
      summary = `Midweek SPS shifts span ${maxNeg} to ${maxPos} behind leader ${topEntity} (${topScoreFmt} SPS).`;
      leadNarrative = `Midweek telemetry across all 37 jurisdictions on ${dataRefPhrase} records SPS shifts ranging from ${maxNeg} to ${maxPos}, with ${leadMover.entity} (${moverDelta}) posting the sharpest gain behind ${topEntity} (${topScoreFmt} SPS).`;
      break;
    }
    case "23": {
      title = `Weekly Policing Rollover: ${topEntity} Tops 7-Day Enforcement at ${topScoreFmt} SPS`;
      summary = `Friday weekly rollover confirms ${topEntity} at ${topScoreFmt} SPS across the 37 jurisdictions.`;
      leadNarrative = `Closing the Friday weekly rollover window on ${dataRefPhrase}, ${topEntity} finishes atop the 37-jurisdiction ${metricLabel} standings at ${topScoreFmt} SPS, while ${secWatchLeader.entity} registers ${secScoreFmt} JTI.`;
      break;
    }
    case "24": {
      title = `${topEntity} Holds Top Enforcement Ranking at ${topScoreFmt} SPS Against ${runnerUp.entity}`;
      summary = `${topEntity} defends first place on ${topScoreFmt} SPS ahead of ${runnerUp.entity} (${runnerUpScoreFmt} SPS).`;
      leadNarrative = `${topEntity} extends its hold on first place across the 37 jurisdictions at ${topScoreFmt} SPS on ${dataRefPhrase}, keeping runner-up ${runnerUp.entity} (${runnerUpScoreFmt} SPS) and ${thirdPlace.entity} (${thirdPlaceScoreFmt} SPS) behind.`;
      break;
    }
    case "25": {
      title = `Cumulative Command Telemetry: ${leadMover.entity} Leads ${moverDelta} SPS Gains Behind ${topEntity}`;
      summary = `${leadMover.entity} leads ${moverDelta} SPS gains while ${topEntity} holds ${topScoreFmt} SPS.`;
      leadNarrative = `Cumulative command telemetry across the 37 jurisdictions as of ${dataRefPhrase} highlights ${leadMover.entity} (${moverDelta} SPS) for upward movement while ${topEntity} anchors the overall ${metricLabel} table at ${topScoreFmt} SPS.`;
      break;
    }
    case "26": {
      title = `Weekend Deep-Dive: ${topEntity} (${topScoreFmt} SPS) vs. ${secWatchLeader.entity} (${secScoreFmt} JTI) Structural Split`;
      summary = `Saturday analytical lens compares ${topEntity} (${topScoreFmt} SPS) against ${secWatchLeader.entity} (${secScoreFmt} JTI) on ${dataRefPhrase}.`;
      leadNarrative = `Examining structural asymmetry on ${dataRefPhrase} pairs enforcement leader ${topEntity} (${topScoreFmt} SPS) against secondary threat-watch benchmark ${secWatchLeader.entity} (${secScoreFmt} JTI) and low-threat reference ${lowSecEntity.entity} (${lowSecScoreFmt} JTI).`;
      break;
    }
    case "27": {
      title = `Weekend Deep-Dive: Lower-Tier Commands Around ${tailOne.entity} (${tailOneScoreFmt} SPS) vs. ${topEntity}`;
      summary = `Saturday lower-tier review contrasts ${tailOne.entity} (${tailOneScoreFmt} SPS) with frontrunner ${topEntity} (${topScoreFmt} SPS).`;
      leadNarrative = `A lower-tier command review on ${dataRefPhrase} spotlights ${tailOne.entity} (${tailOneScoreFmt} SPS), ${tailTwo.entity} (${tailTwoScoreFmt} SPS), and ${tailThree.entity} (${tailThreeScoreFmt} SPS) alongside benchmark leader ${topEntity} (${topScoreFmt} SPS).`;
      break;
    }
    case "28": {
      title = `Weekend Deep-Dive: ${topZoneObj.zone} Zone Concentration Behind ${topEntity} (${topScoreFmt} SPS)`;
      summary = `Saturday zonal lens highlights ${topZoneObj.zone} command distribution alongside ${topEntity} (${topScoreFmt} SPS).`;
      leadNarrative = `Regional concentration analysis on ${dataRefPhrase} tracks ${topZoneObj.zone} command performance—led by ${topZoneObj.leader.entity} (${topZoneLeaderScoreFmt} SPS)—relative to national leader ${topEntity} (${topScoreFmt} SPS).`;
      break;
    }
    case "29": {
      title = `Weekly Synthesis: ${topEntity} (${topScoreFmt} SPS) Leads 37-Jurisdiction Security Board`;
      summary = `Sunday weekly synthesis reviews ${topEntity} (${topScoreFmt} SPS) and top-three standings on ${dataRefPhrase}.`;
      leadNarrative = `Synthesizing the weekly security board on ${dataRefPhrase}, ${topEntity} leads all 37 jurisdictions at ${topScoreFmt} SPS ahead of ${runnerUp.entity} (${runnerUpScoreFmt} SPS) and ${thirdPlace.entity} (${thirdPlaceScoreFmt} SPS).`;
      break;
    }
    case "30": {
      title = `Weekly Synthesis: Secondary Threat & Accountability Watch Around ${secWatchLeader.entity} (${secScoreFmt} JTI)`;
      summary = `Sunday synthesis audits JTI threat readings around ${secWatchLeader.entity} (${secScoreFmt} JTI) and ${secWatchSecond.entity}.`;
      leadNarrative = `Reviewing secondary risk and accountability indicators on ${dataRefPhrase} highlights ${secWatchLeader.entity} (${secScoreFmt} JTI) and ${secWatchSecond.entity} alongside top-line enforcement leader ${topEntity} (${topScoreFmt} SPS).`;
      break;
    }
    case "31":
    default: {
      title = `Pre-Monday Benchmark: ${topEntity} (${topScoreFmt} SPS) Sets Threshold Across 37 Commands`;
      summary = `Sunday benchmark sets reference thresholds around ${topEntity} (${topScoreFmt} SPS) heading into the new week.`;
      leadNarrative = `Establishing baseline reference thresholds on ${dataRefPhrase}, ${topEntity} (${topScoreFmt} SPS), ${runnerUp.entity} (${runnerUpScoreFmt} SPS), and ${thirdPlace.entity} (${thirdPlaceScoreFmt} SPS) set the top-tier mark ahead of the next active cycle.`;
      break;
    }
  }

  const top3Text = primaryTop3.length
    ? formatList(
        primaryTop3,
        (r, idx) => `${idx + 1}. ${r.entity} (${formatNum(r.score, 1)} SPS, ${formatDelta(r.delta)})`
      )
    : `${topEntity} (${topScoreFmt} SPS)`;

  const p1 =
    `Leading ${metricLabel} positions across the 37 jurisdictions on ${dataRefPhrase} stand at ${top3Text}. ` +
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
      `highlighting jurisdictions where secondary threat or accountability indicators behave differently from top SPS totals.`
    : `Secondary JTI readings across the 37 jurisdictions continue to be tracked alongside SPS movement.`;

  const trailingText = trailing.length
    ? formatList(
        trailing,
        (r) => `${r.entity} (${formatNum(r[primaryKey], 1)} SPS, ${formatDelta(r[`${primaryKey}_delta`])})`
      )
    : "";

  const p3 = trailingText
    ? `Lower-ranked jurisdictions on the SPS board include ${trailingText}, ` +
      `illustrating the spread between frontrunners and trailing commands as of ${dataRefPhrase}.`
    : `Rankings across all 37 jurisdictions remain updated for ${dataRefPhrase}.`;

  const p4 = buildRegionalMeanBullet(jurisdictions, {
    primaryKeys: [primaryKey, "sps", "sps_score", "score", "primary_score"],
    secondaryKeys: [secondaryKey, "jti", "jti_score", "secondary_score"],
    primaryUnit: primaryKey,
    secondaryUnit: secondaryKey,
    entityLabel: "commands"
  });

  return {
    state: featuredState,
    commissioner: resolveCommissionerName(featuredState),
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
      src: "",
      alt: `${featuredState} ${verticalTag} Telemetry`,
      target_url: DIPLOMAN_TIMES_URL
    }
  };
}

function queueScoredBrief({ vertical = "policingintel", selectionPath, metricsPath, queuePath }) {
  const activeVertical = vertical || "policingintel";
  const selection = loadJson(selectionPath, null);
  if (!selection) {
    throw new Error(`Missing angle selection file at: ${selectionPath}`);
  }
  const metrics = loadJson(metricsPath, {});
  const existingQueue = loadJson(queuePath, { newsReports: [] });

  const nowIso = new Date().toISOString();
  const todayUtc = nowIso.slice(0, 10);

  const sched = getVerticalSchedule(activeVertical);
  const prefix = sched.prefix;
  const runDate = normalizeUtcDate(selection.run_date_utc || metrics.run_date_utc, todayUtc);
  const angleId = String(selection.selected_angle_id || "01").padStart(2, "0");
  const dailySlotId = `${prefix}-${runDate}`;

  const rawList = Array.isArray(existingQueue)
    ? existingQueue
    : Array.isArray(existingQueue.newsReports)
    ? existingQueue.newsReports
    : Array.isArray(existingQueue.items)
    ? existingQueue.items
    : [];

  const existingList = promoteDueScheduledItems(rawList, nowIso);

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

  const writeQueue = (reports) => {
    if (existingQueue && typeof existingQueue === "object" && !Array.isArray(existingQueue)) {
      saveJson(queuePath, { ...existingQueue, newsReports: reports });
    } else {
      saveJson(queuePath, { newsReports: reports });
    }
  };

  if (alreadyPublishedForDate) {
    writeQueue(existingList);
    return {
      status: "SKIPPED_ALREADY_PUBLISHED_FOR_DATE",
      run_date_utc: runDate,
      vertical: activeVertical,
      existing_id: alreadyPublishedForDate.id
    };
  }

  const draft = buildPolicingDraft({ ...selection, run_date_utc: runDate }, metrics, runDate);
  const socialExcerpt = buildSocialExcerpt({
    vertical: activeVertical,
    title: draft.title,
    summary: draft.summary,
    url: DIPLOMAN_TIMES_URL
  });

  const scheduleMeta = resolveScheduleFields(runDate, activeVertical, nowIso);

  const entry = {
    type: "scored_brief",
    id: dailySlotId,
    run_date_utc: scheduleMeta.run_date_utc,
    effective_data_date: draft.effectiveDataDate,
    weekend_carryover_from_friday: draft.weekendCarryoverFromFriday,
    cadence_mode: selection.cadence_mode || (draft.weekendCarryoverFromFriday ? "weekend_friday_carryover_shift" : "weekday_active"),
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
    title: draft.title,
    summary: draft.summary,
    social_excerpt: socialExcerpt,
    labels: draft.labels,
    featured_image: draft.featuredImage,
    lead_narrative: draft.leadNarrative,
    story_body: draft.storyBody
  };

  const filteredList = existingList.filter((item) => {
    if (!item) return false;
    const sameVertical = String(item.vertical || "").toLowerCase() === activeVertical;
    const sameDate =
      item.id === dailySlotId ||
      String(item.id || "").startsWith(`${dailySlotId}-`) ||
      item.run_date_utc === runDate;
    return !(sameVertical && sameDate && !item.published);
  });

  const updatedReports = [entry, ...filteredList];
  writeQueue(updatedReports);

  return {
    status: scheduleMeta.status === "queued" ? "QUEUED" : "SCHEDULED_FOR_RUN_DATE",
    target_url: DIPLOMAN_TIMES_URL,
    entry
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

    const result = queueScoredBrief({ vertical, selectionPath, metricsPath, queuePath });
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
  buildRegionalMeanBullet,
  resolveCommissionerName,
  COMMISSIONERS_BY_COMMAND
};
