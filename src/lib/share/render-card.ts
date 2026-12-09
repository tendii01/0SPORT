import { getPersonaConfig } from '@/config/personas';
import { formatPace, getIntensityLabel } from '@/lib/rules-engine/red-lines';
import type {
  ShareCardMode,
  ShareCardTheme,
  SixAxisRadarSummary,
} from '@/lib/share/social-card';
import type { UserProfile, WorkoutLog } from '@/types';

interface ThemePalette {
  bgStart: string;
  bgEnd: string;
  glow: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentSoft: string;
  radarStroke: string;
  radarFill: string;
  gridStroke: string;
}

const THEMES: Record<ShareCardTheme, ThemePalette> = {
  midnight: {
    bgStart: '#0f172a',
    bgEnd: '#064e3b',
    glow: 'rgba(16, 185, 129, 0.22)',
    cardBg: 'rgba(255, 255, 255, 0.08)',
    cardBorder: 'rgba(255, 255, 255, 0.16)',
    textPrimary: '#ffffff',
    textSecondary: '#cbd5e1',
    accent: '#34d399',
    accentSoft: 'rgba(52, 211, 153, 0.18)',
    radarStroke: '#34d399',
    radarFill: 'rgba(52, 211, 153, 0.34)',
    gridStroke: 'rgba(255, 255, 255, 0.18)',
  },
  sunrise: {
    bgStart: '#fffbeb',
    bgEnd: '#fef3c7',
    glow: 'rgba(245, 158, 11, 0.18)',
    cardBg: 'rgba(255, 255, 255, 0.85)',
    cardBorder: 'rgba(217, 119, 6, 0.22)',
    textPrimary: '#0f172a',
    textSecondary: '#475569',
    accent: '#d97706',
    accentSoft: 'rgba(245, 158, 11, 0.16)',
    radarStroke: '#d97706',
    radarFill: 'rgba(245, 158, 11, 0.28)',
    gridStroke: 'rgba(15, 23, 42, 0.14)',
  },
  forest: {
    bgStart: '#052e16',
    bgEnd: '#134e4a',
    glow: 'rgba(45, 212, 191, 0.20)',
    cardBg: 'rgba(255, 255, 255, 0.09)',
    cardBorder: 'rgba(255, 255, 255, 0.16)',
    textPrimary: '#f8fafc',
    textSecondary: '#ccfbf1',
    accent: '#2dd4bf',
    accentSoft: 'rgba(45, 212, 191, 0.20)',
    radarStroke: '#2dd4bf',
    radarFill: 'rgba(45, 212, 191, 0.34)',
    gridStroke: 'rgba(255, 255, 255, 0.18)',
  },
};

const FONT_STACK =
  '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", -apple-system, BlinkMacSystemFont, sans-serif';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2
): number {
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';

  for (const ch of chars) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight);
  });
  return y + lines.length * lineHeight;
}

/**
 * 瀏覽器端繪製 1080×1350（4:5 黃金社群比例）高質感 PNG 運動統計分享圖卡
 */
export async function renderSocialShareCardPng(params: {
  profile: UserProfile;
  radar: SixAxisRadarSummary;
  latestWorkout: WorkoutLog | null;
  mode: ShareCardMode;
  theme: ShareCardTheme;
}): Promise<{ dataUrl: string; blob: Blob }> {
  const { profile, radar, latestWorkout, mode, theme } = params;
  const palette = THEMES[theme];
  const persona = getPersonaConfig(profile.personaId);

  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('瀏覽器不支援圖卡繪製');
  }

  // 1. Background gradient + subtle radial glow
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, palette.bgStart);
  bgGrad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const glowGrad = ctx.createRadialGradient(W * 0.78, H * 0.18, 40, W * 0.78, H * 0.18, 520);
  glowGrad.addColorStop(0, palette.glow);
  glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Top Brand Header & Persona Pill
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  drawRoundedRect(ctx, 72, 64, 330, 58, 29);
  ctx.fillStyle = palette.accentSoft;
  ctx.fill();
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = palette.accent;
  ctx.font = `700 28px ${FONT_STACK}`;
  ctx.fillText('✦ 最懂你的運動大師', 100, 94);

  // Right date/persona tag
  ctx.textAlign = 'right';
  ctx.fillStyle = palette.textSecondary;
  ctx.font = `600 26px ${FONT_STACK}`;
  ctx.fillText(
    `${persona.shortName} • ${
      mode === 'latest_workout' && latestWorkout
        ? latestWorkout.workoutDate
        : radar.dateRangeLabel
    }`,
    W - 72,
    94
  );

  // 3. Main Title & Overall Badge
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.textPrimary;
  ctx.font = `800 54px ${FONT_STACK}`;
  const headline =
    mode === 'latest_workout' && latestWorkout
      ? `${profile.fullName ?? '運動夥伴'} 的完訓戰報`
      : `${profile.fullName ?? '運動夥伴'} 的本週運動雷達`;
  ctx.fillText(headline.slice(0, 18), 72, 188);

  ctx.fillStyle = palette.accent;
  ctx.font = `700 32px ${FONT_STACK}`;
  ctx.fillText(
    mode === 'latest_workout' && latestWorkout
      ? `${getIntensityLabel(latestWorkout.intensity, persona.ui.hideTechnicalJargon)} • 綜合狀態 ${radar.overallScore} 分`
      : `綜合狀態 ${radar.overallScore} 分  |  ${radar.statusBadge}`,
    72,
    248
  );

  // =========================================================================
  // BODY CONTENT: RADAR CHART OR LATEST WORKOUT HERO
  // =========================================================================
  if (mode === 'latest_workout' && latestWorkout) {
    // Large Hero Stats Card
    drawRoundedRect(ctx, 72, 310, W - 144, 410, 36);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    const hasDist =
      typeof latestWorkout.distanceKm === 'number' &&
      latestWorkout.distanceKm > 0;
    const hasSteps =
      typeof latestWorkout.steps === 'number' && latestWorkout.steps > 0;

    const heroNumber = hasDist
      ? `${latestWorkout.distanceKm}`
      : hasSteps
      ? latestWorkout.steps!.toLocaleString()
      : `${latestWorkout.durationMinutes}`;
    const heroUnit = hasDist ? '公里 (KM)' : hasSteps ? '累積步數' : '運動分鐘';

    ctx.fillStyle = palette.textSecondary;
    ctx.font = `600 30px ${FONT_STACK}`;
    ctx.fillText(
      getIntensityLabel(latestWorkout.intensity, persona.ui.hideTechnicalJargon),
      W / 2,
      380
    );

    ctx.fillStyle = palette.accent;
    ctx.font = `900 132px ${FONT_STACK}`;
    ctx.fillText(heroNumber, W / 2, 505);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `700 34px ${FONT_STACK}`;
    ctx.fillText(heroUnit, W / 2, 600);

    // Sub metrics strip inside hero
    const subMetrics: string[] = [`時間 ${latestWorkout.durationMinutes} 分`];
    if (latestWorkout.avgPaceSecPerKm) {
      subMetrics.push(`配速 ${formatPace(latestWorkout.avgPaceSecPerKm)}`);
    }
    if (latestWorkout.avgHeartRate) {
      subMetrics.push(`均心率 ${latestWorkout.avgHeartRate} bpm`);
    }
    subMetrics.push(`體感 RPE ${latestWorkout.rpe}/10`);

    ctx.fillStyle = palette.textSecondary;
    ctx.font = `600 28px ${FONT_STACK}`;
    ctx.fillText(subMetrics.join('   •   '), W / 2, 668);

    // 6-Axis Horizontal Mini Bars Card below hero
    drawRoundedRect(ctx, 72, 756, W - 144, 340, 32);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `700 28px ${FONT_STACK}`;
    ctx.fillText('本週六維健康雷達指標', 112, 804);

    radar.axes.forEach((axis, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = 112 + col * 448;
      const by = 856 + row * 78;

      ctx.textAlign = 'left';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `700 24px ${FONT_STACK}`;
      ctx.fillText(axis.label, bx, by);

      ctx.textAlign = 'right';
      ctx.fillStyle = palette.accent;
      ctx.font = `700 24px ${FONT_STACK}`;
      ctx.fillText(`${axis.score} 分`, bx + 400, by);

      // Bar track
      drawRoundedRect(ctx, bx, by + 20, 400, 16, 8);
      ctx.fillStyle = palette.gridStroke;
      ctx.fill();

      // Bar fill
      drawRoundedRect(ctx, bx, by + 20, Math.max(20, (axis.score / 100) * 400), 16, 8);
      ctx.fillStyle = palette.accent;
      ctx.fill();
    });
  } else {
    // 6-Axis Radar Chart Card
    drawRoundedRect(ctx, 72, 298, W - 144, 650, 36);
    ctx.fillStyle = palette.cardBg;
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    const cx = W / 2;
    const cy = 626;
    const maxR = 215;
    const axes = radar.axes;
    const count = axes.length;

    // Draw 4 concentric hexagonal rings
    for (let ring = 1; ring <= 4; ring += 1) {
      const r = (maxR * ring) / 4;
      ctx.beginPath();
      for (let i = 0; i < count; i += 1) {
        const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
        const px = cx + r * Math.cos(angle);
        const py = cy + r * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = palette.gridStroke;
      ctx.lineWidth = ring === 4 ? 2.5 : 1.5;
      ctx.stroke();
    }

    // Draw axis spokes
    for (let i = 0; i < count; i += 1) {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + maxR * Math.cos(angle), cy + maxR * Math.sin(angle));
      ctx.strokeStyle = palette.gridStroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Draw filled data polygon
    ctx.beginPath();
    axes.forEach((axis, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
      const r = (maxR * axis.score) / 100;
      const px = cx + r * Math.cos(angle);
      const py = cy + r * Math.sin(angle);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = palette.radarFill;
    ctx.fill();
    ctx.strokeStyle = palette.radarStroke;
    ctx.lineWidth = 5;
    ctx.stroke();

    // Draw vertices dots & crisp labels around hexagon
    axes.forEach((axis, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
      const r = (maxR * axis.score) / 100;
      const vx = cx + r * Math.cos(angle);
      const vy = cy + r * Math.sin(angle);

      ctx.beginPath();
      ctx.arc(vx, vy, 9, 0, Math.PI * 2);
      ctx.fillStyle = palette.accent;
      ctx.fill();
      ctx.strokeStyle = palette.bgStart;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Label placement outside maxR
      const labelR = maxR + 54;
      const lx = cx + labelR * Math.cos(angle);
      const ly = cy + labelR * Math.sin(angle);

      if (Math.abs(Math.cos(angle)) < 0.15) {
        ctx.textAlign = 'center';
      } else if (Math.cos(angle) > 0) {
        ctx.textAlign = 'left';
      } else {
        ctx.textAlign = 'right';
      }

      ctx.fillStyle = palette.textPrimary;
      ctx.font = `700 28px ${FONT_STACK}`;
      ctx.fillText(axis.label, lx, ly - 12);

      ctx.fillStyle = palette.accent;
      ctx.font = `800 26px ${FONT_STACK}`;
      ctx.fillText(`${axis.score} 分`, lx, ly + 22);
    });

    // Bottom 3 KPI boxes
    const thirdLabel =
      radar.weeklyDistanceKm > 0
        ? '本週總里程'
        : radar.weeklySteps > 0
        ? '本週總步數'
        : '本週達標率';
    const thirdValue =
      radar.weeklyDistanceKm > 0
        ? `${radar.weeklyDistanceKm} km`
        : radar.weeklySteps > 0
        ? `${radar.weeklySteps.toLocaleString()}`
        : `${Math.min(100, Math.round((radar.weeklySessions / radar.weeklyTargetDays) * 100))}%`;

    const kpis = [
      { label: '本週打卡次數', value: `${radar.weeklySessions} 次` },
      { label: '累積運動時間', value: `${radar.weeklyMinutes} 分` },
      { label: thirdLabel, value: thirdValue },
    ];

    const boxW = (W - 144 - 40) / 3;
    kpis.forEach((kpi, idx) => {
      const bx = 72 + idx * (boxW + 20);
      const by = 980;
      drawRoundedRect(ctx, bx, by, boxW, 134, 24);
      ctx.fillStyle = palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = palette.textSecondary;
      ctx.font = `600 24px ${FONT_STACK}`;
      ctx.fillText(kpi.label, bx + boxW / 2, by + 44);

      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 40px ${FONT_STACK}`;
      ctx.fillText(kpi.value, bx + boxW / 2, by + 94);
    });
  }

  // 4. Encouraging Footer Quote & Branding
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.textPrimary;
  ctx.font = `700 28px ${FONT_STACK}`;
  drawWrappedText(ctx, `“${radar.highlightLine}”`, 72, 1175, W - 144, 40, 2);

  ctx.fillStyle = palette.textSecondary;
  ctx.font = `600 24px ${FONT_STACK}`;
  ctx.fillText('sports.wsm.com.tw • 一起無痛動起來', 72, 1286);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (res) => {
        if (res) resolve(res);
        else reject(new Error('圖片匯出失敗'));
      },
      'image/png',
      0.95
    );
  });

  const dataUrl = canvas.toDataURL('image/png');
  return { dataUrl, blob };
}
