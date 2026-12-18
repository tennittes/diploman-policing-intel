import fs from 'fs';
import path from 'path';

const MONTH_FOLDERS = [
  'jan', 'feb', 'mar', 'apr', 'may', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec'
];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

function getMonthFolderForDate(dateObj) {
  return `${MONTH_FOLDERS[dateObj.getUTCMonth()]}${dateObj.getUTCFullYear()}`;
}

function formatSps(rawSps) {
  if (rawSps === undefined || rawSps === null || rawSps === '') return '0.0';
  const num = Number(rawSps);
  return Number.isNaN(num) ? String(rawSps) : num.toFixed(1);
}

function safeDateString(rawDate, fallbackIsoDate) {
  if (!rawDate) return fallbackIsoDate;
  const parsed = new Date(rawDate);
  return Number.isNaN(parsed.getTime()) ? fallbackIsoDate : String(rawDate);
}

function resolveMasterPath(explicitMaster, now) {
  if (explicitMaster && fs.existsSync(explicitMaster)) {
    return explicitMaster;
  }

  const currentMonthFile = path.join(getMonthFolderForDate(now), 'master-data.json');
  if (fs.existsSync(currentMonthFile)) {
    return currentMonthFile;
  }

  const fallbackCandidates = ['data/master-data.json', 'master-data.json'];
  for (const candidate of fallbackCandidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  const entries = fs.readdirSync('.', { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^[a-z]{3}\d{4}$/i.test(d.name))
    .map((d) => d.name)
    .sort()
    .reverse();

  for (const folder of entries) {
    const candidate = path.join(folder, 'master-data.json');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

function extractRecords(parsedData) {
  if (Array.isArray(parsedData)) return parsedData;
  if (!parsedData || typeof parsedData !== 'object') return [];
  if (Array.isArray(parsedData.globalCodeData_B4)) return parsedData.globalCodeData_B4;
  if (Array.isArray(parsedData.records)) return parsedData.records;
  if (Array.isArray(parsedData.items)) return parsedData.items;
  return [];
}

function runTicker() {
  const args = parseArgs(process.argv.slice(2));
  const now = args.date ? new Date(`${args.date}T00:00:00Z`) : new Date();
  const safeNow = Number.isNaN(now.getTime()) ? new Date() : now;
  const fallbackIsoDate = args.date || safeNow.toISOString().split('T')[0];

  const dir = 'data';
  const outputPath = path.join(dir, 'live-ticker-feed.json');
  let previousItems = [];
  if (fs.existsSync(outputPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
      if (Array.isArray(existing.items)) {
        previousItems = existing.items;
      }
    } catch {
      previousItems = [];
    }
  }

  const masterPath = resolveMasterPath(args.master, safeNow);
  const headlines = [];

  if (masterPath) {
    const rawContent = fs.readFileSync(masterPath, 'utf8');
    const policeData = JSON.parse(rawContent);
    const records = extractRecords(policeData);

    for (const rec of records) {
      if (!rec || typeof rec !== 'object') continue;
      const stateName = rec.stateName || rec.state || rec.jurisdiction || 'State';
      const controlRating =
        (rec.metrics && rec.metrics.controlRating) ||
        rec.controlRating ||
        'ACTIVE';
      const rawSps = rec.metrics ? rec.metrics.sps : rec.sps;
      const spsNum = Number(rawSps);
      const sps = formatSps(rawSps);
      const headlineText = rec.headline || rec.summary || 'Operational telemetry update compiled.';
      const itemDate = safeDateString(rec.incidenceDate || rec.date || rec.run_date_utc, fallbackIsoDate);

      const normalizedRating = String(controlRating).trim().toUpperCase();
      const normalizedHeadline = String(headlineText).toUpperCase();
      const isDormantBaseline =
        (Number.isFinite(spsNum) && spsNum === 4.0) ||
        normalizedRating === 'BASIC CONTROL' ||
        normalizedRating === 'DORMANT' ||
        normalizedHeadline.includes('UNDER REGISTERED BASELINE TELEMETRY') ||
        normalizedHeadline.includes('NO QUALIFYING REPORT');

      if (isDormantBaseline) continue;

      headlines.push({
        date: itemDate,
        category: 'POLICING INTELLIGENCE',
        text: `${stateName} Command (${controlRating} - SPS: ${sps}): ${headlineText}`,
        url: '/p/state-policing-intelligence.html'
      });
    }
  }

  headlines.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const finalItems = headlines.length > 0 ? headlines.slice(0, 20) : previousItems;

  if (finalItems.length === 0) {
    console.error(`No policing records found (masterPath=${masterPath || 'none'}) and no prior ticker items available.`);
    process.exit(1);
  }

  const tickerOutput = {
    lastUpdated: new Date().toISOString(),
    sourceFile: masterPath || 'previous_feed',
    items: finalItems
  };

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(outputPath, JSON.stringify(tickerOutput, null, 2));
  console.log(`Updated ${outputPath} with ${finalItems.length} item(s) from ${tickerOutput.sourceFile}.`);
}

runTicker();
