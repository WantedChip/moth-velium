import type { CutoutSpec } from '../engine/PaperBaker';
import type { SolidPlatform, StageBounds } from '../engine/Physics';
import type {
  ShadowCaster,
  VellumRune,
  WaxSealBrazier,
} from '../engine/Lighting';
import type {
  ExitArch,
  PullTab,
  ShadowMoth,
  VellumBridge,
} from '../engine/Stagecraft';

export type ActNumber = 1 | 2 | 3;

export interface StageSkyTheme {
  readonly stop0: string;
  readonly stop1: string;
  readonly stop2: string;
  readonly stop3: string;
  readonly moonX: number;
  readonly moonY: number;
  readonly moonGlowInner: string;
  readonly moonGlowMid: string;
}

export interface StageLanternPost {
  readonly x: number;
  readonly y: number;
}

export interface StageDefinition {
  readonly actIndex: ActNumber;
  readonly roman: string;
  readonly title: string;
  readonly subtitle: string;
  readonly climaxLabel: string;
  readonly bounds: StageBounds;
  readonly sky: StageSkyTheme;
  readonly lanternPosts: readonly StageLanternPost[];
  readonly platforms: readonly SolidPlatform[];
  readonly shadowCasters: readonly ShadowCaster[];
  readonly exitArch: ExitArch;
  readonly initialOilPercent: number;
  readonly createBraziers: () => WaxSealBrazier[];
  readonly createRunes: () => VellumRune[];
  readonly createPullTabs: () => PullTab[];
  readonly createVellumBridges: () => VellumBridge[];
  readonly createShadowMoths: () => ShadowMoth[];
  readonly buildCutoutSpecs: () => CutoutSpec[];
}
