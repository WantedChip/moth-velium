import {
  PALETTE,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from '../tokens/canvasTokens';
import {
  getPullTabPanelRect,
  type ExitArch,
  type PullTab,
  type ShadowMoth,
  type VellumBridge,
} from './Stagecraft';

/**
 * Draws the grooved brass track rail and sliding cardstock bridge panel
 * tied to a brass pull-tab ring.
 */
export function drawPullTabTrackAndPanel(
  ctx: CanvasRenderingContext2D,
  tab: PullTab,
  timeSec: number,
  reducedMotion: boolean,
  isNearby: boolean,
): void {
  const rect = getPullTabPanelRect(tab);
  const pulse = reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(timeSec * 4.2);

  ctx.save();

  // 1. Recessed dark track groove across the full slide travel span
  const trackH = 10;
  const trackTop = tab.trackY + 7;
  ctx.fillStyle = '#0d101b';
  ctx.fillRect(tab.trackMinX, trackTop, tab.trackMaxX - tab.trackMinX, trackH);
  ctx.strokeStyle = PALETTE.accent.brassDim;
  ctx.lineWidth = 1.4;
  ctx.strokeRect(tab.trackMinX, trackTop, tab.trackMaxX - tab.trackMinX, trackH);

  // Brass end-stop rivets
  ctx.fillStyle = PALETTE.accent.brass;
  for (const rx of [tab.trackMinX + 6, tab.trackMaxX - 6]) {
    ctx.beginPath();
    ctx.arc(rx, trackTop + trackH * 0.5, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle dashed alignment markers across the open gap
  ctx.strokeStyle = 'rgba(212, 162, 89, 0.34)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let dx = tab.openX + 6; dx < tab.openX + tab.panelWidth - 10; dx += 14) {
    ctx.moveTo(dx, tab.openY + 1);
    ctx.lineTo(Math.min(dx + 7, tab.openX + tab.panelWidth - 6), tab.openY + 1);
  }
  ctx.stroke();

  // 2. Drop shadow cast beneath sliding cardstock bridge panel
  ctx.fillStyle = 'rgba(5, 6, 12, 0.48)';
  ctx.fillRect(rect.x + 6, rect.y + 8, rect.width, rect.height);

  // 3. Sliding cardstock bridge panel
  const grad = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.height);
  grad.addColorStop(0, '#444e75');
  grad.addColorStop(1, '#2d3554');
  ctx.fillStyle = grad;
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);

  // Folded plank score lines & brass rivets
  ctx.strokeStyle = 'rgba(9, 11, 20, 0.38)';
  ctx.lineWidth = 1.2;
  for (let px = rect.x + 36; px < rect.x + rect.width - 20; px += 44) {
    ctx.beginPath();
    ctx.moveTo(px, rect.y + 2);
    ctx.lineTo(px, rect.y + rect.height - 2);
    ctx.stroke();
  }

  // Exposed white/cream cardstock top lip rim
  ctx.strokeStyle = PALETTE.paper.cutRim;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(rect.x, rect.y + 0.9);
  ctx.lineTo(rect.x + rect.width, rect.y + 0.9);
  ctx.stroke();

  // Brass side trim frame
  ctx.strokeStyle = PALETTE.accent.brass;
  ctx.lineWidth = 1.3;
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.width - 1, rect.height - 1);

  for (const rx of [rect.x + 12, rect.x + rect.width * 0.5, rect.x + rect.width - 12]) {
    ctx.fillStyle = PALETTE.accent.brass;
    ctx.beginPath();
    ctx.arc(rx, rect.y + rect.height * 0.5, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Crimson-braided pull cord linking bridge panel nose to dangling brass ring
  const pullShiftY = tab.ringPullOffset * 14;
  const ringX = tab.ringX;
  const ringY = tab.ringY + pullShiftY;
  const cordAnchorX = rect.x + 22;
  const cordAnchorY = rect.y + 6;

  ctx.strokeStyle = PALETTE.accent.crimson;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(ringX, ringY + tab.ringRadius * 0.65);
  ctx.lineTo(ringX, tab.trackY - 6);
  ctx.quadraticCurveTo(ringX, tab.trackY + 4, cordAnchorX, cordAnchorY);
  ctx.stroke();

  // Upper hanger thread from backstage rafter to ring mount
  ctx.strokeStyle = 'rgba(212, 162, 89, 0.5)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(ringX, ringY - 92);
  ctx.lineTo(ringX, ringY - tab.ringRadius);
  ctx.stroke();

  // Subtle brass eyelet bracket
  ctx.fillStyle = '#241e26';
  ctx.strokeStyle = PALETTE.accent.brassDim;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(ringX, ringY - 22, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Soft amber halo around interactive brass ring
  const glowR = (isNearby ? 42 : 28) * pulse;
  const glow = ctx.createRadialGradient(ringX, ringY, 4, ringX, ringY, glowR);
  glow.addColorStop(0, isNearby ? 'rgba(255, 244, 210, 0.55)' : 'rgba(212, 162, 89, 0.32)');
  glow.addColorStop(1, 'rgba(212, 162, 89, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(ringX, ringY, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Tarnished brass pull-ring itself
  ctx.strokeStyle = isNearby ? PALETTE.light.core : PALETTE.accent.brass;
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.arc(ringX, ringY, tab.ringRadius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#5c411f';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.arc(ringX, ringY, tab.ringRadius - 2.2, 0, Math.PI * 2);
  ctx.stroke();

  // Small crimson wax bead above ring
  ctx.fillStyle = PALETTE.accent.crimson;
  ctx.beginPath();
  ctx.arc(ringX, ringY - tab.ringRadius, 3.6, 0, Math.PI * 2);
  ctx.fill();

  // Diegetic pinned vellum tag when courier stands within reach
  if (isNearby) {
    const label = tab.targetProgress === 1 ? 'E · Retract' : `E · Pull ${tab.label}`;
    drawDiegeticTag(ctx, ringX, ringY - 38, label);
  }

  ctx.restore();
}

/**
 * Draws a light-reactive vellum bridge etched in luminous `#7ae0c3` seafoam-mint.
 * When dormant it glimmers faintly as dashed vellum filigree; under a focused beam
 * it blooms into a solid walkable cardstock plank.
 */
export function drawVellumBridge(
  ctx: CanvasRenderingContext2D,
  bridge: VellumBridge,
  timeSec: number,
  reducedMotion: boolean,
): void {
  const pulse = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(timeSec * 3.8 + bridge.x * 0.02);
  const alpha = Math.max(0.18, bridge.revealAlpha) * pulse;

  ctx.save();

  // Soft seafoam bloom when illuminated
  if (bridge.revealAlpha > 0.08) {
    const cx = bridge.x + bridge.width * 0.5;
    const cy = bridge.y + bridge.height * 0.5;
    const r = bridge.width * 0.62;
    const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    halo.addColorStop(0, `rgba(122, 224, 195, ${(0.28 * bridge.revealAlpha).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(122, 224, 195, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - r, cy - 64, r * 2, 128);
  }

  // Translucent etched vellum body when solid/fading in
  if (bridge.solid || bridge.revealAlpha > 0.15) {
    ctx.fillStyle = `rgba(122, 224, 195, ${(0.14 + bridge.revealAlpha * 0.34).toFixed(3)})`;
    ctx.fillRect(bridge.x, bridge.y, bridge.width, bridge.height);
  }

  // Etched outer border (segmented dashes while phantom, crisp solid when walkable)
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.strokeStyle = PALETTE.accent.vellumGlyph;
  ctx.lineWidth = bridge.solid ? 2.1 : 1.3;
  if (bridge.solid) {
    ctx.strokeRect(bridge.x + 0.5, bridge.y + 0.5, bridge.width - 1, bridge.height - 1);
  } else {
    const left = bridge.x + 0.5;
    const right = bridge.x + bridge.width - 0.5;
    const top = bridge.y + 0.5;
    const bottom = bridge.y + bridge.height - 0.5;
    ctx.beginPath();
    for (let x = left; x < right; x += 13) {
      const x2 = Math.min(x + 7, right);
      ctx.moveTo(x, top);
      ctx.lineTo(x2, top);
      ctx.moveTo(x, bottom);
      ctx.lineTo(x2, bottom);
    }
    ctx.moveTo(left, top);
    ctx.lineTo(left, bottom);
    ctx.moveTo(right, top);
    ctx.lineTo(right, bottom);
    ctx.stroke();
  }

  // Ornate internal diamond lattice runes
  const step = 28;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let x = bridge.x + 14; x < bridge.x + bridge.width - 12; x += step) {
    const midY = bridge.y + bridge.height * 0.5;
    ctx.moveTo(x - 6, midY);
    ctx.lineTo(x, bridge.y + 3);
    ctx.lineTo(x + 6, midY);
    ctx.lineTo(x, bridge.y + bridge.height - 3);
    ctx.closePath();
  }
  ctx.stroke();

  // Crisp hot cream top edge when solid so playability reads instantaneously
  if (bridge.solid) {
    ctx.strokeStyle = '#e7fff7';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(bridge.x, bridge.y + 0.5);
    ctx.lineTo(bridge.x + bridge.width, bridge.y + 0.5);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws an articulated cut-paper Shadow-Moth hazard patrolling its Z-plane.
 */
export function drawShadowMoth(
  ctx: CanvasRenderingContext2D,
  moth: ShadowMoth,
  timeSec: number,
  reducedMotion: boolean,
  scale: number = 1,
): void {
  const isDazzled = moth.dazzledMs > 0;
  // Stop-motion "on twos" wing flap
  const flapPhase = reducedMotion
    ? 0.2
    : Math.floor(moth.wingPhase * 1.5) / 1.5;
  const wingSpreadY = 0.55 + 0.45 * Math.sin(flapPhase);
  const wingTilt = isDazzled ? Math.sin(timeSec * 36) * 0.14 : 0;

  ctx.save();
  ctx.translate(moth.x, moth.y);
  ctx.scale(scale * moth.direction, scale);
  ctx.rotate(wingTilt);

  // Subtle ambient menace/dazzle halo
  const haloR = isDazzled ? 38 : 28 + moth.alertLevel * 12;
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, haloR);
  if (isDazzled) {
    halo.addColorStop(0, 'rgba(255, 244, 210, 0.5)');
    halo.addColorStop(0.6, 'rgba(246, 180, 76, 0.22)');
    halo.addColorStop(1, 'rgba(246, 180, 76, 0)');
  } else {
    halo.addColorStop(0, `rgba(158, 42, 43, ${(0.28 + moth.alertLevel * 0.26).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(9, 11, 20, 0)');
  }
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, haloR, 0, Math.PI * 2);
  ctx.fill();

  // Folded dark cardstock wings
  ctx.save();
  ctx.scale(1, wingSpreadY);

  // Back wing
  ctx.fillStyle = '#181424';
  ctx.strokeStyle = isDazzled ? PALETTE.light.amber : PALETTE.accent.crimson;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.lineTo(-15, -18);
  ctx.lineTo(-24, -6);
  ctx.lineTo(-13, 8);
  ctx.lineTo(0, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front wing
  ctx.fillStyle = '#221c33';
  ctx.strokeStyle = isDazzled ? PALETTE.light.core : '#d4a259';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.lineTo(17, -20);
  ctx.lineTo(25, -4);
  ctx.lineTo(14, 10);
  ctx.lineTo(0, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Signature crimson eyespots on wings
  ctx.fillStyle = isDazzled ? PALETTE.light.core : PALETTE.accent.crimson;
  ctx.beginPath();
  ctx.arc(-11, -5, 3.2, 0, Math.PI * 2);
  ctx.arc(12, -6, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Narrow folded thorax body
  ctx.fillStyle = '#14111e';
  ctx.strokeStyle = isDazzled ? PALETTE.light.core : PALETTE.paper.cutRim;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0, 1, 4.4, 10.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Sharp glowing crimson eyes
  ctx.fillStyle = isDazzled ? PALETTE.light.core : '#ff5f57';
  ctx.beginPath();
  ctx.arc(2.5, -5, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Paper antennae
  ctx.strokeStyle = isDazzled ? PALETTE.light.amber : PALETTE.accent.brass;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(1, -8);
  ctx.quadraticCurveTo(6, -15, 11, -13);
  ctx.moveTo(-1, -8);
  ctx.quadraticCurveTo(-5, -14, -9, -12);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws the ornate Victorian cut-paper Exit Arch showing 3 wax-seal pips
 * linked to the stage braziers. Unseals into warm starlight when all are lit.
 */
export function drawExitArch(
  ctx: CanvasRenderingContext2D,
  arch: ExitArch,
  litBrazierCount: number,
  unlocked: boolean,
  playerAtArch: boolean,
  timeSec: number,
  reducedMotion: boolean,
): void {
  const halfW = arch.width * 0.5;
  const topY = arch.y - arch.height;
  const innerW = arch.width - 28;
  const innerH = arch.height - 32;
  const pulse = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(timeSec * 3.5);

  ctx.save();
  ctx.translate(arch.x, arch.y);

  // Drop shadow behind arch
  ctx.fillStyle = 'rgba(5, 6, 12, 0.52)';
  ctx.beginPath();
  ctx.moveTo(-halfW + 8, 2);
  ctx.lineTo(-halfW + 8, -arch.height + halfW + 6);
  ctx.arc(8, -arch.height + halfW + 6, halfW, Math.PI, 0);
  ctx.lineTo(halfW + 8, 2);
  ctx.closePath();
  ctx.fill();

  // Doorway interior: sealed crimson curtain vs open starlit vellum glow
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-innerW * 0.5, 0);
  ctx.lineTo(-innerW * 0.5, -innerH + innerW * 0.5);
  ctx.arc(0, -innerH + innerW * 0.5, innerW * 0.5, Math.PI, 0);
  ctx.lineTo(innerW * 0.5, 0);
  ctx.closePath();
  ctx.clip();

  if (unlocked) {
    const portal = ctx.createRadialGradient(0, -innerH * 0.48, 4, 0, -innerH * 0.48, innerH * 0.85);
    portal.addColorStop(0, `rgba(255, 244, 210, ${(0.95 * pulse).toFixed(3)})`);
    portal.addColorStop(0.5, `rgba(246, 180, 76, ${(0.68 * pulse).toFixed(3)})`);
    portal.addColorStop(1, 'rgba(122, 224, 195, 0.45)');
    ctx.fillStyle = portal;
    ctx.fillRect(-innerW * 0.5, -innerH, innerW, innerH);
  } else {
    // Closed pleated crimson velvet curtain
    ctx.fillStyle = '#3d171c';
    ctx.fillRect(-innerW * 0.5, -innerH, innerW, innerH);
    ctx.strokeStyle = 'rgba(158, 42, 43, 0.65)';
    ctx.lineWidth = 4;
    for (let px = -innerW * 0.4; px <= innerW * 0.4; px += 12) {
      ctx.beginPath();
      ctx.moveTo(px, -innerH);
      ctx.lineTo(px, 0);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Outer carved cardstock arch frame
  ctx.fillStyle = '#363e63';
  ctx.strokeStyle = unlocked ? PALETTE.light.core : PALETTE.accent.brass;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(-halfW, 0);
  ctx.lineTo(-halfW, -arch.height + halfW);
  ctx.arc(0, -arch.height + halfW, halfW, Math.PI, 0);
  ctx.lineTo(halfW, 0);
  ctx.lineTo(innerW * 0.5, 0);
  ctx.lineTo(innerW * 0.5, -innerH + innerW * 0.5);
  ctx.arc(0, -innerH + innerW * 0.5, innerW * 0.5, 0, Math.PI, true);
  ctx.lineTo(-innerW * 0.5, 0);
  ctx.closePath();
  ctx.fill('evenodd');
  ctx.stroke();

  // 3 linked wax-seal pips crowning the arch keystone
  const pipCount = arch.requiredBraziers;
  const pipSpacing = 18;
  const startX = -((pipCount - 1) * pipSpacing) * 0.5;
  for (let i = 0; i < pipCount; i++) {
    const px = startX + i * pipSpacing;
    const py = topY + 18;
    const lit = i < litBrazierCount;
    ctx.fillStyle = lit ? PALETTE.light.amber : '#241a24';
    ctx.strokeStyle = lit ? PALETTE.light.core : PALETTE.accent.crimson;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Contextual vellum tag when the courier approaches the arch
  if (playerAtArch) {
    if (unlocked) {
      drawDiegeticTag(ctx, 0, topY - 16, 'E · Enter Arch');
    } else {
      const remaining = Math.max(0, arch.requiredBraziers - litBrazierCount);
      drawDiegeticTag(
        ctx,
        0,
        topY - 16,
        `Light ${remaining} more brazier${remaining === 1 ? '' : 's'}`,
      );
    }
  }

  ctx.restore();
}

/**
 * Draws a crisp diegetic pinned vellum card tag inside the canvas world.
 */
export function drawDiegeticTag(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  text: string,
): void {
  ctx.save();
  ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
  const metrics = ctx.measureText(text);
  const padX = 10;
  const w = Math.max(54, Math.ceil(metrics.width) + padX * 2);
  const h = 24;
  const x = centerX - w * 0.5;
  const y = centerY - h * 0.5;

  // Soft shadow
  ctx.fillStyle = 'rgba(5, 6, 12, 0.55)';
  ctx.fillRect(x + 2, y + 3, w, h);

  // Vellum index card background (sharp 2px cardstock feel)
  ctx.fillStyle = PALETTE.ui.vellum;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PALETTE.accent.brassDim;
  ctx.lineWidth = 1.25;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

  ctx.fillStyle = PALETTE.ui.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, centerX, centerY + 0.5);
  ctx.restore();
}

/**
 * Subtle velvet-and-ink vignette curtain fade drawn during the 400ms checkpoint respawn.
 */
export function drawRespawnCurtainFade(
  ctx: CanvasRenderingContext2D,
  fadeAlpha: number,
): void {
  if (fadeAlpha <= 0.005) {
    return;
  }
  const a = Math.max(0, Math.min(1, fadeAlpha));
  ctx.save();
  ctx.fillStyle = `rgba(18, 12, 22, ${(a * 0.96).toFixed(3)})`;
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

  // Tiny crimson velvet sheen near the center seam
  const grad = ctx.createRadialGradient(
    STAGE_WIDTH * 0.5,
    STAGE_HEIGHT * 0.5,
    40,
    STAGE_WIDTH * 0.5,
    STAGE_HEIGHT * 0.5,
    STAGE_WIDTH * 0.55,
  );
  grad.addColorStop(0, `rgba(158, 42, 43, ${(a * 0.24).toFixed(3)})`);
  grad.addColorStop(1, 'rgba(9, 11, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  ctx.restore();
}
