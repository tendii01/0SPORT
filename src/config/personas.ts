import type { BodyPart, PersonaConfig, PersonaId } from '@/types';

export interface BodyPartMeta {
  value: BodyPart;
  label: string;
  hint: string;
}

export const BODY_PART_OPTIONS: BodyPartMeta[] = [
  // 跑步下肢重點部位
  { value: 'knee', label: '膝蓋周邊', hint: '前側、外側或上下樓不適' },
  { value: 'shin', label: '小腿前側（脛骨）', hint: '跑後悶痛或壓痛' },
  { value: 'calf', label: '小腿後側肌群', hint: '緊繃、抽筋或拉扯感' },
  { value: 'achilles', label: '阿基里斯腱', hint: '腳踝後方僵硬或刺痛' },
  { value: 'plantar', label: '足底筋膜', hint: '早起第一步踩地不適' },
  { value: 'hip_glute', label: '髖部／臀部', hint: '骨盆兩側或臀肌疲勞' },
  // 瑜珈／伸展重點部位
  { value: 'wrist', label: '手腕關節', hint: '下犬式、平板撐地時壓迫不適' },
  { value: 'lower_back', label: '下背／腰椎', hint: '後彎、前彎或久坐後痠緊' },
  { value: 'neck_shoulder', label: '肩頸／上背', hint: '聳肩緊繃或辦公疲勞僵硬' },
  { value: 'hamstring', label: '大腿後側（膕繩肌）', hint: '前彎伸展時拉扯緊繃' },
];

const RUNNING_BODY_PARTS: BodyPart[] = [
  'knee',
  'shin',
  'calf',
  'achilles',
  'plantar',
  'hip_glute',
];

const YOGA_BODY_PARTS: BodyPart[] = [
  'wrist',
  'lower_back',
  'neck_shoulder',
  'hamstring',
  'knee',
  'hip_glute',
];

function buildBodyPartQuestionOptions(parts: BodyPart[]) {
  return [
    ...parts.map((partValue) => {
      const meta = BODY_PART_OPTIONS.find((item) => item.value === partValue)!;
      return {
        value: meta.value,
        label: meta.label,
        description: meta.hint,
      };
    }),
    {
      value: 'none',
      label: '目前皆無特別不適',
      description: '全身關節與肌肉狀態良好',
    },
  ];
}

/**
 * Persona Config 註冊表（高度模組化核心）
 * ------------------------------------------------------------
 * 所有族群的建檔題庫、監測身體部位、輸入模式、UI 術語開關與安全紅線皆集中於此。
 * 未來新增任何族群（如學生路跑族 student_runner、居家肌力族等），只需新增一筆設定即可！
 */
export const PERSONA_CONFIGS: Record<PersonaId, PersonaConfig> = {
  beginner_returner: {
    id: 'beginner_returner',
    name: '零基礎／回鍋族',
    shortName: '新手・回鍋',
    badge: '無需運動手錶',
    tagline: '不看複雜數據，安全養成無痛跑步習慣',
    description:
      '專為剛起步的新手與停跑一陣子的回鍋跑者設計。只需輸入「運動時間＋喘的程度 (RPE)」，系統幫你守住關節安全紅線。',
    highlights: [
      '免運動手錶：時間 + 體感 (1–10) 即可紀錄',
      '純新手前 2 週強制跑走交替，建立關節耐受',
      '回鍋族前 4 週禁止間歇跑，預防舊傷復發',
      '隱藏專業術語，聚焦每週完成度與防受傷提醒',
    ],
    requiresWatch: false,
    watchLabel: '手機即可開始，不需手錶',
    workoutInputMode: 'duration_rpe',
    monitoredBodyParts: RUNNING_BODY_PARTS,
    safetyRedLines: {
      pureBeginnerRunWalkOnlyWeeks: 2,
      returnerNoIntervalsWeeks: 4,
      painDowngradeThreshold: 4,
      allowHrvOverridePain: false,
    },
    ui: {
      hideTechnicalJargon: true,
      showStravaIntegration: false,
      primaryMetricLabel: '本週完成度',
      encouragementTone: 'gentle',
      accentColor: 'emerald',
    },
    onboardingQuestions: [
      {
        id: 'br_stage',
        fieldKey: 'runner_stage',
        title: '你目前的跑步起點比較接近哪一種？',
        subtitle: '這會決定系統前幾週為你套用的防受傷保護規則',
        type: 'single_select',
        required: true,
        options: [
          {
            value: 'pure_beginner',
            label: '零基礎純新手',
            description: '最近 3 個月幾乎沒有跑步經驗（前 2 週強制跑走交替）',
          },
          {
            value: 'returner',
            label: '停跑一陣子的回鍋族',
            description:
              '以前跑過，但中斷超過 1 個月或曾受傷（前 4 週禁止間歇跑）',
          },
        ],
      },
      {
        id: 'br_weekly_days',
        fieldKey: 'weekly_days',
        title: '每週想安排幾天出門動一動？',
        subtitle: '先求「做得到、不勉強」，完成比距離更重要',
        type: 'single_select',
        required: true,
        options: [
          { value: '2', label: '每週 2 天', description: '工作忙碌也能輕鬆維持的節奏' },
          { value: '3', label: '每週 3 天（推薦）', description: '跑一天休一天，最適合關節恢復' },
          { value: '4', label: '每週 4 天', description: '已有快走或基礎體能，想規律建立習慣' },
        ],
      },
      {
        id: 'br_duration',
        fieldKey: 'comfort_duration',
        title: '目前一次可以輕鬆運動多久？（包含快走）',
        subtitle: '選擇做完後「覺得舒服、明天還能動」的時間長度',
        type: 'slider',
        required: true,
        min: 15,
        max: 45,
        step: 5,
        defaultValue: 25,
        unit: '分鐘',
      },
      {
        id: 'br_discomfort',
        fieldKey: 'past_discomfort',
        title: '過去走路或運動時，有沒有容易緊繃不適的部位？',
        subtitle: '可複選，系統會特別留意這些部位的日常回饋',
        type: 'multi_select',
        required: true,
        options: buildBodyPartQuestionOptions(RUNNING_BODY_PARTS),
      },
      {
        id: 'br_goal',
        fieldKey: 'primary_goal',
        title: '接下來 4 週，你最想達成的小里程碑是？',
        subtitle: '沒有標準答案，選一個最讓你有動力的目標',
        type: 'single_select',
        required: true,
        options: [
          { value: 'habit', label: '穩定養成運動習慣', description: '不追求速度，每週平安打卡完成' },
          { value: 'continuous_20', label: '輕鬆連續慢跑 20 分鐘', description: '循序漸進從跑走交替進步到連續慢跑' },
          { value: 'stress_relief', label: '紓壓與改善睡眠品質', description: '把跑步當成釋放生活壓力的喘息時間' },
          { value: 'return_5k', label: '無痛回到 5 公里節奏', description: '找回以前的跑感，且這次不受傷' },
        ],
      },
    ],
  },

  advanced_runner: {
    id: 'advanced_runner',
    name: '進階跑者',
    shortName: '進階跑者',
    badge: '手錶盲區補強',
    tagline: '整合穿戴數據與 10 秒局部體感，守住防傷紅線',
    description:
      '補足 Garmin / COROS 只看心肺與 HRV 的盲區。結合預留 Strava 數據欄位與每日局部痠痛監測，不讓高 HRV 誤導你帶傷硬撐強度課表。',
    highlights: [
      '預留 Strava 數據欄位：配速、心率、HRV、週跑量',
      '每日 10 秒體感回報：局部痠痛 + 睡眠 + 生活壓力',
      '安全紅線：週跑量增幅嚴格限制 ≤ 10%',
      '安全紅線：任一部位痠痛 ≥ 4 分，無視高 HRV 強制降階課表',
    ],
    requiresWatch: false,
    watchLabel: '支援手錶 / Strava 欄位預留',
    workoutInputMode: 'strava_and_checkin',
    monitoredBodyParts: RUNNING_BODY_PARTS,
    safetyRedLines: {
      maxWeeklyVolumeIncreasePct: 10,
      painDowngradeThreshold: 4,
      allowHrvOverridePain: false,
    },
    ui: {
      hideTechnicalJargon: false,
      showStravaIntegration: true,
      primaryMetricLabel: '週跑量安全帶',
      encouragementTone: 'analytical',
      accentColor: 'indigo',
    },
    onboardingQuestions: [
      {
        id: 'adv_weekly_km',
        fieldKey: 'current_weekly_km',
        title: '近 4 週平均週跑量是多少公里？',
        subtitle: '系統將以此為基準計算 +10% 週跑量安全上限',
        type: 'slider',
        required: true,
        min: 15,
        max: 120,
        step: 5,
        defaultValue: 40,
        unit: 'km / 週',
      },
      {
        id: 'adv_target_race',
        fieldKey: 'target_race',
        title: '近期主要訓練目標或備賽距離？',
        subtitle: '用於調整後續週期化課表結構與負荷評估',
        type: 'single_select',
        required: true,
        options: [
          { value: '10k', label: '10K 速度突破', description: '提升閾值與速度耐力' },
          { value: 'half_marathon', label: '半程馬拉松 (21K)', description: '平衡有氧堆量與節奏跑' },
          { value: 'full_marathon', label: '全程馬拉松 (42K)', description: '高週跑量與長距離抗疲勞管理' },
          { value: 'base_building', label: '無賽事・有氧基礎堆量', description: '穩定累積跑量、保持無傷狀態' },
        ],
      },
      {
        id: 'adv_watch',
        fieldKey: 'watch_platform',
        title: '目前主要使用哪款運動手錶或數據平台？',
        subtitle: '協助我們對應 HRV、心率與後續 Strava 匯入欄位',
        type: 'single_select',
        required: true,
        options: [
          { value: 'garmin', label: 'Garmin', description: '搭配 Garmin Connect / Strava' },
          { value: 'coros', label: 'COROS', description: '搭配 COROS App / Strava' },
          { value: 'apple_watch', label: 'Apple Watch', description: '搭配體能訓練 / Strava' },
          { value: 'other', label: '其他錶款或手機紀錄', description: '手動輸入或由 Strava 同步' },
        ],
      },
      {
        id: 'adv_strava_mode',
        fieldKey: 'strava_ready',
        title: '是否於儀表板開啟 Strava 進階數據欄位？',
        subtitle: '將顯示配速、心率、HRV 與週跑量監控區（Phase 4 開放自動同步）',
        type: 'single_select',
        required: true,
        options: [
          { value: 'yes', label: '開啟完整進階欄位（推薦）', description: '顯示配速、平均心率、HRV 與 Strava 同步狀態' },
          { value: 'manual', label: '先以手動輸入＋10 秒體感為主', description: '保留欄位但簡化外部同步提示' },
        ],
      },
      {
        id: 'adv_watch_areas',
        fieldKey: 'pain_watch_areas',
        title: '高跑量期間，哪些部位最需要重點盯防？',
        subtitle: '任一部位達 ≥ 4 分時，系統會無視手錶綠燈強制降階明日課表',
        type: 'multi_select',
        required: true,
        options: buildBodyPartQuestionOptions(RUNNING_BODY_PARTS),
      },
    ],
  },

  yoga_mindful: {
    id: 'yoga_mindful',
    name: '瑜珈／伸展族',
    shortName: '瑜珈・伸展',
    badge: '無需手錶・身心平衡',
    tagline: '傾聽關節與呼吸，避開手腕與下背代償傷害',
    description:
      '專為規律練習瑜珈、皮拉提斯或伸展（無跑步習慣）設計。不看配速與里程，透過手腕、下背、肩頸等關節回饋與生活壓力，自動調整練習強度。',
    highlights: [
      '免手錶、零跑步術語：紀錄時間 + 體感 (RPE) + 瑜珈流派',
      '專屬監測部位：手腕、下背／腰椎、肩頸、腿後側與膝蓋',
      '安全紅線：手腕或下背痠痛 ≥ 4 分，強制避開撐體流瑜珈，改為修復／陰瑜珈',
      '整合睡眠品質與生活壓力，提供溫和的 AI 身心復盤與 7 天節奏',
    ],
    requiresWatch: false,
    watchLabel: '不需手錶，專注身體覺察',
    workoutInputMode: 'yoga_rpe',
    monitoredBodyParts: YOGA_BODY_PARTS,
    safetyRedLines: {
      painDowngradeThreshold: 4,
      allowHrvOverridePain: false,
      yogaWeightBearingAvoidParts: ['wrist', 'lower_back', 'neck_shoulder'],
    },
    ui: {
      hideTechnicalJargon: true,
      showStravaIntegration: false,
      primaryMetricLabel: '本週練習完成度',
      encouragementTone: 'gentle',
      accentColor: 'rose',
    },
    onboardingQuestions: [
      {
        id: 'yoga_weekly_days',
        fieldKey: 'weekly_days',
        title: '你每週通常會安排幾天練瑜珈或伸展？',
        subtitle: '不追求天天練，依照生活步調穩定滋養身心最重要',
        type: 'single_select',
        required: true,
        options: [
          { value: '1', label: '每週 1 天', description: '週末或固定一天深層放鬆' },
          { value: '2', label: '每週 2 天（推薦）', description: '剛剛好維持柔軟度與釋放工作緊繃' },
          { value: '3', label: '每週 3 天', description: '規律伸展搭配溫和核心穩定' },
          { value: '4', label: '每週 4 天以上', description: '已將瑜珈融入日常作息' },
        ],
      },
      {
        id: 'yoga_style',
        fieldKey: 'preferred_yoga_style',
        title: '平常最常練習哪一種瑜珈課程或風格？',
        subtitle: '協助系統判斷你的預設強度，關節不適時會自動降階保護',
        type: 'single_select',
        required: true,
        options: [
          { value: 'yoga_hatha', label: '哈達／基礎伸展瑜珈', description: '節奏穩健，兼顧伸展、體式停留與呼吸' },
          { value: 'yoga_flow', label: '流瑜珈 (Vinyasa)／核心力量', description: '串聯動作較多、包含下犬式與撐體肌力' },
          { value: 'yoga_restorative', label: '陰瑜珈／修復放鬆', description: '溫和深層伸展，著重副交感神經修復與助眠' },
        ],
      },
      {
        id: 'yoga_duration',
        fieldKey: 'comfort_duration',
        title: '每次上課或居家練習大約多長時間？',
        subtitle: '將用來安排你的 7 天建議練習長度',
        type: 'slider',
        required: true,
        min: 20,
        max: 90,
        step: 10,
        defaultValue: 60,
        unit: '分鐘',
      },
      {
        id: 'yoga_discomfort',
        fieldKey: 'past_discomfort',
        title: '練習體式或日常久坐時，哪些部位比較容易緊繃或不適？',
        subtitle: '可複選，系統會特別盯緊手腕撐地與下背代償風險',
        type: 'multi_select',
        required: true,
        options: buildBodyPartQuestionOptions(YOGA_BODY_PARTS),
      },
      {
        id: 'yoga_goal',
        fieldKey: 'primary_goal',
        title: '這階段練習瑜珈，最希望帶給自己什麼感受？',
        subtitle: 'AI 復盤教練會用最貼近你需求的語氣陪伴你',
        type: 'single_select',
        required: true,
        options: [
          { value: 'release_tension', label: '舒緩肩頸與下背緊繃', description: '釋放日常工作與久坐累積的僵硬感' },
          { value: 'stress_sleep', label: '放鬆壓力、提升睡眠品質', description: '透過呼吸與伸展找回平靜節奏' },
          { value: 'flexibility', label: '提升柔軟度與關節靈活', description: '循序開展髖部與腿後側，不勉強拉傷' },
          { value: 'gentle_core', label: '溫和強化核心與體態穩定', description: '穩定脊椎支撐力，同時保護手腕與膝蓋' },
        ],
      },
    ],
  },
};

export const PERSONA_LIST: PersonaConfig[] = Object.values(PERSONA_CONFIGS);

export function getPersonaConfig(
  personaId: PersonaId | string | undefined
): PersonaConfig {
  if (personaId && personaId in PERSONA_CONFIGS) {
    return PERSONA_CONFIGS[personaId as PersonaId];
  }
  return PERSONA_CONFIGS.beginner_returner;
}

export function getBodyPartOptionsForPersona(
  personaId: PersonaId | string | undefined
): BodyPartMeta[] {
  const persona = getPersonaConfig(personaId);
  return persona.monitoredBodyParts
    .map((part) => BODY_PART_OPTIONS.find((item) => item.value === part))
    .filter((item): item is BodyPartMeta => Boolean(item));
}

export function getBodyPartLabel(part: string): string {
  if (part === 'none') return '無特定不適';
  const found = BODY_PART_OPTIONS.find((item) => item.value === part);
  return found ? found.label : part;
}
