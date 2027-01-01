import { describe, it, expect } from "vitest";
import {
  vsnetDateFromJD,
  vsnetDateToJD,
  parseVSNET,
  buildAAVSOFromVSNET,
  parseSIPS,
  buildAAVSOFromSIPS,
  parseAAVSO,
  buildVSNETFromAAVSO,
  buildThreeColFromAAVSO,
} from "@/lib/sips";

describe("vsnetDateToJD", () => {
  it("round-trips vsnetDateFromJD", () => {
    const jd = 2461204.898287;
    const token = vsnetDateFromJD(jd);
    expect(vsnetDateToJD(token)).toBeCloseTo(jd, 3);
  });

  it("returns null for garbage input", () => {
    expect(vsnetDateToJD("not-a-date")).toBeNull();
    expect(vsnetDateToJD("202413.5")).toBeNull();
  });
});

describe("parseVSNET", () => {
  it("parses a standard VSNET row", () => {
    const { rows, errors } = parseVSNET("DRADO    20240115.234   9.8234 DPV V");
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
    expect(rows[0].starCode).toBe("DRADO");
    expect(rows[0].obsCode).toBe("DPV");
    expect(rows[0].mag).toBeCloseTo(9.8234, 4);
    expect(rows[0].fainterThan).toBe(false);
    expect(rows[0].filter).toBe("V");
  });

  it("recognizes a fainter-than magnitude prefixed with '<'", () => {
    const { rows } = parseVSNET("DRADO    20240115.234   <11.5 DPV V");
    expect(rows[0].fainterThan).toBe(true);
    expect(rows[0].mag).toBeCloseTo(11.5, 4);
  });

  it("ignores blank lines and comments", () => {
    const { rows, errors } = parseVSNET("# a comment\n\nDRADO 20240115.234 9.8 DPV V");
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(1);
  });

  it("reports an error for an unparsable row", () => {
    const { rows, errors } = parseVSNET("just two tokens");
    expect(rows).toHaveLength(0);
    expect(errors).toHaveLength(1);
  });
});

describe("buildAAVSOFromVSNET", () => {
  it("emits AAVSO Extended rows with the fainter-than prefix preserved", () => {
    const { rows } = parseVSNET("DRADO 20240115.234 <11.5 DPV V\nDRADO 20240116.512 9.9 DPV V");
    const text = buildAAVSOFromVSNET(rows, "DODRA", "DPV", "X12345");
    expect(text).toContain("#TYPE=Extended");
    expect(text).toContain("#OBSCODE=DPV");
    const lines = text.trim().split("\n").filter((l) => !l.startsWith("#"));
    expect(lines).toHaveLength(2);
    expect(lines[0].split(",")[0]).toBe("DODRA");
    expect(lines[0].split(",")[2]).toBe("<11.5000");
    expect(lines[0].split(",")[13]).toBe("X12345");
  });
});

describe("ASCII 3-column input reused for AAVSO output", () => {
  it("parses a headerless 3-column file and builds AAVSO Extended with a manual filter", () => {
    const parsed = parseSIPS("2461204.398287 2.4923 0.0256\n2461205.412001 2.5011 0.0201");
    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.filter).toBeNull();
    const text = buildAAVSOFromSIPS(parsed.rows, "DODRA", "DPV", "V", "");
    const lines = text.trim().split("\n").filter((l) => !l.startsWith("#"));
    expect(lines).toHaveLength(2);
    expect(lines[0].split(",")[4]).toBe("V");
  });
});

describe("parseAAVSO", () => {
  const sample = [
    "#TYPE=Extended",
    "#OBSCODE=DPV",
    "#SOFTWARE=Visual-Astro (japysoft)",
    "#DELIM=,",
    "#DATE=JD",
    "#OBSTYPE=CCD",
    "DODRA,2461204.398287,9.8234,0.0256,V,NO,STD,ENSEMBLE,na,na,na,na,na,X12345,na",
    "DODRA,2461205.412001,<11.5,na,V,NO,STD,ENSEMBLE,na,na,na,na,na,X12345,na",
  ].join("\n");

  it("ignores trailing commas padding the # header lines (spreadsheet export)", () => {
    const pad = ",,,,,,,,,,,,,,";
    const text = [
      `#TYPE=Extended${pad}`,
      `#OBSCODE=DPV${pad}`,
      `#DELIM=${pad}`,
      `#DATE=JD${pad}`,
      "V838 Mon,2461406.425740,13.344,0.056,TG,NO,STD,ENSEMBLE,na,na,na,na,na,na,na",
    ].join("\n");
    const res = parseAAVSO(text);
    expect(res.obsCode).toBe("DPV");
    expect(res.errors).toEqual([]);
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].mag).toBeCloseTo(13.344);
  });

  it("extracts the observer code from the #OBSCODE header", () => {
    const { obsCode } = parseAAVSO(sample);
    expect(obsCode).toBe("DPV");
  });

  it("parses each body row, including a fainter-than magnitude and an 'na' error", () => {
    const { rows, errors } = parseAAVSO(sample);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ starCode: "DODRA", mag: 9.8234, err: 0.0256, filter: "V", fainterThan: false });
    expect(rows[1]).toMatchObject({ starCode: "DODRA", mag: 11.5, err: null, fainterThan: true });
  });

  it("reads a column-header CSV by column name", () => {
    const csv = [
      "#,target,auid,jd,mag,uncertainty,fainterthan,band,type,observer,airmass",
      "BL Lac,000-BCP-832,2461399.355673,13.387,0.033,False,Tri-Color Green,CCD,DPV,1.5084",
      "OJ 287,000-BBQ-026,2461399.54103,14.617,,True,Tri-Color Green,CCD,DPV,1.1852",
    ].join("\n");
    const { rows, obsCode, errors } = parseAAVSO(csv);
    expect(errors).toEqual([]);
    expect(obsCode).toBe("DPV");
    expect(rows[0]).toMatchObject({ starCode: "BL Lac", jd: 2461399.355673, mag: 13.387, err: 0.033, filter: "TG", fainterThan: false });
    expect(rows[1]).toMatchObject({ starCode: "OJ 287", mag: 14.617, err: null, fainterThan: true });
    expect(buildVSNETFromAAVSO(rows, { "BL Lac": "LACBL" }, "")).toMatch(/^LACBL {4}\d{8}\.\d{3} 13\.3870 DPV TG\n$/);
  });

  it("reports an error for a row with too few fields", () => {
    const { rows, errors } = parseAAVSO("DODRA,2461204.398287,9.8234");
    expect(rows).toHaveLength(0);
    expect(errors).toHaveLength(1);
  });

  it("round-trips through buildAAVSOFromVSNET", () => {
    const { rows: vsnetRows } = parseVSNET("DRADO 20240115.234 <11.5 DPV V\nDRADO 20240116.512 9.9 DPV V");
    const aavsoText = buildAAVSOFromVSNET(vsnetRows, "DODRA", "DPV", "X12345");
    const { rows, obsCode } = parseAAVSO(aavsoText);
    expect(obsCode).toBe("DPV");
    expect(rows).toHaveLength(2);
    expect(rows[0].fainterThan).toBe(true);
    expect(rows[0].mag).toBeCloseTo(11.5, 4);
    expect(rows[1].mag).toBeCloseTo(9.9, 4);
  });
});

describe("buildVSNETFromAAVSO", () => {
  it("emits VSNET rows, preserving the fainter-than prefix", () => {
    const { rows } = parseAAVSO(
      "DODRA,2461204.398287,<11.5,na,V,NO,STD,ENSEMBLE,na,na,na,na,na,na,na\n" +
        "DODRA,2461205.412001,9.9,0.01,V,NO,STD,ENSEMBLE,na,na,na,na,na,na,na",
    );
    const text = buildVSNETFromAAVSO(rows, "DRADO", "DPV");
    const lines = text.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(`DRADO    ${vsnetDateFromJD(2461204.398287)} <11.5000 DPV V`);
    expect(lines[1]).toBe(`DRADO    ${vsnetDateFromJD(2461205.412001)}  9.9000 DPV V`);
  });
});

describe("buildThreeColFromAAVSO", () => {
  it("emits plain JD/mag/err rows, preserving the fainter-than prefix and a missing error as 'NA'", () => {
    const { rows } = parseAAVSO(
      "DODRA,2461204.398287,<11.5,na,V,NO,STD,ENSEMBLE,na,na,na,na,na,na,na\n" +
        "DODRA,2461205.412001,9.9,0.0123,V,NO,STD,ENSEMBLE,na,na,na,na,na,na,na",
    );
    const text = buildThreeColFromAAVSO(rows);
    const lines = text.trim().split("\n");
    expect(lines).toEqual([
      "2461204.398287 <11.5000 NA",
      "2461205.412001 9.9000 0.0123",
    ]);
  });
});

describe("AAVSO Visual (non-extended) and multi-star files", () => {
  const visual = [
    "#TYPE=Visual",
    "#OBSCODE=DPV",
    "#DELIM=,",
    "#DATE=JD",
    "#OBSTYPE=Visual",
    "RZ CAS,2461204.398287,9.8,,,000,001,X1,",
    "SS CYG,2461205.412001,<11.5,,,000,001,X2,",
  ].join("\n");

  it("parses Visual rows (no MERR/FILTER columns) for several stars", () => {
    const { rows, errors } = parseAAVSO(visual);
    expect(errors).toEqual([]);
    expect(rows.map((r) => r.starCode)).toEqual(["RZ CAS", "SS CYG"]);
    expect(rows[1].fainterThan).toBe(true);
  });

  it("builds VSNET with a per-star code map and no filter column for Visual rows", () => {
    const { rows, obsCode } = parseAAVSO(visual);
    const out = buildVSNETFromAAVSO(rows, { "RZ CAS": "RZCAS", "SS CYG": "SSCYG" }, obsCode ?? "");
    const lines = out.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0].startsWith("RZCAS   ")).toBe(true);
    expect(lines[1].startsWith("SSCYG   ")).toBe(true);
    expect(lines[0].trimEnd().endsWith("DPV")).toBe(true);
  });
});
