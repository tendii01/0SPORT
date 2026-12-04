import type { BodyPart, PersonaConfig, PersonaId } from '@/types';

export interface BodyPartMeta {
  value: BodyPart;
  label: string;
  hint: string;
}

export const BODY_PART_OPTIONS: BodyPartMeta[] = [
  // 下肢重點部位（跑步／健走／超慢跑）
  { value: 'knee', label: '膝蓋周邊', hint: '前側、外側或上下樓不適' },
  { value: 'plantar', label: '足底筋膜', hint: '早起第一步踩地不適或腳底痠痛' },
  { value: 'achilles', label: '阿基里斯腱', hint: '腳踝後方僵硬、緊繃或刺痛' },
  { value: 'calf', label: '小腿後側肌群', hint: '緊繃、抽筋或拉扯感' },
  { value: 'shin', label: '小腿前側（脛骨）', hint: '運動後悶痛或壓痛' },
  { value: 'hip_glute', label: '髖部／臀部', hint: '骨盆兩側或臀肌疲勞' },
  // 瑜珈／久坐伸展重點部位
  { value: 'lower_back', label: '下背／腰椎', hint: '久坐、走路或後彎後痠緊' },
  { value: 'wrist', label: '手腕關節', hint: '下犬式、平板撐地時壓迫不適' },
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

const WALKING_BODY_PARTS: BodyPart[] = [
  'knee',
  'plantar',
  'calf',
  'achilles',
  'hip_glute',
  'lower_back',
];

const SLOW_JOG_BODY_PARTS: BodyPart[] = [
  'plantar',
  'achilles',
  'calf',
  'knee',
  'shin',
  'lower_back',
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
 * Persona Config 註冊表（高度模組化核心 — 6 大族群）
 * ------------------------------------------------------------
 * 1. wellness_starter  想動一動・運動新手（推薦從健走或超慢跑入門，達標一鍵升級）
 * 2. brisk_walking     健走族（零騰空低衝擊＋選填步數）
 * 3. slow_jogging      超慢跑族（180 步頻節拍器＋前腳掌護足紅線）
 * 4. beginner_returner 零基礎／回鍋跑者
 * 5. advanced_runner   進階跑者
 * 6. yoga_mindful      瑜珈／伸展族
 */
export const PERSONA_CONFIGS: Record<PersonaId, PersonaConfig> = {
  wellness_starter: {
    id: 'wellness_starter',
    name: '想動一動・運動新手',
    shortName: '運動新手',
    badge: '推薦入門・達標可升級',
    tagline: '還沒決定做哪種運動？先從超慢跑或健走無痛起步',
    description:
      '專為平常沒運動習慣、想開始流點汗但怕受傷的你設計。系統會依你的偏好推薦先從「健走」或「超慢跑」入門，累積 6 次無痛練習後即可一鍵升級！',
    highlights: [
      '免手錶、零門檻：系統推薦先從「健走」或「超慢跑」開始',
      '前 2 週單次上限 ≤ 20 分鐘，絕不勉強、安全養成習慣',
      '專屬升級進度條：完成 6 次無痛練習後可一鍵升級為健走族或超慢跑族',
      '內建 180 節拍器與選填步數，無縫銜接下一階段',
    ],
    requiresWatch: false,
    watchLabel: '零門檻起步，不需任何裝備',
    workoutInputMode: 'walking_rpe',
    monitoredBodyParts: WALKING_BODY_PARTS,
    safetyRedLines: {
      initialProtectionWeeks: 2,
      initialWeeksMaxDurationMinutes: 20,
      maxComfortableRpe: 6,
      painDowngradeThreshold: 4,
      allowHrvOverridePain: false,
    },
    ui: {
      hideTechnicalJargon: true,
      showStravaIntegration: false,
      primaryMetricLabel: '新手養成進度',
      encouragementTone: 'gentle',
      accentColor: 'amber',
    },
    onboardingQuestions: [
      {
        id: 'ws_env',
        fieldKey: 'starter_preference',
        title: '你比較喜歡在哪裡開始動一動？',
        subtitle: '系統將依此優先推薦「超慢跑」或「健走」作為第一步',
        type: 'single_select',
        required: true,
        options: [
          {
            value: 'indoor_tv',
            label: '在家看電視／聽音樂輕鬆動',
            description: '優先推薦「180 步頻超慢跑」，免出門隨時開始',
          },
          {
            value: 'outdoor_walk',
            label: '去戶外公園、河濱散步吹風',
            description: '優先推薦「零騰空健走」，對膝蓋最友善',
          },
          {
            value: 'both',
            label: '兩者都可以，想交替試試看',
            description: '雨天室內超慢跑、好天氣戶外健走',
          },
        ],
      },
      {
        id: 'ws_days',
        fieldKey: 'weekly_days',
        title: '一開始，每週預計抽幾天動一動？',
        subtitle: '先求輕鬆做到，不求多！累積 6 次即可解鎖升級',
        type: 'single_select',
        required: true,
        options: [
          { value: '2', label: '每週 2 天', description: '最沒壓力的開始，穩定最重要' },
          { value: '3', label: '每週 3 天（推薦）', description: '約 2 週就能達成升級門檻' },
          { value: '4', label: '每週 4 天', description: '想快速建立日常運動節奏' },
        ],
      },
      {
        id: 'ws_duration',
        fieldKey: 'comfort_duration',
        title: '目前一次動多久會覺得剛剛好、不會太累？',
        subtitle: '前 2 週系統會幫你把關單次不超過 20 分鐘',
        type: 'slider',
        required: true,
        min: 10,
        max: 30,
        step: 5,
        defaultValue: 15,
        unit: '分鐘',
      },
      {
        id: 'ws_discomfort',
        fieldKey: 'past_discomfort',
        title: '平常走路或久站時，有沒有容易痠痛的部位？',
        subtitle: '若膝蓋或足底較敏感，系統會優先建議從零衝擊健走起步',
        type: 'multi_select',
        required: true,
        options: buildBodyPartQuestionOptions(WALKING_BODY_PARTS),
      },
    ],
  },

  brisk_walking: {
    id: 'brisk_walking',
    name: '健走族',
    shortName: '健走族',
    badge: '零騰空・護關節',
    tagline: '不追求跑步速度，用穩定健走累積健康與活力',
    description:
      '雙腳交替著地零騰空衝擊，最適合控糖減脂、保護膝蓋與日常養生。紀錄健走時間、輕鬆度與選填步數，守住足底與膝蓋安全線。',
    highlights: [
      '免手錶、零跑步術語：紀錄時間 + 輕鬆度 + 選填「步數」',
      '新手前 2 週防過量紅線：單次 ≤ 40 分鐘、避開硬走爬坡',
      '足底筋膜／膝蓋 ≥ 4 分強制休養，預防足底筋膜炎',
      '高壓或睡不好時自動轉為舒緩散步，無痛養成天天動習慣',
    ],
    requiresWatch: false,
    watchLabel: '手機計步即可，不需運動手錶',
    workoutInputMode: 'walking_rpe',
    monitoredBodyParts: WALKING_BODY_PARTS,
    safetyRedLines: {
      initialProtectionWeeks: 2,
      initialWeeksMaxDurationMinutes: 40,
      maxComfortableRpe: 6,
      painDowngradeThreshold: 4,
      allowHrvOverridePain: false,
    },
    ui: {
      hideTechnicalJargon: true,
      showStravaIntegration: false,
      primaryMetricLabel: '本週健走完成度',
      encouragementTone: 'gentle',
      accentColor: 'sky',
    },
    onboardingQuestions: [
      {
        id: 'bw_stage',
        fieldKey: 'walk_stage',
        title: '你目前的健走習慣比較接近哪一種？',
        subtitle: '新手前 2 週系統會幫你控制單次時間，避免走出足底筋膜炎',
        type: 'single_select',
        required: true,
        options: [
          {
            value: 'new_walker',
            label: '剛開始建立健走習慣',
            description: '前 2 週單次上限 40 分鐘，先以平地溫和健走為主',
          },
          {
            value: 'regular_walker',
            label: '已有規律健走習慣',
            description: '平常已能輕鬆走 30 分鐘以上，想兼顧健康與防傷',
          },
        ],
      },
      {
        id: 'bw_days',
        fieldKey: 'weekly_days',
        title: '每週希望安排幾天健走？',
        subtitle: '依照生活作息安排最容易持續的頻率',
        type: 'single_select',
        required: true,
        options: [
          { value: '3', label: '每週 3 天', description: '走一天休一天，膝蓋與足底好恢復' },
          { value: '4', label: '每週 4 天（推薦）', description: '穩定維持代謝與心肺活力' },
          { value: '5', label: '每週 5 天', description: '工作日飯後或晨間規律快走' },
          { value: '6', label: '幾乎每天輕鬆走', description: '把健走融入日常散步節奏' },
        ],
      },
      {
        id: 'bw_duration',
        fieldKey: 'comfort_duration',
        title: '目前一次最舒服的健走時間大概多久？',
        subtitle: '走完後微出汗、隔天腳底不會痛的長度最理想',
        type: 'slider',
        required: true,
        min: 20,
        max: 60,
        step: 5,
        defaultValue: 35,
        unit: '分鐘',
      },
      {
        id: 'bw_discomfort',
        fieldKey: 'past_discomfort',
        title: '平常走路較久時，哪些部位容易痠痛緊繃？',
        subtitle: '可複選，系統會特別盯緊這些部位的每日回饋',
        type: 'multi_select',
        required: true,
        options: buildBodyPartQuestionOptions(WALKING_BODY_PARTS),
      },
      {
        id: 'bw_goal',
        fieldKey: 'primary_goal',
        title: '這階段健走最想達成的目標是？',
        subtitle: 'AI 教練會依此調整每日鼓勵與 7 天節奏建議',
        type: 'single_select',
        required: true,
        options: [
          { value: 'metabolism', label: '維持代謝、血糖與體態管理', description: '穩定有氧消耗，餐後散步更有感' },
          { value: 'joint_health', label: '保護膝蓋與維持下肢肌力', description: '溫和強化腿部支撐，不傷關節' },
          { value: 'sleep_stress', label: '飯後消食與改善睡眠品質', description: '用輕鬆健走釋放整天壓力' },
          { value: 'daily_habit', label: '養成每天規律活動習慣', description: '不求走多快，平安打卡就是成功' },
        ],
      },
    ],
  },

  slow_jogging: {
    id: 'slow_jogging',
    name: '超慢跑族',
    shortName: '超慢跑',
    badge: '180 步頻・內建節拍器',
    tagline: '不痠、不痛、不硬、不喘，在家追劇也能安全跑',
    description:
      '專為台灣最夯的 180 步頻超慢跑設計！內建節拍器小工具，並針對前腳掌落地最容易受傷的足底、阿基里斯腱與小腿設立專屬安全紅線。',
    highlights: [
      '內建 180 BPM 節拍器（可微調 160–200），打開就能跟著跑',
      '「不喘紅線」：前次 RPE ≥ 7 自動提醒放慢回微笑步速',
      '前腳掌三部位（足底／阿基里斯腱／小腿）≥ 4 分強制護足休養',
      '新手前 2 週單次上限 ≤ 30 分鐘，防看劇跑太久導致足底發炎',
    ],
    requiresWatch: false,
    watchLabel: '內建 180 節拍器，不需手錶',
    workoutInputMode: 'slow_jog_rpe',
    monitoredBodyParts: SLOW_JOG_BODY_PARTS,
    safetyRedLines: {
      initialProtectionWeeks: 2,
      initialWeeksMaxDurationMinutes: 30,
      maxComfortableRpe: 6,
      painDowngradeThreshold: 4,
      allowHrvOverridePain: false,
    },
    ui: {
      hideTechnicalJargon: true,
      showStravaIntegration: false,
      primaryMetricLabel: '本週超慢跑完成度',
      encouragementTone: 'gentle',
      accentColor: 'teal',
    },
    onboardingQuestions: [
      {
        id: 'sj_stage',
        fieldKey: 'slow_jog_stage',
        title: '你目前的超慢跑階段是？',
        subtitle: '新手前 2 週單次會鎖定在 30 分鐘內，讓小腿與足底先適應',
        type: 'single_select',
        required: true,
        options: [
          {
            value: 'new_slow_jogger',
            label: '剛入門超慢跑新手',
            description: '前 2 週單次 ≤ 30 分鐘（鼓勵拆成早晚各 15 分）',
          },
          {
            value: 'regular_slow_jogger',
            label: '已跑一陣子、想規律維持',
            description: '已習慣 180 步頻節奏，重視無傷持續進步',
          },
        ],
      },
      {
        id: 'sj_surface',
        fieldKey: 'slow_jog_surface',
        title: '平常主要在哪種場地／裝備下超慢跑？',
        subtitle: '這會影響足底與阿基里斯腱的避震照護建議',
        type: 'single_select',
        required: true,
        options: [
          {
            value: 'indoor_barefoot',
            label: '室內客廳・赤腳或薄瑜珈墊',
            description: 'AI 會特別留意足底筋膜與阿基里斯腱緩衝提醒',
          },
          {
            value: 'indoor_shoes',
            label: '室內客廳・穿緩震運動鞋或厚墊',
            description: '避震條件佳，保護足底與腳踝',
          },
          {
            value: 'outdoor',
            label: '戶外公園、操場或河濱步道',
            description: '小步輕落地，享受戶外微笑步速',
          },
        ],
      },
      {
        id: 'sj_days',
        fieldKey: 'weekly_days',
        title: '每週預計安排幾天超慢跑？',
        subtitle: '穩定頻率比單次跑很久更重要',
        type: 'single_select',
        required: true,
        options: [
          { value: '3', label: '每週 3 天', description: '跑一天休一天，足底與小腿好修復' },
          { value: '4', label: '每週 4 天（推薦）', description: '穩健建立有氧底子與代謝力' },
          { value: '5', label: '每週 5 天', description: '規律追劇打卡，累積每週總時數' },
          { value: '6', label: '每天分段輕鬆跑', description: '飯後或早晚各 15 分鐘無負擔' },
        ],
      },
      {
        id: 'sj_duration',
        fieldKey: 'comfort_duration',
        title: '目前一次「不喘、可邊跑邊聊天」可維持多久？',
        subtitle: '保持微笑步速，做完不鐵腿的時間長度',
        type: 'slider',
        required: true,
        min: 10,
        max: 45,
        step: 5,
        defaultValue: 20,
        unit: '分鐘',
      },
      {
        id: 'sj_discomfort',
        fieldKey: 'past_discomfort',
        title: '練習後或平時，哪些部位最容易覺得緊繃？',
        subtitle: '足底、阿基里斯腱與小腿是超慢跑最需盯防的三個重點部位',
        type: 'multi_select',
        required: true,
        options: buildBodyPartQuestionOptions(SLOW_JOG_BODY_PARTS),
      },
    ],
  },

  beginner_returner: {
    id: 'beginner_returner',
    name: '零基礎／回鍋跑者',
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
      '補足 Garmin / COROS 只看心肺與 HRV 的盲區。結合穿戴裝置數據（配速、心率、HRV）與每日局部痠痛監測，不讓高 HRV 誤導你帶傷硬撐強度課表。',
    highlights: [
      '整合穿戴指標：配速、心率、HRV、週跑量與活動檔匯入',
      '每日 10 秒體感回報：局部痠痛 + 睡眠 + 生活壓力',
      '安全紅線：週跑量增幅嚴格限制 ≤ 10%',
      '安全紅線：任一部位痠痛 ≥ 4 分，無視高 HRV 強制降階課表',
    ],
    requiresWatch: false,
    watchLabel: '支援手錶數據與 TCX / GPX 匯入',
    workoutInputMode: 'strava_and_checkin',
    monitoredBodyParts: RUNNING_BODY_PARTS,
    safetyRedLines: {
      maxWeeklyVolumeIncreasePct: 10,
      painDowngradeThreshold: 4,
      allowHrvOverridePain: false,
    },
    ui: {
      hideTechnicalJargon: false,
      showStravaIntegration: process.env.NEXT_PUBLIC_ENABLE_STRAVA_LOGIN === 'true',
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
        title: '目前主要使用哪款運動手錶或紀錄方式？',
        subtitle: '協助我們對應 HRV、心率與活動檔（.tcx / .gpx）匯入格式',
        type: 'single_select',
        required: true,
        options: [
          { value: 'garmin', label: 'Garmin', description: '搭配 Garmin Connect 數據或 .tcx / .gpx 匯入' },
          { value: 'coros', label: 'COROS', description: '搭配 COROS App 數據或 .tcx / .gpx 匯入' },
          { value: 'apple_watch', label: 'Apple Watch', description: '搭配體能訓練數據與手動紀錄' },
          { value: 'other', label: '其他錶款或手機紀錄', description: '手動輸入距離、配速與 10 秒體感' },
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
  return PERSONA_CONFIGS.wellness_starter;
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
