// scripts/queue_scored_brief.js — Generates Dynamic, Boilerplate-Free Policing Intel Briefs Into news-queue.json & subdomain-queue.json
const fs = require("fs");
const path = require("path");

let Resvg = null;
try {
  ({ Resvg } = require("@resvg/resvg-js"));
} catch (_) {
  Resvg = null;
}

const DIPLOMAN_TIMES_URL = "https://www.diplomantimes.com";
const POLICING_SUBDOMAIN_URL = "https://policingintel.diplomantimes.com";
const POLICING_TRACKER_URL = "https://policingintel.diplomantimes.com/p/daily-policing-activities-tracker.html";
const POLICING_MACRO_URL = "https://policingintel.diplomantimes.com/p/daily-policing-macro-intelligence.html";
const POLICING_REPO_RAW_BASE = "https://raw.githubusercontent.com/tennittes/diploman-policing-intel/main";

const CARD_WIDTH = 1200;
const CARD_HEIGHT = 600;

// WAT (UTC+1) target windows:
// footballtally:   06:00–08:00 WAT => 05:00–07:00 UTC (default publish_after: 06:00 UTC)
// policingintel:   12:00–14:00 WAT => 11:00–13:00 UTC (default publish_after: 12:00 UTC)
// governancescore: 16:00–18:00 WAT => 15:00–17:00 UTC (default publish_after: 16:00 UTC)
const VERTICAL_SCHEDULE_CONFIG = {
  footballtally: {
    prefix: "scored-ftb",
    subdomainPrefix: "sub-ftb",
    publishAfterTimeUtc: "06:00:00.000Z",
    subdomainPublishAfterTimeUtc: "08:30:00.000Z",
    windowUtc: "05:00-07:00 UTC",
    windowWat: "06:00-08:00 WAT",
    subdomainWindowUtc: "08:00-10:00 UTC",
    subdomainWindowWat: "09:00-11:00 WAT"
  },
  policingintel: {
    prefix: "scored-pol",
    subdomainPrefix: "sub-pol",
    publishAfterTimeUtc: "12:00:00.000Z",
    subdomainPublishAfterTimeUtc: "14:30:00.000Z",
    windowUtc: "11:00-13:00 UTC",
    windowWat: "12:00-14:00 WAT",
    subdomainWindowUtc: "14:00-16:00 UTC",
    subdomainWindowWat: "15:00-17:00 WAT"
  },
  governancescore: {
    prefix: "scored-gov",
    subdomainPrefix: "sub-gov",
    publishAfterTimeUtc: "16:00:00.000Z",
    subdomainPublishAfterTimeUtc: "18:30:00.000Z",
    windowUtc: "15:00-17:00 UTC",
    windowWat: "16:00-18:00 WAT",
    subdomainWindowUtc: "18:00-20:00 UTC",
    subdomainWindowWat: "19:00-21:00 WAT"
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
        pMean: Number(pMean.toFixed(2)),
        sMean: Number(sMean.toFixed(2)),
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
  if (n > 0) return `+${Number(n.toFixed(2))}`;
  return `${Number(n.toFixed(2))}`;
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
      subdomainPrefix: `sub-${key || "pol"}`,
      publishAfterTimeUtc: "12:00:00.000Z",
      subdomainPublishAfterTimeUtc: "14:30:00.000Z",
      windowUtc: "11:00-13:00 UTC",
      windowWat: "12:00-14:00 WAT",
      subdomainWindowUtc: "14:00-16:00 UTC",
      subdomainWindowWat: "15:00-17:00 WAT"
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
   SVG-FIRST -> @resvg/resvg-js 1200x600 PNG RENDERER (EMBEDDED ABOVE 37-COMMAND TABLE)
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

function wrapSvgLines(text, maxCharsPerLine = 66, maxLines = 2) {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && current) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    const usedWords = lines.join(" ").split(/\s+/).filter(Boolean).length;
    if (usedWords < words.length) {
      let last = lines[maxLines - 1];
      while (last.length > 3 && last.length + 3 > maxCharsPerLine) {
        last = last.slice(0, -1).trimEnd();
      }
      lines[maxLines - 1] = `${last}...`;
    }
  }
  return lines;
}

function buildPolicingTelemetryCardSvg({ dateStr, badgeText, focusTag, headline, rows }) {
  const safeRows = (Array.isArray(rows) ? rows : []).slice(0, 5);
  const fontStack = "Inter, 'DejaVu Sans', 'Liberation Sans', Arial, sans-serif";

  const cleanBadge = String(badgeText || "37-JURISDICTION TELEMETRY").toUpperCase();
  const badgeWidth = Math.min(540, Math.max(240, cleanBadge.length * 8.5 + 36));
  const badgeCenterX = 338 + badgeWidth / 2;

  const headlineLines = wrapSvgLines(headline, 66, 2);
  const headlineFontSize = headlineLines.length > 1 ? 24 : 27;
  const headlineYStart = headlineLines.length > 1 ? 114 : 122;
  const headlineTspans = headlineLines
    .map((line, idx) => `<tspan x="56" dy="${idx === 0 ? 0 : 30}">${escapeXml(line)}</tspan>`)
    .join("");

  const headerSvg = `
    <defs>
      <linearGradient id="polGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#091326"/>
        <stop offset="100%" stop-color="#10203F"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" rx="14" fill="url(#polGrad)"/>
    <rect x="0" y="0" width="${CARD_WIDTH}" height="6" fill="#2563EB"/>

    <rect x="56" y="24" width="268" height="30" rx="6" fill="#1D4ED8"/>
    <text x="190" y="44" fill="#FFFFFF" font-family="${fontStack}" font-size="13" font-weight="700" letter-spacing="0.8" text-anchor="middle">DIPLOMAN POLICING INTEL</text>

    <rect x="338" y="24" width="${badgeWidth}" height="30" rx="6" fill="#16224A" stroke="#3B82F6" stroke-width="1.2"/>
    <text x="${badgeCenterX}" y="44" fill="#93C5FD" font-family="${fontStack}" font-size="12.5" font-weight="700" letter-spacing="0.5" text-anchor="middle">${escapeXml(cleanBadge)}</text>

    <text x="1144" y="44" fill="#94A3B8" font-family="${fontStack}" font-size="13" font-weight="600" text-anchor="end">${escapeXml(dateStr)} UTC</text>

    <text x="56" y="84" fill="#60A5FA" font-family="${fontStack}" font-size="13" font-weight="700" letter-spacing="1.1">${escapeXml(String(focusTag || "").toUpperCase())}</text>
    <text x="56" y="${headlineYStart}" fill="#FFFFFF" font-family="${fontStack}" font-size="${headlineFontSize}" font-weight="700">${headlineTspans}</text>
  `;

  const footerSvg = `
    <line x1="56" y1="548" x2="1144" y2="548" stroke="#1E293B" stroke-width="1.5"/>
    <text x="56" y="573" fill="#64748B" font-family="${fontStack}" font-size="12" font-weight="600" letter-spacing="0.6">NATIONAL COMMAND TELEMETRY  •  POLICINGINTEL.DIPLOMANTIMES.COM</text>
    <text x="1144" y="573" fill="#64748B" font-family="${fontStack}" font-size="12" font-weight="600" text-anchor="end">SPS = Security Performance Score  |  JTI = Jurisdiction Threat Index</text>
  `;

  const barMaxWidth = 490;
  const startY = headlineLines.length > 1 ? 186 : 176;
  const rowPitch = headlineLines.length > 1 ? 70 : 72;

  const legendSvg = `
    <rect x="56" y="${startY - 26}" width="14" height="14" rx="3" fill="#2563EB"/>
    <text x="78" y="${startY - 14}" fill="#CBD5E1" font-family="${fontStack}" font-size="13" font-weight="600">SPS (Security Performance, 0–10)</text>
    <rect x="315" y="${startY - 26}" width="14" height="14" rx="3" fill="#F59E0B"/>
    <text x="337" y="${startY - 14}" fill="#CBD5E1" font-family="${fontStack}" font-size="13" font-weight="600">JTI (Jurisdiction Threat, 0–10)</text>
  `;

  const rowsSvg = safeRows
    .map((r, i) => {
      const y = startY + i * rowPitch;
      const sps = Number(r.sps ?? 0);
      const jti = Number(r.jti ?? 0);
      const deltaStr = formatDelta(r.delta ?? 0);
      const spsW = Math.max(12, Math.round((Math.min(10, Math.max(0, sps)) / 10) * barMaxWidth));
      const jtiW = Math.max(12, Math.round((Math.min(10, Math.max(0, jti)) / 10) * barMaxWidth));
      const deltaBorder = Number(r.delta ?? 0) >= 0 ? "#10B981" : "#F59E0B";

      return `
        <rect x="56" y="${y}" width="1088" height="60" rx="8" fill="#162038" stroke="#263554" stroke-width="1.2"/>
        <text x="80" y="${y + 36}" fill="#60A5FA" font-family="${fontStack}" font-size="14" font-weight="700">#${i + 1}</text>
        <text x="118" y="${y + 37}" fill="#F8FAFC" font-family="${fontStack}" font-size="18" font-weight="700">${escapeXml(r.label)}</text>

        <rect x="355" y="${y + 12}" width="${spsW}" height="14" rx="4" fill="#2563EB"/>
        <text x="${365 + spsW}" y="${y + 24}" fill="#93C5FD" font-family="${fontStack}" font-size="13" font-weight="700">${formatNum(sps, 2)} SPS</text>

        <rect x="355" y="${y + 34}" width="${jtiW}" height="14" rx="4" fill="#F59E0B"/>
        <text x="${365 + jtiW}" y="${y + 46}" fill="#FCD34D" font-family="${fontStack}" font-size="13" font-weight="700">${formatNum(jti, 2)} JTI</text>

        <rect x="1020" y="${y + 13}" width="106" height="34" rx="6" fill="#0B132B" stroke="${deltaBorder}" stroke-width="1.4"/>
        <text x="1073" y="${y + 35}" fill="#F8FAFC" font-family="${fontStack}" font-size="14" font-weight="700" text-anchor="middle">${escapeXml(deltaStr)} SPS</text>
      `;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">
  ${headerSvg}
  ${legendSvg}
  ${rowsSvg}
  ${footerSvg}
</svg>`;
}

function generatePolicingTelemetryCardPng(params) {
  if (!Resvg) return null;
  const svg = buildPolicingTelemetryCardSvg(params);
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: CARD_WIDTH },
    font: { loadSystemFonts: true }
  });
  return resvg.render().asPng();
}

function buildPolicingSubdomainTableHtml(jurisdictions, dateStr, registryMap = {}, telemetryChartUrl = "") {
  const list = Array.isArray(jurisdictions) ? jurisdictions : [];
  if (!list.length) return "";

  const ranked = list
    .slice()
    .sort((a, b) => Number(b.SPS ?? b.sps ?? 0) - Number(a.SPS ?? a.sps ?? 0));

  const chartBlockHtml = telemetryChartUrl
    ? `
    <figure style="margin: 22px 0 20px; border: 1px solid #1e293b; border-radius: 10px; overflow: hidden; background: #091326;">
      <img src="${escapeXml(telemetryChartUrl)}" alt="Diploman Policing Intel 37-Jurisdiction Telemetry Chart (${escapeXml(dateStr)} UTC)" style="display: block; width: 100%; height: auto;" />
      <figcaption style="padding: 9px 14px; background: #0f172a; color: #cbd5e1; font-size: 12px; font-weight: 600;">
        Command Telemetry Graphic (${escapeXml(dateStr)} UTC): Comparative SPS (Security Performance Score) vs. JTI (Jurisdiction Threat Index)
      </figcaption>
    </figure>
    `.trim()
    : "";

  const rowsHtml = ranked
    .map((row, idx) => {
      const entity = String(row.entity || row.state || "—").trim();
      const zone = escapeXml(resolveZone(row));
      const cp = escapeXml(resolveCommissionerName(entity, registryMap));
      const spsVal = formatNum(row.SPS ?? row.sps ?? 0, 2);
      const spsDelta = formatDelta(row.SPS_delta ?? row.sps_delta ?? 0);
      const jtiVal = formatNum(row.JTI ?? row.jti ?? 0, 2);
      const jtiDelta = formatDelta(row.JTI_delta ?? row.jti_delta ?? 0);
      const deltaColor = Number(row.SPS_delta ?? 0) >= 0 ? "#047857" : "#b45309";

      return `
        <tr style="border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 9px 11px; font-size: 12.5px; color: #64748b; font-weight: 700;">#${idx + 1}</td>
          <td style="padding: 9px 11px; font-size: 13px; color: #0f172a; font-weight: 700;">${escapeXml(entity)}</td>
          <td style="padding: 9px 11px; font-size: 12px; color: #0369a1; font-weight: 700;">${zone}</td>
          <td style="padding: 9px 11px; font-size: 12.5px; color: #334155;">CP ${cp}</td>
          <td style="padding: 9px 11px; font-size: 13px; color: #0f172a; font-weight: 700;">${spsVal} <span style="color: ${deltaColor}; font-size: 11.5px;">(${spsDelta})</span></td>
          <td style="padding: 9px 11px; font-size: 13px; color: #334155;">${jtiVal} <span style="color: #64748b; font-size: 11.5px;">(${jtiDelta})</span></td>
        </tr>
      `;
    })
    .join("");

  const tableBlockHtml = `
    <div style="margin: 20px 0 24px; overflow-x: auto; border: 1px solid #cbd5e1; border-radius: 8px; background: #ffffff;">
      <div style="background: #091326; color: #ffffff; padding: 12px 14px; font-size: 13px; font-weight: 700; letter-spacing: 0.4px;">
        DIPLOMAN POLICING INTEL: 37-JURISDICTION COMMAND & TELEMETRY LEDGER (${escapeXml(dateStr)} UTC)
      </div>
      <table style="width: 100%; border-collapse: collapse; text-align: left; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <thead>
          <tr style="background: #f1f5f9; border-bottom: 2px solid #cbd5e1; color: #1e293b; font-size: 11.5px; text-transform: uppercase;">
            <th style="padding: 10px 11px;">Rank</th>
            <th style="padding: 10px 11px;">Jurisdiction</th>
            <th style="padding: 10px 11px;">Zone</th>
            <th style="padding: 10px 11px;">Commissioner of Police</th>
            <th style="padding: 10px 11px;">SPS (Delta)</th>
            <th style="padding: 10px 11px;">JTI (Delta)</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
      <div style="padding: 10px 14px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 12px; color: #475569;">
        Track live command operations on the <a href="${POLICING_TRACKER_URL}" style="color: #1d4ed8; font-weight: 600;">Daily Policing Activities Tracker</a> or inspect regional macro spreads on <a href="${POLICING_MACRO_URL}" style="color: #1d4ed8; font-weight: 600;">Daily Policing Macro Intelligence</a>.
      </div>
    </div>
  `.trim();

  return [chartBlockHtml, tableBlockHtml].filter(Boolean).join("\n\n");
}

function buildPolicingSubdomainDispatch(selection, metrics, dateStr, repoRoot, registryMap = {}) {
  const angleId = String(selection.selected_angle_id || "01").padStart(2, "0");
  const effectiveDataDate = normalizeUtcDate(
    selection.effective_data_date || metrics.effective_data_date || dateStr,
    dateStr
  );
  const isCarryover = effectiveDataDate !== dateStr;
  const dataRefPhrase = isCarryover
    ? `${dateStr} (Friday data baseline ${effectiveDataDate})`
    : dateStr;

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

  const topCmd = rankedSps[0] || {
    entity: metrics.top_primary_entity || "Lagos",
    SPS: metrics.top_primary_score ?? 7.1,
    SPS_delta: 0,
    JTI: 3.5,
    JTI_delta: 0
  };
  const secondCmd = rankedSps[1] || topCmd;
  const topThreatCmd = rankedJti[0] || topCmd;
  const lowestThreatCmd = lowestJti[0] || topCmd;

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

  const modeSelector = daySeed % 3;
  const topCmdName = topCmd.entity || "Lagos";
  const topCmdCp = resolveCommissionerName(topCmdName, registryMap);
  const topSpsFmt = formatNum(topCmd.SPS ?? topCmd.sps ?? 0, 2);
  const topJtiFmt = formatNum(topCmd.JTI ?? topCmd.jti ?? 0, 2);
  const threatCmdName = topThreatCmd.entity || "Borno";
  const threatCmdCp = resolveCommissionerName(threatCmdName, registryMap);
  const threatJtiFmt = formatNum(topThreatCmd.JTI ?? topThreatCmd.jti ?? 0, 2);
  const lowThreatName = lowestThreatCmd.entity || "Osun";
  const lowThreatJtiFmt = formatNum(lowestThreatCmd.JTI ?? lowestThreatCmd.jti ?? 0, 2);

  let title;
  let summary;
  let leadNarrative;
  let focusTag;
  let badgeText;
  let cardRows;
  let featuredCmdName;

  if (modeSelector === 0) {
    featuredCmdName = topCmdName;
    focusTag = "Subdomain Ledger • 37-Command SPS & Commissioner Audit";
    badgeText = "37-COMMAND TELEMETRY LEDGER";
    title = `Policing Intel Ledger: ${topCmdName} (${topSpsFmt} SPS) & 37-Command Commissioner Telemetry`;
    summary = `Full 37-jurisdiction Policing Intel ledger led by ${topCmdName} Command under CP ${topCmdCp} (${topSpsFmt} SPS) on ${dataRefPhrase}.`;
    leadNarrative = `Updated on ${dataRefPhrase}, the <a href="${POLICING_SUBDOMAIN_URL}/">Diploman Policing Intel</a> 37-jurisdiction ledger places ${topCmdName} Command—headed by Commissioner of Police ${topCmdCp}—at the top of the Security Performance Score table with ${topSpsFmt} SPS (${formatDelta(topCmd.SPS_delta ?? 0)}) and ${topJtiFmt} JTI, tracked live on the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a>.`;
    cardRows = rankedSps.slice(0, 5).map((r) => ({
      label: `${r.entity} (${resolveZone(r)})`,
      sps: Number(r.SPS ?? r.sps ?? 0),
      jti: Number(r.JTI ?? r.jti ?? 0),
      delta: Number(r.SPS_delta ?? r.sps_delta ?? 0)
    }));
  } else if (modeSelector === 1) {
    featuredCmdName = (leadZone.leader && leadZone.leader.entity) || topCmdName;
    focusTag = "Subdomain Macro • Geopolitical Zone SPS vs. JTI Matrix";
    badgeText = `${leadZone.zone} & ${secondZone.zone} MACRO MATRIX`;
    title = `Policing Macro Intel: ${leadZone.zoneLabel} (${leadZone.pMean.toFixed(2)} SPS) Leads 6-Zone Command Telemetry`;
    summary = `Six-zone Policing Macro Intel matrix ranks ${leadZone.zoneLabel} (${leadZone.pMean.toFixed(2)} SPS) ahead of ${secondZone.zoneLabel} (${secondZone.pMean.toFixed(2)} SPS) on ${dataRefPhrase}.`;
    leadNarrative = `Aggregating command-level Security Performance and threat exposure across all six geopolitical zones on ${dataRefPhrase}, <a href="${POLICING_MACRO_URL}">Daily Policing Macro Intelligence</a> ranks ${leadZone.zoneLabel} (${leadZone.zone}) first at a ${leadZone.pMean.toFixed(2)} SPS mean (anchored by ${featuredCmdName} Command under CP ${resolveCommissionerName(featuredCmdName, registryMap)} at ${formatNum(leadZone.leaderScore, 2)} SPS), ahead of ${secondZone.zoneLabel} (${secondZone.zone}) on ${secondZone.pMean.toFixed(2)} SPS.`;
    cardRows = zonesBySps.slice(0, 5).map((z) => ({
      label: `${z.zoneLabel} (${z.zone})`,
      sps: z.pMean,
      jti: z.sMean,
      delta: Number(z.leader ? z.leader.SPS_delta ?? 0 : 0)
    }));
  } else {
    featuredCmdName = threatCmdName;
    focusTag = "Subdomain Watch • Threat Index & Containment Spread";
    badgeText = "THREAT & CONTAINMENT WATCH";
    title = `Policing Activities Tracker: ${threatCmdName} (${threatJtiFmt} JTI) vs. ${lowThreatName} (${lowThreatJtiFmt} JTI) Watch`;
    summary = `Command threat watch tracks ${threatCmdName} (${threatJtiFmt} JTI) against containment benchmark ${lowThreatName} (${lowThreatJtiFmt} JTI) on ${dataRefPhrase}.`;
    leadNarrative = `Auditing threat pressure alongside operational enforcement on ${dataRefPhrase}, the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a> records ${threatCmdName} Command (CP ${threatCmdCp}) at ${threatJtiFmt} on the Jurisdiction Threat Index, contrasting with federation-low threat pressure in ${lowThreatName} (${lowThreatJtiFmt} JTI) while ${topCmdName} leads enforcement at ${topSpsFmt} SPS.`;
    cardRows = rankedJti.slice(0, 5).map((r) => ({
      label: `${r.entity} (${resolveZone(r)})`,
      sps: Number(r.SPS ?? r.sps ?? 0),
      jti: Number(r.JTI ?? r.jti ?? 0),
      delta: Number(r.SPS_delta ?? r.sps_delta ?? 0)
    }));
  }

  const featuredCpProfile = resolveCommissionerProfile(featuredCmdName, registryMap);

  const regionalSentence = buildRegionalMeanBullet(jurisdictions, {
    primaryKeys: ["SPS", "sps", "sps_score", "score", "primary_score"],
    secondaryKeys: ["JTI", "jti", "jti_score", "secondary_score"],
    primaryUnit: "SPS",
    secondaryUnit: "JTI",
    entityLabel: "state and FCT commands"
  });

  const subP1 =
    `Across the <a href="${POLICING_MACRO_URL}">Daily Policing Macro Intelligence</a> grid on ${dataRefPhrase}, ` +
    `${regionalSentence} Second-placed ${secondCmd.entity} Command (CP ${resolveCommissionerName(secondCmd.entity, registryMap)}) holds ${formatNum(secondCmd.SPS ?? secondCmd.sps ?? 0, 2)} SPS, keeping pressure on national pace-setter ${topCmdName} (${topSpsFmt} SPS).`;

  const top3WatchText = rankedJti.slice(0, 3).length
    ? formatList(
        rankedJti.slice(0, 3),
        (r) => `${r.entity} (CP ${resolveCommissionerName(r.entity, registryMap)}, ${formatNum(r.JTI ?? r.jti ?? 0, 2)} JTI)`
      )
    : `${threatCmdName} (${threatJtiFmt} JTI)`;

  const subP2 =
    `On the <a href="${POLICING_TRACKER_URL}">Daily Policing Activities Tracker</a>, top Jurisdiction Threat Index readings are logged in ${top3WatchText}. ` +
    `Every state and FCT command is recalibrated daily against operational incident logs and deployment telemetry before updating the 37-jurisdiction sheet below.`;

  let telemetryChartUrl = "";
  try {
    const relCardPath = path.posix.join("assets", "cards", `pol-sub-${dateStr}.png`);
    const absCardPath = path.join(repoRoot || ".", "assets", "cards", `pol-sub-${dateStr}.png`);
    const pngBuffer = generatePolicingTelemetryCardPng({
      dateStr,
      badgeText,
      focusTag,
      headline: title,
      rows: cardRows
    });
    if (pngBuffer) {
      fs.mkdirSync(path.dirname(absCardPath), { recursive: true });
      fs.writeFileSync(absCardPath, pngBuffer);
      telemetryChartUrl = `${POLICING_REPO_RAW_BASE}/${relCardPath}`;
    }
  } catch (err) {
    console.warn(`Warning: Could not write Policing subdomain PNG card: ${err.message}`);
  }

  const tableHtml = buildPolicingSubdomainTableHtml(
    jurisdictions,
    effectiveDataDate,
    registryMap,
    telemetryChartUrl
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
    telemetryChartUrl,
    labels: [
      "Policing Intel",
      "Diploman Policing Intel",
      leadZone.zoneLabel,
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

  const featuredCpProfile = resolveCommissionerProfile(featuredState, registryMap);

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

  const p4 =
    buildRegionalMeanBullet(jurisdictions, {
      primaryKeys: [primaryKey, "sps", "sps_score", "score", "primary_score"],
      secondaryKeys: [secondaryKey, "jti", "jti_score", "secondary_score"],
      primaryUnit: primaryKey,
      secondaryUnit: secondaryKey,
      entityLabel: "commands"
    }) +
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
    if (existingQueue && typeof existingQueue === "object" && !Array.isArray(existingQueue)) {
      saveJson(queuePath, { ...existingQueue, newsReports: reports });
    } else {
      saveJson(queuePath, { newsReports: reports });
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
    if (existingSubdomainQueue && typeof existingSubdomainQueue === "object" && !Array.isArray(existingSubdomainQueue)) {
      saveJson(resolvedSubdomainQueuePath, { ...existingSubdomainQueue, newsReports: reports });
    } else {
      saveJson(resolvedSubdomainQueuePath, { newsReports: reports });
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
      repoRoot,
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
      title: subDraft.title,
      summary: subDraft.summary,
      social_excerpt: subSocialExcerpt,
      labels: subDraft.labels,
      featured_image: subDraft.featuredImage,
      lead_narrative: subDraft.leadNarrative,
      story_body: subDraft.storyBody,
      table_html: subDraft.tableHtml
    };

    const filteredSubList = existingSubList.filter((item) => {
      if (!item) return false;
      const sameVertical = String(item.vertical || "").toLowerCase() === activeVertical;
      const sameDate =
        item.id === subDailySlotId ||
        String(item.id || "").startsWith(`${subDailySlotId}-`) ||
        item.run_date_utc === runDate;
      return !(sameVertical && sameDate && !item.published);
    });

    writeSubdomainQueue([subdomainEntry, ...filteredSubList]);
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
  buildRegionalMeanBullet,
  resolveCommissionerName,
  resolveCommissionerProfile,
  loadCommissionersRegistry
};
