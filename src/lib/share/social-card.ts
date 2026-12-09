import { getPersonaConfig } from '../../config/personas.ts';
import type { ExtendedDailyDecision } from '../rules-engine/evaluate.ts';
import {
  extractHighestPain,
  formatPace,
  getIntensityLabel,
} from '../rules-engine/red-lines.ts';
import {
  buildInviteUrl,
  getTaipeiTodayDateString,
} from '../social/friends.ts';
import type {
  DailyCheckin,
  UserProfile,
  WorkoutLog,
} from '../../types/index.ts';

export type ShareCardMode = 'weekly_radar' | 'latest_workout';
export type SharePlatform = 'threads' | 'facebook';
export type ShareTone = 'encouraging' | 'data_log' | 'casual';
export type ShareCardTheme = 'midnight' | 'sunrise' | 'forest';

export interface RadarAxisPoint {
  key: string;
  label: string;
  score: number; // 0 - 100
  detail: string;
}

export interface SixAxisRadarSummary {
  axes: RadarAxisPoint[];
  overallScore: number;
  statusBadge: string;
  highlightLine: string;
  weeklySessions: number;
  weeklyTargetDays: number;
  weeklyMinutes: number;
  weeklyDistanceKm: number;
  weeklySteps: number;
  dateRangeLabel: string;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(15, Math.min(100, Math.round(value)));
}

function getIsoWeekStartStr(todayStr: string): string {
  const [y, m, d] = todayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? 6 : day - 1;
  dt.setUTCDate(dt.getUTCDate() - diffToMon);
  const ry = dt.getUTCFullYear();
  const rm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const rd = String(dt.getUTCDate()).padStart(2, '0');
  return `${ry}-${rm}-${rd}`;
}

/**
 * 依據使用者近 7 天體感回報、本週運動紀錄與族群特性，計算六維雷達統計指標 (0–100)
 */
export function computeSixAxisRadarMetrics(params: {
  profile: UserProfile;
  recentWorkouts: WorkoutLog[];
  recentCheckins: DailyCheckin[];
  decision: ExtendedDailyDecision;
  todayStr?: string;
}): SixAxisRadarSummary {
  const { profile, recentWorkouts, recentCheckins, decision } = params;
  const todayStr = params.todayStr ?? getTaipeiTodayDateString();
  const weekStartStr = getIsoWeekStartStr(todayStr);

  const weekWorkouts = recentWorkouts.filter(
    (w) =>
      w.intensity !== 'rest' &&
      w.workoutDate.slice(0, 10) >= weekStartStr &&
      w.workoutDate.slice(0, 10) <= todayStr
  );

  const weeklySessions = weekWorkouts.length;
  const weeklyMinutes = weekWorkouts.reduce(
    (sum, w) => sum + (Number(w.durationMinutes) || 0),
    0
  );
  const weeklyDistanceKm =
    Math.round(
      weekWorkouts.reduce((sum, w) => sum + (Number(w.distanceKm) || 0), 0) * 10
    ) / 10;
  const weeklySteps = weekWorkouts.reduce(
    (sum, w) => sum + (Number(w.steps) || 0),
    0
  );

  const isRunningPersona =
    profile.personaId === 'advanced_runner' ||
    profile.personaId === 'beginner_returner';

  const weeklyTargetDays = Math.max(
    1,
    Number(
      profile.onboardingAnswers?.weekly_days ??
        (profile.personaId === 'advanced_runner' ? 4 : 3)
    ) || 3
  );
  const baselineKm =
    profile.baselineWeeklyKm ??
    Number(profile.onboardingAnswers?.current_weekly_km ?? 30) ??
    30;

  // 1. 規律達標率 (0-100)
  const consistencyScore = clampScore(
    weeklySessions === 0
      ? 25
      : Math.min(100, (weeklySessions / weeklyTargetDays) * 100)
  );

  // 2. 跑量／運動時數累積 (0-100)
  let volumeScore: number;
  let volumeLabel: string;
  let volumeDetail: string;
  if (profile.personaId === 'advanced_runner') {
    const ratio = baselineKm > 0 ? weeklyDistanceKm / baselineKm : 0;
    // 落在 80% ~ 110% 區間為最健康滿分；超過 115% 略微扣分反映防過量哲學
    volumeScore = clampScore(
      weeklyDistanceKm === 0
        ? 25
        : ratio <= 1.1
        ? Math.min(100, ratio * 100)
        : Math.max(65, 100 - (ratio - 1.1) * 80)
    );
    volumeLabel = '週跑量管理';
    volumeDetail = `${weeklyDistanceKm} km`;
  } else {
    const targetMinutes = weeklyTargetDays * 25;
    volumeScore = clampScore(
      weeklyMinutes === 0
        ? 25
        : Math.min(100, (weeklyMinutes / targetMinutes) * 100)
    );
    volumeLabel = isRunningPersona ? '累積時數' : '每週時數';
    volumeDetail = `${weeklyMinutes} 分鐘`;
  }

  // 3. 體感掌控 / 強度平衡 (RPE)
  const rpes = weekWorkouts
    .map((w) => Number(w.rpe))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 10);
  const avgRpe =
    rpes.length > 0 ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null;

  let effortScore = 75;
  if (avgRpe !== null) {
    if (profile.personaId === 'advanced_runner') {
      // 進階跑者平均 RPE 落在 4.5 - 7.0 最均衡（有輕鬆跑也有品質課表）
      const distFromSweet = Math.abs(avgRpe - 5.8);
      effortScore = clampScore(100 - distFromSweet * 12);
    } else {
      // 其他族群追求「不喘可微笑」(RPE 3 - 5.5)
      effortScore = clampScore(
        avgRpe <= 6 ? 95 - Math.abs(avgRpe - 4.5) * 6 : 90 - (avgRpe - 6) * 18
      );
    }
  }

  // 4. 關節友善 / 無痛保護度（近 7 次體感回報最高痠痛反比）
  const last7Checkins = recentCheckins.slice(0, 7);
  const painScores = last7Checkins.map(
    (c) => extractHighestPain(c.painMap).maxScore
  );
  const avgMaxPain =
    painScores.length > 0
      ? painScores.reduce((a, b) => a + b, 0) / painScores.length
      : decision.maxPainScore;
  const jointSafetyScore = clampScore(100 - avgMaxPain * 16);

  // 5. 睡眠修復力
  const sleepScores = last7Checkins
    .map((c) => Number(c.sleepQuality))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  const avgSleep =
    sleepScores.length > 0
      ? sleepScores.reduce((a, b) => a + b, 0) / sleepScores.length
      : 3.5;
  const sleepScore = clampScore((avgSleep / 5) * 100);

  // 6. 抗壓放鬆度（壓力 1 最佳 = 100，壓力 5 最高 = 30）
  const stressScores = last7Checkins
    .map((c) => Number(c.lifeStress))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  const avgStress =
    stressScores.length > 0
      ? stressScores.reduce((a, b) => a + b, 0) / stressScores.length
      : 2.5;
  const stressBalanceScore = clampScore(100 - (avgStress - 1) * 17.5);

  const axes: RadarAxisPoint[] = isRunningPersona
    ? [
        {
          key: 'consistency',
          label: '訓練規律',
          score: consistencyScore,
          detail: `${weeklySessions}/${weeklyTargetDays} 天`,
        },
        {
          key: 'volume',
          label: volumeLabel,
          score: volumeScore,
          detail: volumeDetail,
        },
        {
          key: 'effort',
          label: '強度平衡',
          score: effortScore,
          detail: avgRpe !== null ? `RPE ${avgRpe.toFixed(1)}` : '待紀錄',
        },
        {
          key: 'joint',
          label: '關節友善',
          score: jointSafetyScore,
          detail: avgMaxPain <= 1 ? '無痛綠燈' : `痠痛 ${avgMaxPain.toFixed(1)}`,
        },
        {
          key: 'sleep',
          label: '睡眠修復',
          score: sleepScore,
          detail: `${avgSleep.toFixed(1)} / 5`,
        },
        {
          key: 'stress',
          label: '抗壓平衡',
          score: stressBalanceScore,
          detail: `壓力 ${avgStress.toFixed(1)}`,
        },
      ]
    : [
        {
          key: 'consistency',
          label: '每週達標',
          score: consistencyScore,
          detail: `${weeklySessions}/${weeklyTargetDays} 天`,
        },
        {
          key: 'volume',
          label: volumeLabel,
          score: volumeScore,
          detail: volumeDetail,
        },
        {
          key: 'effort',
          label: '輕鬆不喘',
          score: effortScore,
          detail: avgRpe !== null ? `體感 ${avgRpe.toFixed(1)}` : '微笑節奏',
        },
        {
          key: 'joint',
          label: '關節保護',
          score: jointSafetyScore,
          detail: avgMaxPain <= 1 ? '無痛安全' : `不適 ${avgMaxPain.toFixed(1)}`,
        },
        {
          key: 'sleep',
          label: '睡眠品質',
          score: sleepScore,
          detail: `${avgSleep.toFixed(1)} / 5`,
        },
        {
          key: 'stress',
          label: '身心放鬆',
          score: stressBalanceScore,
          detail: `壓力 ${avgStress.toFixed(1)}`,
        },
      ];

  const overallScore = Math.round(
    axes.reduce((sum, a) => sum + a.score, 0) / axes.length
  );

  let statusBadge = '穩健累積中 ✨';
  let highlightLine = '每天動一點，身體會用輕盈回報你！';

  if (decision.statusLevel === 'red') {
    statusBadge = '聰明休養修復中 🌿';
    highlightLine = '懂得傾聽身體適時休養，才是走得最遠的運動哲學。';
  } else if (overallScore >= 85) {
    statusBadge = '無痛完訓模範 🔥';
    highlightLine = '規律、安全又兼顧恢復，一起把這份好能量傳出去！';
  } else if (overallScore >= 70) {
    statusBadge = '穩健推進中 💪';
    highlightLine = '不拼命、不受傷，穩定打卡就是最強的超能力！';
  } else if (weeklySessions === 0) {
    statusBadge = '暖身蓄力中 🌱';
    highlightLine = '萬事起頭難，換上鞋子動個 10 分鐘就算贏！';
  }

  const fmtShort = (d: string) =>
    `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  const dateRangeLabel = `${fmtShort(weekStartStr)} – ${fmtShort(todayStr)}`;

  return {
    axes,
    overallScore,
    statusBadge,
    highlightLine,
    weeklySessions,
    weeklyTargetDays,
    weeklyMinutes,
    weeklyDistanceKm,
    weeklySteps,
    dateRangeLabel,
  };
}

/**
 * 自動撰寫適合 Threads 或 Facebook 發文的中文貼文（附鼓勵親友動起來的語氣與選填邀請連結）
 */
export function buildSocialSharePost(params: {
  profile: UserProfile;
  radar: SixAxisRadarSummary;
  latestWorkout: WorkoutLog | null;
  mode: ShareCardMode;
  platform: SharePlatform;
  tone: ShareTone;
  includeInviteLink?: boolean;
  inviteCode?: string | null;
  origin?: string;
}): string {
  const {
    profile,
    radar,
    latestWorkout,
    mode,
    platform,
    tone,
    includeInviteLink = false,
    inviteCode,
    origin = 'https://sports.wsm.com.tw',
  } = params;

  const persona = getPersonaConfig(profile.personaId);
  const topAxis = [...radar.axes].sort((a, b) => b.score - a.score)[0];
  const inviteUrl =
    includeInviteLink && inviteCode
      ? buildInviteUrl(origin, inviteCode)
      : null;

  const hashtags =
    profile.personaId === 'yoga_mindful'
      ? '#瑜珈日常 #身心修復 #無痛運動 #最懂你的運動大師'
      : profile.personaId === 'brisk_walking'
      ? '#健走日常 #日行萬步 #無痛動起來 #最懂你的運動大師'
      : profile.personaId === 'slow_jogging'
      ? '#超慢跑 #180步頻 #不喘微笑跑 #最懂你的運動大師'
      : profile.personaId === 'wellness_starter'
      ? '#運動新手 #每天動一點 #健康習慣 #最懂你的運動大師'
      : '#跑步日常 #馬拉松訓練 #無痛完賽 #最懂你的運動大師';

  // ---- 模式 A：今日／最近單次訓練卡 ----
  if (mode === 'latest_workout' && latestWorkout) {
    const actLabel = getIntensityLabel(
      latestWorkout.intensity,
      persona.ui.hideTechnicalJargon
    );
    const statBits: string[] = [`${latestWorkout.durationMinutes} 分鐘`];
    if (latestWorkout.distanceKm && latestWorkout.distanceKm > 0) {
      statBits.push(`${latestWorkout.distanceKm} km`);
    }
    if (latestWorkout.avgPaceSecPerKm) {
      statBits.push(`配速 ${formatPace(latestWorkout.avgPaceSecPerKm)}`);
    }
    if (latestWorkout.avgHeartRate) {
      statBits.push(`均心率 ${latestWorkout.avgHeartRate} bpm`);
    }
    if (latestWorkout.steps && latestWorkout.steps > 0) {
      statBits.push(`${latestWorkout.steps.toLocaleString()} 步`);
    }
    const statLine = statBits.join(' • ');

    if (platform === 'threads') {
      const opener =
        tone === 'casual'
          ? `今天又把自己推出門動起來了 🙌`
          : tone === 'data_log'
          ? `📊 ${latestWorkout.workoutDate} 完訓打卡！`
          : `不求最快，但求無痛快樂動起來 ✨`;

      const lines = [
        opener,
        `今日項目：${actLabel}（${statLine}），體感輕鬆度 RPE ${latestWorkout.rpe}/10。`,
        tone === 'encouraging'
          ? `不管你是零基礎、健走還是超慢跑，今天只要動個 15 分鐘就超棒！有人今天也一起動了嗎？👇`
          : `本週狀態總分 ${radar.overallScore} 分（${radar.statusBadge}），繼續穩穩累積！`,
        ...(inviteUrl ? [`🤝 想一起互相加油打氣點這裡：${inviteUrl}`] : []),
        hashtags,
      ];
      return lines.join('\n\n');
    }

    // Facebook 單次完訓
    const lines = [
      `🏃 ${latestWorkout.workoutDate} 運動打卡｜${actLabel}`,
      `今天完成了 ${statLine}（體感喘累度 ${latestWorkout.rpe}/10），目前本週已經累積 ${radar.weeklySessions} 次運動、狀態總分 ${radar.overallScore} 分！`,
      tone === 'encouraging'
        ? `以前總覺得運動要喘到不行才有效，現在學會「聽身體的聲音、安全無痛」反而更能持續。不管你是剛起步的新手、散步健走、超慢跑還是準備賽事的跑友，今天也幫自己留 15 分鐘動一動吧！💪`
        : `這週表現最亮眼的是「${topAxis.label}（${topAxis.score} 分）」，平安完訓就是最好的進步。`,
      ...(inviteUrl
        ? [`歡迎一起加入我的運動夥伴圈，互相按讚加油不孤單：${inviteUrl}`]
        : []),
      hashtags,
    ];
    return lines.join('\n\n');
  }

  // ---- 模式 B：本週六維雷達統計圖卡 ----
  const weekSummaryParts: string[] = [
    `本週已完成 ${radar.weeklySessions} 次運動`,
    `累積 ${radar.weeklyMinutes} 分鐘`,
  ];
  if (radar.weeklyDistanceKm > 0) {
    weekSummaryParts.push(`${radar.weeklyDistanceKm} 公里`);
  } else if (radar.weeklySteps > 0) {
    weekSummaryParts.push(`${radar.weeklySteps.toLocaleString()} 步`);
  }
  const weekSummary = weekSummaryParts.join('、');

  if (platform === 'threads') {
    const opener =
      tone === 'casual'
        ? `曬一下本週的六維運動雷達圖 🕸️ 綜合 ${radar.overallScore} 分！`
        : tone === 'data_log'
        ? `📈 本週運動雷達結算（${radar.dateRangeLabel}）：${radar.overallScore} 分｜${radar.statusBadge}`
        : `動起來真的會上癮！本週運動雷達總分 ${radar.overallScore} 分 ✨`;

    const lines = [
      opener,
      `${weekSummary}，這週最強項目是「${topAxis.label} ${topAxis.score} 分」！`,
      tone === 'encouraging'
        ? `不用跟別人比速度，健走、超慢跑、瑜珈都能累積自己的健康雷達。朋友們這週動起來了沒？一起打卡互相加油！👏`
        : radar.highlightLine,
      ...(inviteUrl ? [`🤝 歡迎加入我的運動夥伴牆：${inviteUrl}`] : []),
      hashtags,
    ];
    return lines.join('\n\n');
  }

  // Facebook 本週雷達圖完整貼文
  const axisBullets = radar.axes
    .map((a) => `• ${a.label}：${a.score} 分（${a.detail}）`)
    .join('\n');

  const lines = [
    `📊 本週運動六維雷達戰報（${radar.dateRangeLabel}）｜總分 ${radar.overallScore} 分 ${radar.statusBadge}`,
    `${weekSummary}！匯入紀錄後系統直接幫我整理出本週身體與訓練的六大面向：\n${axisBullets}`,
    tone === 'encouraging'
      ? `以前運動常一頭熱就過度疲勞或膝蓋抗議，現在看著六維雷達把「睡眠、壓力、關節安全」一起顧好，反而越動越輕鬆！分享給身邊還沒開始動的朋友：不用怕 0 基礎，從每天 15 分鐘健走或超慢跑開始，我們一起互相加油！💪`
      : `這週「${topAxis.label}」表現最穩健（${topAxis.score} 分）。${radar.highlightLine}`,
    ...(inviteUrl
      ? [`🤝 想一起紀錄運動、互相擊掌加油，點這個連結用 Google 登入就能加入我的夥伴牆：\n${inviteUrl}`]
      : []),
    hashtags,
  ];
  return lines.join('\n\n');
}

export function buildThreadsIntentUrl(postText: string): string {
  return `https://www.threads.net/intent/post?text=${encodeURIComponent(
    postText.slice(0, 500)
  )}`;
}
