# RunSense AI — AI 跑步訓練與狀態管理系統 (MVP) 開發計畫

## 1. 系統核心定位與設計原則

- **核心價值**：補足 Garmin / COROS 等運動手錶「只看心肺與 HRV、忽略局部傷痛與生活壓力」的決策盲區，同時讓沒有運動手錶的新手與回鍋跑者也能透過體感（時間 + RPE）安全建立跑步習慣。
- **Mobile-first 體驗**：全站採單手操作友善的行動端優先設計（最大內容寬度 `max-w-md` 置中模擬 App 容器、底部導覽列、大觸控按鈕、10 秒快速滑桿回報）。
- **Persona Config 驅動架構**：所有族群的建檔題庫、輸入欄位、UI 術語開關與安全紅線規則皆集中於 `src/config/personas.ts`。未來擴充新族群（如 `student_runner` 學生路跑族）僅需新增一筆 Config 定義，無需改寫核心流程元件。
- **雙層 AI 決策引擎**：
  1. **第一層：TypeScript 確定性規則引擎 (`src/lib/rules-engine/`)** — 執行不可妥協的安全紅線（例如局部痠痛 >= 4 分強制降階、週跑量增幅 <= 10%、純新手前 2 週跑走交替、回鍋族前 4 週禁間歇）。
  2. **第二層：Gemini API 復盤與教練建議 (`src/lib/ai/`)** — 在規則引擎確定的安全框架內，結合歷史體感、生活壓力與訓練紀錄，產生具同理心且可執行的個人化復盤與明日微調建議。

---

## 2. 技術棧

| 層級 | 技術選型 | 說明 |
| --- | --- | --- |
| 前端框架 | Next.js (App Router) + TypeScript | SSR / Route Handlers / Middleware 路由保護 |
| 樣式系統 | Tailwind CSS + Lucide Icons | Mobile-first 響應式介面與卡片元件 |
| 驗證與資料庫 | Supabase Auth (Google OAuth) + PostgreSQL | 使用 `@supabase/ssr` 處理 Cookie Session 與 RLS |
| 規則引擎 | Pure TypeScript (`src/lib/rules-engine/`) | 可單元測試的確定性安全紅線判斷 |
| 生成式 AI | Google Gemini API (`@google/genai`) | 每日訓練復盤、個人化課表說明與心理支持 |
| 外部串接（預留） | Strava OAuth / Webhook | 進階跑者配速、心率、HRV、週跑量匯入欄位 |

---

## 3. 資料夾結構

```text
0SPORT/
├── PLAN.md                              # 本專案架構與階段規劃書
├── .env.example                         # 環境變數範本
├── next.config.ts                       # Next.js 設定
├── package.json
├── tailwind.config.ts / postcss.config.mjs
├── supabase/
│   └── schema.sql                       # PostgreSQL 建表與 RLS Policy SQL
└── src/
    ├── middleware.ts                    # 路由保護 (/onboarding, /dashboard, /login)
    ├── types/
    │   └── index.ts                     # 全域 TypeScript 型別定義
    ├── config/
    │   └── personas.ts                  # Persona Config 註冊表（規則、題庫、UI 策略）
    ├── lib/
    │   ├── supabase/
    │   │   ├── client.ts                # Browser Supabase Client
    │   │   ├── server.ts                # Server Component / Route Handler Client
    │   │   └── middleware.ts            # Middleware Session 更新與檢查輔助
    │   ├── mock-auth.ts                 # 訪客體驗模式 (Mock User) Cookie/Storage 管理
    │   ├── rules-engine/                # [Phase 2] TypeScript 安全紅線規則引擎
    │   │   ├── evaluate.ts
    │   │   └── red-lines.ts
    │   └── ai/                          # [Phase 3] Gemini API 封裝與 Prompt 建構
    │       ├── gemini.ts
    │       └── prompts.ts
    ├── components/
    │   ├── layout/
    │   │   └── MobileShell.tsx          # 手機版優先外框、頂部列與底部導覽
    │   ├── auth/
    │   │   └── LoginCard.tsx            # Google OAuth + 訪客體驗模式登入元件
    │   ├── onboarding/
    │   │   └── OnboardingFlow.tsx       # Config 驅動的動態分流建檔精靈
    │   └── dashboard/
    │       ├── BeginnerDashboard.tsx    # 零基礎／回鍋族專屬儀表板（隱藏術語）
    │       └── AdvancedDashboard.tsx    # 進階跑者儀表板（Strava 預留 + 紅線狀態）
    └── app/
        ├── layout.tsx                   # 根佈局與字體/Metadata 設定
        ├── globals.css                  # Tailwind 樣式與設計 Tokens
        ├── page.tsx                     # 首頁重導向（依登入狀態導向 /login 或 /dashboard）
        ├── login/
        │   └── page.tsx                 # 登入頁（Google OAuth + 訪客體驗模式）
        ├── auth/
        │   └── callback/
        │       └── route.ts             # Google OAuth 回調、Session 建立與自動分流
        ├── onboarding/
        │   └── page.tsx                 # 動態分流建檔頁
        ├── dashboard/
        │   └── page.tsx                 # 個人化首頁儀表板
        └── api/                         # [Phase 2-3] Check-in / 訓練紀錄 / AI 復盤 API
            ├── checkin/route.ts
            ├── workouts/route.ts
            └── ai-review/route.ts
```

---

## 4. 核心 TypeScript 型別定義

```ts
// 支援的族群識別碼（未來擴充只需於此加入 union member 並於 personas.ts 新增設定）
export type PersonaId = 'beginner_returner' | 'advanced_runner';

// 零基礎／回鍋族細分階段
export type BeginnerSubType = 'pure_beginner' | 'returner';

// 身體痠痛監測部位
export type BodyPart =
  | 'knee'          // 膝蓋
  | 'shin'          // 脛骨 / 小腿前側
  | 'calf'          // 小腿肌
  | 'achilles'      // 阿基里斯腱
  | 'plantar'       // 足底筋膜
  | 'hip_glute';    // 髖部 / 臀部

// 課表強度等級
export type WorkoutIntensity =
  | 'rest'          // 完全休跑
  | 'run_walk'      // 跑走交替
  | 'easy'          // 輕鬆跑
  | 'steady'        // 穩定有氧跑
  | 'tempo'         // 節奏跑
  | 'interval'      // 間歇跑
  | 'long_run';     // 長距離跑

// 安全紅線設定（由 Persona Config 驅動）
export interface SafetyRedLinesConfig {
  /** 純新手強制跑走交替週數 */
  pureBeginnerRunWalkOnlyWeeks?: number;
  /** 回鍋族禁止間歇跑週數 */
  returnerNoIntervalsWeeks?: number;
  /** 週跑量最大增幅百分比 (e.g. 10 代表 10%) */
  maxWeeklyVolumeIncreasePct?: number;
  /** 任一部位痠痛達此分數（含）強制降階為輕鬆跑或休跑 (0-5 分) */
  painDowngradeThreshold: number;
  /** 是否允許高 HRV 覆蓋局部傷痛警告（本系統永遠為 false） */
  allowHrvOverridePain: false;
}

// 動態建檔題目定義
export type QuestionInputType = 'single_select' | 'multi_select' | 'number' | 'slider';

export interface OnboardingOption {
  value: string;
  label: string;
  description?: string;
}

export interface OnboardingQuestion {
  id: string;
  fieldKey: string;
  title: string;
  subtitle?: string;
  type: QuestionInputType;
  required: boolean;
  options?: OnboardingOption[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** 條件顯示：當某欄位等於指定值時才顯示 */
  showWhen?: {
    fieldKey: string;
    equals: string;
  };
}

// UI 呈現策略
export interface PersonaUiConfig {
  hideTechnicalJargon: boolean;         // 隱藏 HRV / 配速區間 / VO2Max 等術語
  showStravaIntegration: boolean;       // 顯示 Strava 數據欄位與串接預留
  primaryMetricLabel: string;           // 主指標文案
  encouragementTone: 'gentle' | 'analytical';
  accentColor: 'emerald' | 'indigo';
}

// 單一族群完整設定
export interface PersonaConfig {
  id: PersonaId;
  name: string;
  shortName: string;
  badge: string;
  tagline: string;
  description: string;
  highlights: string[];
  requiresWatch: boolean;
  workoutInputMode: 'duration_rpe' | 'strava_and_checkin';
  safetyRedLines: SafetyRedLinesConfig;
  ui: PersonaUiConfig;
  onboardingQuestions: OnboardingQuestion[];
}

// 使用者檔案 (對應 Supabase `profiles` 資料表)
export interface UserProfile {
  id: string;
  email?: string;
  fullName?: string;
  avatarUrl?: string;
  personaId: PersonaId;
  onboardingCompleted: boolean;
  /** 建檔問卷回答內容（依族群動態儲存） */
  onboardingAnswers: Record<string, string | number | string[]>;
  /** 開始計畫日期（用於計算第幾週以套用前 2 週 / 前 4 週紅線） */
  planStartDate: string;
  /** 進階跑者 Strava 預留欄位 */
  stravaConnected?: boolean;
  baselineWeeklyKm?: number;
  isGuest?: boolean;
  createdAt: string;
  updatedAt: string;
}

// 每日體感回報 (對應 `daily_checkins`)
export interface DailyCheckin {
  id: string;
  userId: string;
  checkinDate: string;                  // YYYY-MM-DD
  painMap: Partial<Record<BodyPart, number>>; // 0-5 分
  sleepQuality: number;                 // 1-5 分
  lifeStress: number;                   // 1-5 分
  readinessNote?: string;
  // 預留手錶 / Strava 同步指標
  watchHrvMs?: number | null;
  restingHrBpm?: number | null;
}

// 訓練紀錄 (對應 `workout_logs`)
export interface WorkoutLog {
  id: string;
  userId: string;
  workoutDate: string;
  intensity: WorkoutIntensity;
  durationMinutes: number;
  rpe: number;                          // 1-10
  // 進階跑者 / Strava 預留欄位
  distanceKm?: number | null;
  avgPaceSecPerKm?: number | null;
  avgHeartRate?: number | null;
  stravaActivityId?: string | null;
  notes?: string;
}

// 規則引擎評估結果 (Phase 2)
export interface RedLineViolation {
  ruleId: string;
  severity: 'block' | 'downgrade' | 'warning';
  title: string;
  reason: string;
  actionTaken: string;
}

export interface DailyDecision {
  originalIntensity: WorkoutIntensity;
  recommendedIntensity: WorkoutIntensity;
  wasDowngraded: boolean;
  triggeredRedLines: RedLineViolation[];
  recommendedDurationMinutes: number;
  aiSummary?: string;                   // 由 Gemini API 生成 (Phase 3)
}
```

---

## 5. 環境變數範本 (`.env.example`)

```env
# Supabase 專案設定 (於 Supabase Dashboard -> Project Settings -> API 取得)
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key

# 網站公開網址（Google OAuth Callback 使用，本地開發為 http://localhost:3000）
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# Google Gemini API 金鑰（Phase 3 AI 復盤引擎使用，僅限 Server 端讀取）
GEMINI_API_KEY=your-gemini-api-key

# Strava OAuth 預留欄位（Phase 4 外部穿戴資料同步用）
STRAVA_CLIENT_ID=
STRAVA_CLIENT_SECRET=
```

---

## 6. 四階段開發藍圖

### Phase 1：專案架構、認證分流、Persona Config 與核心 UI 骨架（本階段）
- 初始化 Next.js (App Router) + TypeScript + Tailwind CSS 專案與 Supabase SSR Client。
- 建立資料庫 Schema (`supabase/schema.sql`)，定義 `profiles`、`daily_checkins`、`workout_logs` 與 RLS 規則。
- 建立高度模組化的 `src/config/personas.ts`（實作 `beginner_returner` 與 `advanced_runner` 兩大族群設定、規則與建檔題庫）。
- 實作 `/login`（Google OAuth 登入 + 訪客體驗模式 Mock User）、`/auth/callback` 自動分流、以及 `src/middleware.ts` 路由保護。
- 實作 Config 驅動的動態建檔頁 `/onboarding` 與分眾基礎儀表板 `/dashboard`。
- **確認點**：停下來向您確認畫面設計、登入分流流程與資料結構。

### Phase 2：每日體感回報、訓練紀錄與 TypeScript 安全紅線引擎
- 實作「10 秒體感回報」互動元件（6 大部位局部痠痛 0-5 分、睡眠品質、生活壓力、手錶 HRV 手動/模擬輸入）。
- 實作訓練紀錄表單（零基礎／回鍋族：運動時間 + RPE；進階跑者：加入配速、心率、距離與 Strava 欄位）。
- 完成 `src/lib/rules-engine/` 確定性規則引擎與單元測試：
  - 純新手前 2 週強制跑走交替
  - 回鍋族前 4 週禁止間歇跑
  - 進階跑者週跑量增幅 > 10% 預警鎖定
  - 任一部位痠痛 >= 4 分強制降階明日課表（無視高 HRV 綠燈）
- 將今日決策卡片與即時紅線觸發狀態串接至 `/dashboard` 與 Supabase DB。

### Phase 3：Gemini API 復盤引擎與每週課表產生器
- 整合 `@google/genai`，建立結構化 Prompt（將規則引擎的「不可違背安全紅線」作為 System Constraint 注入）。
- 實作「AI 每日訓練復盤」與「防受傷白話解說」（依 `encouragementTone` 自動切換新手溫和鼓勵語氣 vs 進階跑者數據分析語氣）。
- 實作未來 7 天動態課表預覽與每日動態調整紀錄。

### Phase 4：Strava 數據串接、趨勢圖表與 PWA 行動化體驗
- 完成 Strava OAuth 授權流程與活動同步（自動帶入配速、心率、週跑量）。
- 加入週跑量安全帶趨勢圖、局部痠痛熱度追蹤與 RPE 負荷曲線。
- 加入 PWA Manifest 與行動端優化，並示範新增第三個族群（如 `student_runner` 學生路跑族）驗證架構擴充性。
