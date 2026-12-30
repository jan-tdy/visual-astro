/**
 * Decides why a converter's download button is blocked and whether the user may override it.
 * "hard" reasons (nothing to export) can never be overridden; "soft" reasons (missing codes)
 * can, so a false positive never leaves the user stuck with an unexplained disabled button.
 */
export type ExportBlockReason = "noRows" | "noStarCode" | "noObsCode";

export interface ExportGateInput {
  rowCount: number;
  /** One entry per required code; `null` means the check does not apply. */
  starCodeMissing?: boolean | null;
  obsCodeMissing?: boolean | null;
}

export interface ExportGateState {
  reasons: ExportBlockReason[];
  /** True when the only blockers are overridable ones. */
  canOverride: boolean;
  /** Whether the download button should be disabled given the override flag. */
  isDisabled: (force: boolean) => boolean;
}

export function exportGate(input: ExportGateInput): ExportGateState {
  const reasons: ExportBlockReason[] = [];
  if (input.rowCount === 0) reasons.push("noRows");
  if (input.starCodeMissing) reasons.push("noStarCode");
  if (input.obsCodeMissing) reasons.push("noObsCode");
  const hard = reasons.includes("noRows");
  return {
    reasons,
    canOverride: reasons.length > 0 && !hard,
    isDisabled: (force) => hard || (reasons.length > 0 && !force),
  };
}
