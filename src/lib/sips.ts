/** SIPS Standard photometry file parsing + VSNET/AAVSO builders (shared by the Tools page and MCP). */

/** Convert Julian Date to UTC Date (Meeus). */
export function sipsJdToDate(jd: number): Date {
  const J = jd + 0.5;
  const Z = Math.floor(J);
  const F = J - Z;
  let A = Z;
  if (Z >= 2299161) {
    const alpha = Math.floor((Z - 1867216.25) / 36524.25);
    A = Z + 1 + alpha - Math.floor(alpha / 4);
  }
  const B = A + 1524;
  const C = Math.floor((B - 122.1) / 365.25);
  const D = Math.floor(365.25 * C);
  const E = Math.floor((B - D) / 30.6001);
  const dayF = B - D - Math.floor(30.6001 * E) + F;
  const day = Math.floor(dayF);
  const dayFrac = dayF - day;
  const month = E < 14 ? E - 1 : E - 13;
  const year = month > 2 ? C - 4716 : C - 4715;
  const totalSec = Math.round(dayFrac * 86400);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return new Date(Date.UTC(year, month - 1, day, h, m, s));
}

export function vsnetDateFromJD(jd: number): string {
  const d = sipsJdToDate(jd);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = d.getUTCDate();
  const frac = (d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600) / 24;
  const dayWithFrac = (day + frac).toFixed(3).padStart(6, "0");
  return `${y}${mo}${dayWithFrac}`;
}

/** Inverse of {@link vsnetDateFromJD}: parse a VSNET date token (YYYYMMDD.DDD, UT) into a Julian Date. */
export function vsnetDateToJD(token: string): number | null {
  const m = token.trim().match(/^(\d{4})(\d{2})(\d{1,2}(?:\.\d+)?)$/);
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const dayFrac = parseFloat(m[3]);
  if (month < 1 || month > 12 || dayFrac < 1 || dayFrac >= 32) return null;
  let y = year;
  let mo = month;
  if (mo <= 2) { y -= 1; mo += 12; }
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (mo + 1)) + dayFrac + B - 1524.5;
}

export interface SipsRow { jd: number; mag: number; err: number }
export interface SipsParsed {
  rows: SipsRow[];
  varName: string | null;
  filter: string | null;
  errors: string[];
}

export function parseSIPS(
  text: string,
  msgs: { minCols: (line: number) => string; nonNumeric: (line: number) => string } = {
    minCols: (n) => `Line ${n}: at least 2 columns required`,
    nonNumeric: (n) => `Line ${n}: non-numeric JD or magnitude`,
  },
): SipsParsed {
  const rows: SipsRow[] = [];
  const errors: string[] = [];
  let varName: string | null = null;
  let filter: string | null = null;
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    if (line.startsWith("#")) {
      const mVar = line.match(/VAR\s*Name\s*:\s*(.+?)\s*$/i);
      if (mVar) varName = mVar[1].trim();
      const mFil = line.match(/Filter\s*:\s*([^\s]+)/i);
      if (mFil) filter = mFil[1].trim();
      return;
    }
    const parts = line.split(/[\s,;]+/);
    if (parts.length < 2) { errors.push(msgs.minCols(i + 1)); return; }
    const jd = parseFloat(parts[0]);
    const mag = parseFloat(parts[1]);
    const err = parts.length >= 3 ? parseFloat(parts[2]) : NaN;
    if (!Number.isFinite(jd) || !Number.isFinite(mag)) {
      errors.push(msgs.nonNumeric(i + 1));
      return;
    }
    rows.push({ jd, mag, err: Number.isFinite(err) ? err : 0 });
  });
  return { rows, varName, filter, errors };
}

export function vsnetFilter(f: string | null): string {
  if (!f) return "C";
  const key = f.toUpperCase();
  const map: Record<string, string> = {
    V: "V", B: "B", R: "R", I: "I", U: "U",
    TR: "TR", TG: "TG", TB: "TB",
    CV: "CV", CR: "CR", CBB: "CBB",
    LPR: "CV", CLEAR: "C", CLR: "C", NONE: "C",
  };
  return map[key] ?? key;
}

export function buildVSNETFromSIPS(
  rows: SipsRow[],
  starCode: string,
  obsCode: string,
  filter: string | null,
): string {
  const code = starCode.trim().padEnd(8, " ");
  const obs = obsCode.trim();
  const filt = vsnetFilter(filter);
  const out: string[] = [];
  for (const r of rows) {
    const dateStr = vsnetDateFromJD(r.jd);
    const magStr = r.mag.toFixed(4).padStart(7, " ");
    out.push(`${code} ${dateStr} ${magStr} ${obs} ${filt}`);
  }
  return out.join("\n") + (out.length ? "\n" : "");
}

const AAVSO_FILTER_MAP: Record<string, string> = {
  V: "V", B: "B", R: "R", I: "I", U: "U",
  TR: "TR", TG: "TG", TB: "TB",
  CV: "CV", CR: "CR", CBB: "CBB",
  LPR: "CV",
  CLEAR: "CV", CLR: "CV", NONE: "CV",
};

export function aavsoFilter(f: string | null): string {
  if (!f) return "CV";
  const key = f.toUpperCase();
  return AAVSO_FILTER_MAP[key] ?? key;
}

export function buildAAVSOFromSIPS(
  rows: SipsRow[],
  aavsoCode: string,
  obsCode: string,
  filter: string | null,
  chartId: string,
): string {
  const header = [
    "#TYPE=Extended",
    `#OBSCODE=${obsCode.trim()}`,
    "#SOFTWARE=Visual-Astro (japysoft)",
    "#DELIM=,",
    "#DATE=JD",
    "#OBSTYPE=CCD",
  ].join("\n");
  const filt = aavsoFilter(filter);
  const chart = chartId.trim() || "na";
  const body: string[] = [];
  for (const r of rows) {
    body.push([
      aavsoCode.trim(),
      r.jd.toFixed(6),
      r.mag.toFixed(4),
      r.err > 0 ? r.err.toFixed(4) : "na",
      filt,
      "NO",
      "STD",
      "ENSEMBLE", "na", "na", "na",
      "na",
      "na",
      chart,
      "na",
    ].join(","));
  }
  return header + "\n" + body.join("\n") + "\n";
}

export interface VsnetRow {
  starCode: string;
  jd: number;
  mag: number;
  fainterThan: boolean;
  obsCode: string | null;
  filter: string | null;
}

export interface VsnetParsed {
  rows: VsnetRow[];
  errors: string[];
}

/** Parse a VSNET-format observation file: `CODE YYYYMMDD.DDD MAG OBSCODE [FILTER]` per line. */
export function parseVSNET(
  text: string,
  msgs: { badLine: (line: number) => string } = {
    badLine: (n) => `Line ${n}: unrecognized VSNET row`,
  },
): VsnetParsed {
  const rows: VsnetRow[] = [];
  const errors: string[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const parts = line.split(/\s+/);
    if (parts.length < 3) { errors.push(msgs.badLine(i + 1)); return; }
    const [starCode, dateToken, magToken, obsToken, filterToken] = parts;
    const jd = vsnetDateToJD(dateToken);
    const fainterThan = magToken.startsWith("<");
    const mag = parseFloat(fainterThan ? magToken.slice(1) : magToken);
    if (jd == null || !Number.isFinite(mag)) { errors.push(msgs.badLine(i + 1)); return; }
    rows.push({
      starCode: starCode.trim(),
      jd,
      mag,
      fainterThan,
      obsCode: obsToken?.trim() || null,
      filter: filterToken ?? null,
    });
  });
  return { rows, errors };
}

export function buildAAVSOFromVSNET(
  rows: VsnetRow[],
  aavsoCode: string,
  obsCode: string,
  chartId: string,
): string {
  const header = [
    "#TYPE=Extended",
    `#OBSCODE=${obsCode.trim()}`,
    "#SOFTWARE=Visual-Astro (japysoft)",
    "#DELIM=,",
    "#DATE=JD",
    "#OBSTYPE=CCD",
  ].join("\n");
  const chart = chartId.trim() || "na";
  const body: string[] = [];
  for (const r of rows) {
    const magStr = (r.fainterThan ? "<" : "") + r.mag.toFixed(4);
    body.push([
      aavsoCode.trim(),
      r.jd.toFixed(6),
      magStr,
      "na",
      aavsoFilter(r.filter),
      "NO",
      "STD",
      "ENSEMBLE", "na", "na", "na",
      "na",
      "na",
      chart,
      "na",
    ].join(","));
  }
  return header + "\n" + body.join("\n") + "\n";
}
export interface AavsoRow {
  starCode: string;
  jd: number;
  mag: number;
  fainterThan: boolean;
  /** null when the source row's MERR was "na"/blank — a genuinely unknown
   *  uncertainty, not a measured zero. */
  err: number | null;
  filter: string | null;
  /** true for AAVSO Visual (non-extended) rows, which carry no filter column. */
  visual?: boolean;
  /** Per-row observer code, only present in column-header (CSV) files. */
  obsCode?: string;
}

export interface AavsoParsed {
  rows: AavsoRow[];
  obsCode: string | null;
  errors: string[];
}

/** AAVSO band names used by column-header (CSV) files, mapped to the short filter codes. */
const AAVSO_BAND_NAMES: Record<string, string> = {
  "TRI-COLOR GREEN": "TG", "TRI-COLOR BLUE": "TB", "TRI-COLOR RED": "TR",
  "JOHNSON U": "U", "JOHNSON B": "B", "JOHNSON V": "V",
  "COUSINS R": "R", "COUSINS I": "I",
};

/** Column names of a `#,target,auid,jd,mag,...` header line, or null if the line is not one.
 *  Data rows have no counterpart for the leading `#` cell, so it is dropped. */
function csvColumns(line: string): string[] | null {
  const cols = line.replace(/^#\s*,?/, "").split(",").map((c) => c.trim().toLowerCase());
  return ["target", "jd", "mag"].every((c) => cols.includes(c)) ? cols : null;
}

/** Parse an AAVSO Extended-format file (as produced by {@link buildAAVSOFromSIPS} /
 *  {@link buildAAVSOFromVSNET}): `#`-prefixed header lines, then comma-delimited rows
 *  `STARID,JD,MAG,MERR,FILTER,TRANS,MTYPE,CNAME,CMAG,KNAME,KMAG,AMASS,GROUP,CHART,NOTES`. */
export function parseAAVSO(
  text: string,
  msgs: { badLine: (line: number) => string } = {
    badLine: (n) => `Line ${n}: unrecognized AAVSO row`,
  },
): AavsoParsed {
  const rows: AavsoRow[] = [];
  const errors: string[] = [];
  let obsCode: string | null = null;
  let visual = false;
  let delim = ",";
  let columns: string[] | null = null;
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    if (line.startsWith("#")) {
      const header = csvColumns(line);
      if (header) { columns = header; return; }
      // Spreadsheet exports pad every header line with trailing commas (e.g. "#OBSCODE=DPV,,,,").
      const hdr = line.replace(/[,\s]+$/, "");
      const mObs = hdr.match(/^#OBSCODE\s*=\s*(.+?)\s*$/i);
      if (mObs) obsCode = mObs[1].trim();
      const mType = hdr.match(/^#TYPE\s*=\s*(.+?)\s*$/i);
      if (mType) visual = mType[1].trim().toLowerCase() === "visual";
      const mDelim = line.match(/^#DELIM\s*=\s*(.+?)\s*$/i);
      if (mDelim) {
        const d = mDelim[1].trim().toLowerCase().replace(/,+$/, "") || ",";
        delim = d === "tab" || d === "\\t" ? "\t" : d === "space" ? " " : d === "comma" ? "," : d[0] ?? ",";
      }
      return;
    }
    if (columns) {
      const cells = line.split(",");
      const cell = (name: string) => cells[columns!.indexOf(name)]?.trim() ?? "";
      const starCode = cell("target");
      const jd = Number(cell("jd"));
      const magToken = cell("mag");
      const mag = Number(magToken.replace(/^</, ""));
      // Number("") is 0, so empty cells have to be rejected explicitly.
      if (!starCode || !cell("jd") || !magToken || !Number.isFinite(jd) || !Number.isFinite(mag)) {
        errors.push(msgs.badLine(i + 1));
        return;
      }
      const uncertainty = parseFloat(cell("uncertainty"));
      const band = cell("band");
      const observer = cell("observer");
      const isVisual = /^vis(\.|ual)?$/i.test(band);
      rows.push({
        starCode,
        jd,
        mag,
        fainterThan: magToken.startsWith("<") || /^(true|1)$/i.test(cell("fainterthan")),
        err: Number.isFinite(uncertainty) ? uncertainty : null,
        filter: isVisual ? null : AAVSO_BAND_NAMES[band.toUpperCase()] ?? (band || null),
        ...(isVisual ? { visual: true } : {}),
        ...(observer ? { obsCode: observer } : {}),
      });
      return;
    }
    // Visual (non-extended) rows: STARID,DATE,MAGNITUDE,COMMENTCODE,COMMENTS,... —
    // no MERR/FILTER columns, so only the first three fields are required.
    const parts = line.split(delim);
    if (parts.length < (visual ? 3 : 5)) { errors.push(msgs.badLine(i + 1)); return; }
    const [starCode, jdToken, magToken, errToken = "na", filterToken] = visual ? [parts[0], parts[1], parts[2]] : parts;
    const jd = parseFloat(jdToken);
    const fainterThan = magToken.trim().startsWith("<");
    const mag = parseFloat(fainterThan ? magToken.trim().slice(1) : magToken);
    if (!Number.isFinite(jd) || !Number.isFinite(mag)) { errors.push(msgs.badLine(i + 1)); return; }
    const errTrim = errToken.trim().toLowerCase();
    const errParsed = errTrim === "na" || errTrim === "" ? null : parseFloat(errToken);
    rows.push({
      starCode: starCode.trim(),
      jd,
      mag,
      fainterThan,
      err: errParsed !== null && Number.isFinite(errParsed) ? errParsed : null,
      filter: filterToken?.trim() || null,
      ...(visual ? { visual: true } : {}),
    });
  });
  if (!obsCode) {
    const observers = new Set(rows.map((r) => r.obsCode).filter(Boolean));
    if (observers.size > 0) obsCode = Array.from(observers).join(", ");
  }
  return { rows, obsCode, errors };
}

/** `starCode` is either one VSNET code for every row, or a map from the AAVSO STARID
 *  to its VSNET code (for files with several stars). Rows without a code are skipped. */
export function buildVSNETFromAAVSO(
  rows: AavsoRow[],
  starCode: string | Record<string, string>,
  obsCode: string,
): string {
  const obs = obsCode.trim();
  const out: string[] = [];
  for (const r of rows) {
    const raw = typeof starCode === "string" ? starCode : starCode[r.starCode];
    if (!raw || !raw.trim()) continue;
    const code = raw.trim().padEnd(8, " ");
    const dateStr = vsnetDateFromJD(r.jd);
    const magToken = (r.fainterThan ? "<" : "") + r.mag.toFixed(4);
    const magStr = magToken.padStart(7, " ");
    out.push(`${code} ${dateStr} ${magStr} ${r.obsCode ?? obs}${r.visual ? "" : ` ${vsnetFilter(r.filter)}`}`);
  }
  return out.join("\n") + (out.length ? "\n" : "");
}

export function buildThreeColFromAAVSO(rows: AavsoRow[]): string {
  const out: string[] = [];
  for (const r of rows) {
    const magToken = (r.fainterThan ? "<" : "") + r.mag.toFixed(4);
    const errToken = r.err !== null ? r.err.toFixed(4) : "NA";
    out.push(`${r.jd.toFixed(6)} ${magToken} ${errToken}`);
  }
  return out.join("\n") + (out.length ? "\n" : "");
}
