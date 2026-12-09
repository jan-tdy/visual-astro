import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Check, Sparkles, Database, RefreshCw, Lock, Upload, Copy, Cpu, TriangleAlert, LineChart as LineChartIcon, FileText, ScanLine, ShieldAlert, Satellite } from "lucide-react";
import { toast } from "sonner";
import { useSubscription } from "@/hooks/useSubscription";
import { usePrefs, SUBMISSION_PORTALS } from "@/hooks/usePrefs";
import { useProfile } from "@/hooks/useProfile";
import { useI18n } from "@/hooks/useI18n";
import { fetchAllRows } from "@/lib/supabaseFetchAll";
import { LocationManager } from "@/components/pozor/LocationManager";
import { usePozorSettings } from "@/components/pozor/shared";
import type { NightAnchor } from "@/lib/pozor";

export default function Settings() {
  const { user } = useAuth();
  const { t } = useI18n();
  const { isPlusActive } = useSubscription();
  const { prefs, update: setPrefs } = usePrefs();
  const { settings: pozor, setSettings: setPozor } = usePozorSettings();
  const { refresh: refreshProfile } = useProfile();
  const [obsCode, setObsCode] = useState("DPV");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const mcpUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/mcp`;
  const [usage, setUsage] = useState<{
    bytes: number;
    counts: { stars: number; sessions: number; observations: number; promOverrides: number };
    loading: boolean;
  }>({ bytes: 0, counts: { stars: 0, sessions: 0, observations: 0, promOverrides: 0 }, loading: false });
  const [limitMb, setLimitMb] = useState(400);
  const [telescopeLinked, setTelescopeLinked] = useState<boolean | null>(null);
  const [telescopeCode, setTelescopeCode] = useState("");
  const [telescopeLinking, setTelescopeLinking] = useState(false);

  const checkTelescopeLink = async () => {
    if (!user) return;
    const { count } = await supabase
      .from("telescope_links")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("revoked_at", null);
    setTelescopeLinked((count ?? 0) > 0);
  };

  useEffect(() => { if (user) checkTelescopeLink(); }, [user]);

  const linkTelescope = async () => {
    if (!/^\d{6}$/.test(telescopeCode.trim())) {
      toast.error(t("settings.telescope.invalidCode"));
      return;
    }
    setTelescopeLinking(true);
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/telescope-pair-claim`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({ code: telescopeCode.trim() }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error || t("japyscope.loadError"));
      toast.success(t("settings.telescope.linkSuccess"));
      setTelescopeCode("");
      setTelescopeLinked(true);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setTelescopeLinking(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    supabase
      .from("profiles")
      .select("obs_code, display_name")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setObsCode(data.obs_code);
          setDisplayName(data.display_name ?? "");
        }
      });
  }, [user]);

  const save = async () => {
    if (!user) return;
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ obs_code: obsCode, display_name: displayName.trim() || null })
      .eq("user_id", user.id);
    setBusy(false);
    if (error) toast.error(error.message);
    else {
      toast.success(t("settings.saved"));
      refreshProfile();
    }
  };

  const computeUsage = async () => {
    if (!user) return;
    setUsage((u) => ({ ...u, loading: true }));
    // Paginated fetch — PostgREST caps a single request at ~1000 rows, so an active
    // observer's stars/sessions/observations were silently undercounted without this.
    const [stars, sessions, observations, profile, limitBytes] = await Promise.all([
      fetchAllRows<Record<string, unknown>>((from, to) => supabase.from("stars").select("*").eq("user_id", user.id).range(from, to)),
      fetchAllRows<Record<string, unknown>>((from, to) => supabase.from("sessions").select("*").eq("user_id", user.id).range(from, to)),
      fetchAllRows<Record<string, unknown>>((from, to) => supabase.from("observations").select("*").eq("user_id", user.id).range(from, to)),
      supabase.from("profiles").select("*").eq("user_id", user.id),
      supabase.rpc("user_storage_limit_bytes", { _user_id: user.id }),
    ]);
    if (typeof limitBytes.data === "number") setLimitMb(Math.round(limitBytes.data / 1024 / 1024));
    const enc = new TextEncoder();
    const sz = (x: any) => enc.encode(JSON.stringify(x ?? [])).length;
    let promBytes = 0;
    try {
      const raw = localStorage.getItem("prom_overrides_v1");
      if (raw) promBytes = enc.encode(raw).length;
    } catch { /* storage unavailable */ }
    const promCount = (() => {
      try {
        const raw = localStorage.getItem("prom_overrides_v1");
        return raw ? Object.keys(JSON.parse(raw)).length : 0;
      } catch { return 0; }
    })();
    const bytes = sz(stars.data) + sz(sessions.data) + sz(observations.data) + sz(profile.data) + promBytes;
    setUsage({
      bytes,
      counts: {
        stars: stars.data.length,
        sessions: sessions.data.length,
        observations: observations.data.length,
        promOverrides: promCount,
      },
      loading: false,
    });
  };

  useEffect(() => { if (user) computeUsage(); }, [user]);

  const fmtBytes = (n: number) => {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(2)} MB`;
    return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
  };

  const LIMIT_BYTES = limitMb * 1024 * 1024;

  return (
    <AppShell>
      <div className="container mx-auto px-4 py-8 max-w-6xl">
        <h1 className="text-2xl font-semibold mb-6">{t("settings.title")}</h1>
        <Tabs defaultValue="general" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="general">{t("settings.tab.general")}</TabsTrigger>
            <TabsTrigger value="billing">{t("settings.tab.billing")}</TabsTrigger>
            <TabsTrigger value="mcp">{t("settings.tab.mcp")}</TabsTrigger>
          </TabsList>

          <TabsContent value="general">
            <div className="columns-1 lg:columns-2 xl:columns-3 gap-4 [&>*]:mb-4 [&>*]:break-inside-avoid">
            <Card className="p-6 space-y-5">
          <div>
            <Label htmlFor="displayName">{t("settings.displayName")}</Label>
            <Input id="displayName" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            <p className="text-xs text-muted-foreground mt-1">{t("settings.displayNameHint")}</p>
          </div>
          <div>
            <Label htmlFor="obs">{t("settings.obsCode")}</Label>
            <Input id="obs" value={obsCode} onChange={(e) => setObsCode(e.target.value)} />
            <p className="text-xs text-muted-foreground mt-1">{t("settings.obsCodeHint")}</p>
          </div>
          <Button onClick={save} disabled={busy}>{t("settings.save")}</Button>
            </Card>

            <Card className="p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Satellite className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-lg font-semibold">{t("settings.telescope.title")}</h2>
              </div>
              <p className="text-sm text-muted-foreground">{t("settings.telescope.desc")}</p>
              {telescopeLinked ? (
                <Badge variant="outline" className="gap-1">
                  <Check className="h-3 w-3" />
                  {t("settings.telescope.linked")}
                </Badge>
              ) : (
                <>
                  <p className="text-xs text-muted-foreground">{t("settings.telescope.notLinked")}</p>
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <Label htmlFor="telescopeCode">{t("settings.telescope.codeLabel")}</Label>
                      <Input
                        id="telescopeCode"
                        value={telescopeCode}
                        placeholder={t("settings.telescope.codePh")}
                        maxLength={6}
                        onChange={(e) => setTelescopeCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      />
                    </div>
                    <Button onClick={linkTelescope} disabled={telescopeLinking} className="mt-6">
                      {telescopeLinking ? t("settings.telescope.linking") : t("settings.telescope.link")}
                    </Button>
                  </div>
                </>
              )}
            </Card>

            <Card className="p-6 space-y-5">
              <h2 className="text-lg font-semibold">{t("settings.comfort")}</h2>

              <div className="flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <Label htmlFor="autofill" className="flex items-center gap-2">
                    {t("settings.autofill")}
                    {!isPlusActive && (
                      <Badge variant="outline" className="rounded-full text-[10px] gap-1 px-2 py-0">
                        <Lock className="h-2.5 w-2.5" /> Plus
                      </Badge>
                    )}
                  </Label>
                  <p className="text-xs text-muted-foreground">{t("settings.autofillDesc")}</p>
                </div>
                <Switch
                  id="autofill"
                  checked={isPlusActive && prefs.autofillUtNow}
                  disabled={!isPlusActive}
                  onCheckedChange={(v) => setPrefs({ autofillUtNow: v })}
                />
              </div>

              <div className="flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <Label htmlFor="confirm">{t("settings.confirmDel")}</Label>
                  <p className="text-xs text-muted-foreground">{t("settings.confirmDelDesc")}</p>
                </div>
                <Switch
                  id="confirm"
                  checked={prefs.confirmDelete}
                  onCheckedChange={(v) => setPrefs({ confirmDelete: v })}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>{t("settings.autosaveDelay")}</Label>
                  <span className="text-xs font-mono text-muted-foreground">{prefs.autosaveDelayMs} ms</span>
                </div>
                <Slider
                  min={300}
                  max={2000}
                  step={100}
                  value={[prefs.autosaveDelayMs]}
                  onValueChange={([v]) => setPrefs({ autosaveDelayMs: v })}
                />
                <p className="text-xs text-muted-foreground">{t("settings.autosaveDesc")}</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="defcon" className="flex items-center gap-2">
                  {t("settings.defaultConst")}
                  {!isPlusActive && (
                    <Badge variant="outline" className="rounded-full text-[10px] gap-1 px-2 py-0">
                      <Lock className="h-2.5 w-2.5" /> Plus
                    </Badge>
                  )}
                </Label>
                <Select
                  value={prefs.defaultConstellation}
                  onValueChange={(v) => setPrefs({ defaultConstellation: v })}
                  disabled={!isPlusActive}
                >
                  <SelectTrigger id="defcon"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["AND","CAS","CAM","UMA","HER","DRA","CYG","ORI","GEM","LEO","AQL","SGE","PEG"].map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!isPlusActive && (
                  <p className="text-xs text-muted-foreground">
                    {t("settings.defaultConstHint")} <strong>Plus</strong>.
                  </p>
                )}
              </div>
            </Card>

            <Card className="p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-lg font-semibold">{t("settings.afterExport")}</h2>
                {!isPlusActive && (
                  <Badge variant="outline" className="rounded-full text-[10px] gap-1 px-2 py-0">
                    <Lock className="h-2.5 w-2.5" /> Plus
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground -mt-2">{t("settings.afterExportDesc")}</p>
              {!isPlusActive && (
                <p className="text-xs text-muted-foreground -mt-2">
                  {t("settings.plusOnly")} <strong>Plus</strong>.
                </p>
              )}

              {(["aavso", "vsnet"] as const).map((k) => (
                <div key={k} className="space-y-2 rounded-lg border border-border p-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-0.5 min-w-0">
                      <Label htmlFor={`portal-${k}`} className="uppercase">{k}</Label>
                      <p className="text-xs text-muted-foreground truncate">
                        {SUBMISSION_PORTALS[k].label}
                      </p>
                    </div>
                    <Switch
                      id={`portal-${k}`}
                      checked={isPlusActive && prefs.openPortalAfterExport[k]}
                      disabled={!isPlusActive}
                      onCheckedChange={(v) =>
                        setPrefs({
                          openPortalAfterExport: { ...prefs.openPortalAfterExport, [k]: v },
                        })
                      }
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      id={`portal-url-${k}`}
                      type="url"
                      placeholder={SUBMISSION_PORTALS[k].url}
                      value={prefs.portalUrls[k]}
                      onChange={(e) =>
                        setPrefs({
                          portalUrls: { ...prefs.portalUrls, [k]: e.target.value },
                        })
                      }
                      disabled={!isPlusActive || !prefs.openPortalAfterExport[k]}
                      className="font-mono text-xs"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setPrefs({
                          portalUrls: { ...prefs.portalUrls, [k]: SUBMISSION_PORTALS[k].url },
                        })
                      }
                      title={t("settings.resetUrl")}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </Card>

            <Card className="p-6 space-y-5">
              <div className="flex items-center gap-2">
                <TriangleAlert className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-lg font-semibold">{t("settings.magCheck")}</h2>
              </div>
              <p className="text-xs text-muted-foreground -mt-3">{t("settings.magCheckDesc")}</p>

              <div className="flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <Label htmlFor="magcheck">{t("settings.magCheckOn")}</Label>
                  <p className="text-xs text-muted-foreground">{t("settings.magCheckOnDesc")}</p>
                </div>
                <Switch
                  id="magcheck"
                  checked={prefs.magCheckEnabled}
                  onCheckedChange={(v) => setPrefs({ magCheckEnabled: v })}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>{t("settings.magTolerance")}</Label>
                  <span className="text-xs font-mono text-muted-foreground">
                    ± {prefs.magCheckTolerance.toFixed(1)} mag
                  </span>
                </div>
                <Slider
                  min={0.2}
                  max={5}
                  step={0.1}
                  value={[prefs.magCheckTolerance]}
                  disabled={!prefs.magCheckEnabled}
                  onValueChange={([v]) => setPrefs({ magCheckTolerance: v })}
                />
                <p className="text-xs text-muted-foreground">{t("settings.magToleranceDesc")}</p>
              </div>
            </Card>

            <Card className="p-6 space-y-5">
              <div className="flex items-center gap-2">
                <ScanLine className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-lg font-semibold">{t("settings.aiScanTuning")}</h2>
              </div>
              <p className="text-xs text-muted-foreground -mt-3">{t("settings.aiScanTuningDesc")}</p>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>{t("settings.compLabelThreshold")}</Label>
                  <span className="text-xs font-mono text-muted-foreground">
                    &gt; {prefs.compLabelThreshold} → ÷10
                  </span>
                </div>
                <Slider
                  min={15}
                  max={40}
                  step={1}
                  value={[prefs.compLabelThreshold]}
                  onValueChange={([v]) => setPrefs({ compLabelThreshold: v })}
                />
                <p className="text-xs text-muted-foreground">{t("settings.compLabelThresholdDesc")}</p>
              </div>
            </Card>

            <Card className="p-6 space-y-5">
              <div className="flex items-center gap-2">
                <LineChartIcon className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-lg font-semibold">{t("settings.nightRange")}</h2>
              </div>
              <p className="text-xs text-muted-foreground -mt-3">{t("settings.nightRangeDesc")}</p>

              <div className="space-y-2">
                <Label htmlFor="anchor">{t("settings.nightAnchor")}</Label>
                <Select
                  value={pozor.range.anchor}
                  onValueChange={(v) =>
                    setPozor({ ...pozor, range: { ...pozor.range, anchor: v as NightAnchor } })
                  }
                >
                  <SelectTrigger id="anchor"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(["sunset", "civil", "nautical", "night"] as const).map((a) => (
                      <SelectItem key={a} value={a}>{t(`settings.nightAnchor.${a}`)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {([
                ["padBeforeMinutes", "settings.nightPadBefore"],
                ["padAfterMinutes", "settings.nightPadAfter"],
              ] as const).map(([key, label]) => (
                <div key={key} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>{t(label)}</Label>
                    <span className="text-xs font-mono text-muted-foreground">{pozor.range[key]} min</span>
                  </div>
                  <Slider
                    min={0}
                    max={180}
                    step={5}
                    value={[pozor.range[key]]}
                    onValueChange={([v]) => setPozor({ ...pozor, range: { ...pozor.range, [key]: v } })}
                  />
                </div>
              ))}

              <p className="text-xs text-muted-foreground">
                {t("settings.nightRangePreview", {
                  before: pozor.range.padBeforeMinutes,
                  anchor: t(`settings.nightAnchor.${pozor.range.anchor}`),
                  after: pozor.range.padAfterMinutes,
                })}
              </p>

              <div className="flex items-start justify-between gap-4 pt-1 border-t">
                <div className="space-y-0.5 pt-4">
                  <Label htmlFor="pozorShowCurrentTime">{t("settings.pozorShowCurrentTime")}</Label>
                  <p className="text-xs text-muted-foreground">{t("settings.pozorShowCurrentTimeDesc")}</p>
                </div>
                <Switch
                  id="pozorShowCurrentTime"
                  className="mt-4"
                  checked={pozor.showCurrentTime}
                  onCheckedChange={(v) => setPozor({ ...pozor, showCurrentTime: v })}
                />
              </div>

              <div className="flex items-start justify-between gap-4 pt-1 border-t">
                <div className="space-y-0.5 pt-4">
                  <Label htmlFor="pozorActivityLogging">{t("settings.pozorActivityLogging")}</Label>
                  <p className="text-xs text-muted-foreground">{t("settings.pozorActivityLoggingDesc")}</p>
                </div>
                <Switch
                  id="pozorActivityLogging"
                  className="mt-4"
                  checked={prefs.pozorActivityLogging}
                  onCheckedChange={(v) => setPrefs({ pozorActivityLogging: v })}
                />
              </div>
            </Card>

            <Card className="p-6 space-y-5">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-lg font-semibold">{t("settings.paper.title")}</h2>
              </div>
              <p className="text-xs text-muted-foreground -mt-3">{t("settings.paper.desc")}</p>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>{t("settings.paper.rows")}</Label>
                  <span className="text-xs font-mono text-muted-foreground">{prefs.paperTemplate.rows}</span>
                </div>
                <Slider
                  min={20}
                  max={300}
                  step={10}
                  value={[prefs.paperTemplate.rows]}
                  onValueChange={([v]) => setPrefs({ paperTemplate: { ...prefs.paperTemplate, rows: v } })}
                />
              </div>

              <div className="flex items-start justify-between gap-4">
                <div className="space-y-0.5">
                  <Label htmlFor="mergeMag">{t("settings.paper.mergeMag")}</Label>
                  <p className="text-xs text-muted-foreground">{t("settings.paper.mergeMagDesc")}</p>
                </div>
                <Switch
                  id="mergeMag"
                  checked={prefs.paperTemplate.mergeMag}
                  onCheckedChange={(v) => setPrefs({ paperTemplate: { ...prefs.paperTemplate, mergeMag: v } })}
                />
              </div>

              {prefs.paperTemplate.mergeMag && (
                <div className="flex items-start justify-between gap-4 pl-4 border-l-2 border-border">
                  <div className="space-y-0.5">
                    <Label htmlFor="mergeLimit">{t("settings.paper.mergeLimit")}</Label>
                  </div>
                  <Switch
                    id="mergeLimit"
                    checked={prefs.paperTemplate.mergeLimit}
                    onCheckedChange={(v) => setPrefs({ paperTemplate: { ...prefs.paperTemplate, mergeLimit: v } })}
                  />
                </div>
              )}

              <div className="space-y-2">
                <Label>{t("settings.paper.columns")}</Label>
                <div className="rounded-lg border border-border divide-y divide-border">
                  <div className="flex items-center gap-3 px-3 py-2">
                    <span className="w-9" />
                    <span className="flex-1 text-sm">{t("editor.col.star")}</span>
                    <span className="text-xs text-muted-foreground">{t("settings.paper.always")}</span>
                    <Input
                      type="number"
                      min={4}
                      max={60}
                      value={prefs.paperTemplate.columns.star.widthMm}
                      onChange={(e) =>
                        setPrefs({
                          paperTemplate: {
                            ...prefs.paperTemplate,
                            columns: {
                              ...prefs.paperTemplate.columns,
                              star: { ...prefs.paperTemplate.columns.star, widthMm: Math.max(4, Math.min(60, Number(e.target.value) || 0)) },
                            },
                          },
                        })
                      }
                      className="w-16 h-8 text-xs"
                    />
                    <span className="text-xs text-muted-foreground">mm</span>
                  </div>

                  {(prefs.paperTemplate.mergeMag
                    ? ([
                        ["mag", t("editor.paperColMag")],
                        ...(prefs.paperTemplate.mergeLimit ? [] : [["limit", t("editor.col.limit")] as const]),
                        ["ut", "UT"],
                        ["note", t("editor.col.note")],
                      ] as const)
                    : ([
                        ["a", "A"],
                        ["pasoA", t("editor.col.pasoA")],
                        ["pasoB", t("editor.col.pasoB")],
                        ["b", "B"],
                        ["limit", t("editor.col.limit")],
                        ["ut", "UT"],
                        ["note", t("editor.col.note")],
                      ] as const)
                  ).map(([key, label]) => {
                    const col = prefs.paperTemplate.columns[key];
                    return (
                      <div key={key} className="flex items-center gap-3 px-3 py-2">
                        <Switch
                          className="shrink-0"
                          checked={col.visible}
                          onCheckedChange={(v) =>
                            setPrefs({
                              paperTemplate: {
                                ...prefs.paperTemplate,
                                columns: { ...prefs.paperTemplate.columns, [key]: { ...col, visible: v } },
                              },
                            })
                          }
                        />
                        <span className="flex-1 text-sm">{label}</span>
                        <Input
                          type="number"
                          min={4}
                          max={60}
                          disabled={!col.visible}
                          value={col.widthMm}
                          onChange={(e) =>
                            setPrefs({
                              paperTemplate: {
                                ...prefs.paperTemplate,
                                columns: {
                                  ...prefs.paperTemplate.columns,
                                  [key]: { ...col, widthMm: Math.max(4, Math.min(60, Number(e.target.value) || 0)) },
                                },
                              },
                            })
                          }
                          className="w-16 h-8 text-xs"
                        />
                        <span className="text-xs text-muted-foreground">mm</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Card>

            <Card className="p-6 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-lg font-semibold">{t("settings.auditLog.title")}</h2>
              </div>
              <p className="text-sm text-muted-foreground">{t("settings.auditLog.desc")}</p>
              <Button variant="outline" asChild>
                <Link to="/audit-log">{t("settings.auditLog.open")}</Link>
              </Button>
            </Card>

            <div>
              <LocationManager />
            </div>
            </div>
          </TabsContent>

          <TabsContent value="billing" className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
            <Card className="p-6">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold">Free</h2>
                    <Badge variant="secondary" className="rounded-full">{t("settings.plan.active")}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">{t("settings.plan.freeDesc")}</p>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-semibold text-primary">0 €</div>
                  <div className="text-xs text-muted-foreground">{t("settings.plan.month")}</div>
                </div>
              </div>

              <ul className="mt-4 space-y-2 text-sm">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <span>{t("settings.plan.featAll")}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <span>{t("settings.plan.exports")}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <span>{t("settings.plan.storage")} <strong>0,4 GB</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <Sparkles className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <span><strong>4</strong> {t("settings.plan.aiScansPerMonth")}</span>
                </li>
              </ul>
            </Card>

            <Card className="p-6 border-primary/40">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-lg font-semibold">Enterprise</h2>
                  <p className="text-sm text-muted-foreground mt-1">{t("settings.plan.enterpriseDesc")}</p>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-semibold text-primary">{t("settings.plan.from")} 0 €</div>
                  <div className="text-xs text-muted-foreground">{t("settings.plan.month")}</div>
                </div>
              </div>

              <ul className="mt-4 space-y-2 text-sm">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <span>{t("settings.plan.entLimits")}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <span>{t("settings.plan.entStorage")}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                  <span>{t("settings.plan.entSupport")}</span>
                </li>
              </ul>

              <p className="text-xs text-muted-foreground mt-4">{t("settings.plan.entNote")}</p>
              <Button asChild className="mt-4 w-full" variant="secondary">
                <a href="mailto:j44soft@gmail.com?subject=Visual%20Astro%20Enterprise">j44soft@gmail.com</a>
              </Button>
            </Card>
            </div>

            <Card className="p-6">
              <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-muted-foreground" />
                  <h3 className="font-semibold">{t("settings.usage.title")}</h3>
                </div>
                <Button variant="ghost" size="sm" onClick={computeUsage} disabled={usage.loading}>
                  <RefreshCw className={`h-4 w-4 mr-1.5 ${usage.loading ? "animate-spin" : ""}`} /> {t("settings.usage.refresh")}
                </Button>
              </div>

              {(() => {
                const pct = Math.min(100, (usage.bytes / LIMIT_BYTES) * 100);
                return (
                  <>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-semibold">{fmtBytes(usage.bytes)}</span>
                      <span className="text-sm text-muted-foreground">/ {limitMb} MB</span>
                    </div>
                    <Progress value={pct} className="mt-2 h-2" />
                    <p className="text-xs text-muted-foreground mt-2">
                      {t("settings.usage.used", { pct: pct.toFixed(2), plan: "Free" })}
                    </p>
                  </>
                );
              })()}

              <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
                {[
                  { label: t("settings.usage.stars"), v: usage.counts.stars },
                  { label: t("settings.usage.sessions"), v: usage.counts.sessions },
                  { label: t("settings.usage.obs"), v: usage.counts.observations },
                  { label: t("settings.usage.prom"), v: usage.counts.promOverrides },
                ].map((x) => (
                  <div key={x.label} className="rounded-lg border border-border p-3">
                    <div className="text-xs text-muted-foreground">{x.label}</div>
                    <div className="text-lg font-semibold">{x.v}</div>
                  </div>
                ))}
              </div>
            </Card>
          </TabsContent>

          <TabsContent value="mcp" className="space-y-4">
            <Card className="p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-lg font-semibold">{t("settings.mcp.title")}</h2>
              </div>
              <p className="text-sm text-muted-foreground">{t("settings.mcp.desc")}</p>
              <div className="flex items-center gap-2">
                <Input readOnly value={mcpUrl} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => {
                    navigator.clipboard.writeText(mcpUrl);
                    toast.success(t("settings.mcp.copied"));
                  }}
                  title={t("settings.mcp.copy")}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </Card>

            <div className="grid md:grid-cols-2 gap-4">
              <Card className="p-6 space-y-3">
                <h3 className="font-semibold">{t("settings.mcp.claudeTitle")}</h3>
                <ol className="text-sm text-muted-foreground space-y-2 list-decimal list-inside">
                  <li>{t("settings.mcp.claude1")}</li>
                  <li>{t("settings.mcp.claude2")}</li>
                  <li>{t("settings.mcp.claude3")}</li>
                  <li>{t("settings.mcp.claude4")}</li>
                </ol>
              </Card>

              <Card className="p-6 space-y-3">
                <h3 className="font-semibold">{t("settings.mcp.chatgptTitle")}</h3>
                <ol className="text-sm text-muted-foreground space-y-2 list-decimal list-inside">
                  <li>{t("settings.mcp.chatgpt1")}</li>
                  <li>{t("settings.mcp.chatgpt2")}</li>
                  <li>{t("settings.mcp.chatgpt3")}</li>
                  <li>{t("settings.mcp.chatgpt4")}</li>
                  <li>{t("settings.mcp.chatgpt5")}</li>
                </ol>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
}