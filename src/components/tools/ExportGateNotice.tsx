import { useI18n } from "@/hooks/useI18n";
import type { ExportGateState } from "@/lib/tools/exportGate";

/** Explains why a download button is disabled and offers an override for soft blockers. */
export function ExportGateNotice({
  gate,
  force,
  onForceChange,
  idPrefix,
}: {
  gate: ExportGateState;
  force: boolean;
  onForceChange: (v: boolean) => void;
  idPrefix: string;
}) {
  const { t } = useI18n();
  if (gate.reasons.length === 0) return null;
  return (
    <div className="text-xs space-y-1" role="status">
      <div className="text-muted-foreground">{t("tools.export.blocked")}</div>
      <ul className="list-disc pl-5 text-destructive">
        {gate.reasons.map((r) => (
          <li key={r}>{t(`tools.export.reason.${r}`)}</li>
        ))}
      </ul>
      {gate.canOverride && (
        <label className="flex items-center gap-2 cursor-pointer" htmlFor={`${idPrefix}-force`}>
          <input
            id={`${idPrefix}-force`}
            type="checkbox"
            checked={force}
            onChange={(e) => onForceChange(e.target.checked)}
          />
          {t("tools.export.force")}
        </label>
      )}
    </div>
  );
}
