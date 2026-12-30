import { ACT_1_STAGE } from './act1';
import { ACT_2_STAGE } from './act2';
import { ACT_3_STAGE } from './act3';
import type { ActNumber, StageDefinition } from './types';

export type { ActNumber, StageDefinition, StageLanternPost, StageSkyTheme } from './types';

export const ACT_COUNT = 3;

export const ACTS: readonly StageDefinition[] = [
  ACT_1_STAGE,
  ACT_2_STAGE,
  ACT_3_STAGE,
];

export function clampActNumber(actIndex: number): ActNumber {
  if (!Number.isFinite(actIndex)) {
    return 1;
  }
  const n = Math.max(1, Math.min(ACT_COUNT, Math.trunc(actIndex)));
  return n as ActNumber;
}

export function getStageByAct(actIndex: number): StageDefinition {
  const n = clampActNumber(actIndex);
  return ACTS[n - 1];
}
