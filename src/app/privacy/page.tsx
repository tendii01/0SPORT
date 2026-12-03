import Link from 'next/link';
import { MobileShell } from '@/components/layout/MobileShell';

export default function PrivacyPolicyPage() {
  return (
    <MobileShell headerTitle="隱私權政策" headerSubtitle="RunSense AI">
      <div className="px-5 py-6 space-y-5 text-xs leading-relaxed text-slate-700">
        <div className="space-y-1.5">
          <h2 className="text-base font-bold text-slate-900">
            RunSense AI 隱私權保護說明
          </h2>
          <p className="text-[11px] text-slate-400">最後更新日期：2026 年 12 月</p>
        </div>

        <section className="space-y-1.5">
          <h3 className="text-sm font-bold text-slate-900">1. 資料蒐集範圍</h3>
          <p>
            當您使用 Google 或 Strava 帳號登入本系統時，我們僅取得您的基本帳號識別資訊（如顯示名稱、電子郵件與大頭貼），以及您主動填寫或授權同步之運動紀錄、睡眠／壓力回饋與局部體感分數。
          </p>
        </section>

        <section className="space-y-1.5">
          <h3 className="text-sm font-bold text-slate-900">2. 資料使用目的</h3>
          <p>
            上述資料僅用於提供個人化運動安全紅線評估、趨勢圖表視覺化與 AI 復盤課表建議。我們絕不將您的個人資料販售、出租或提供予第三方行銷用途。
          </p>
        </section>

        <section className="space-y-1.5">
          <h3 className="text-sm font-bold text-slate-900">3. 資料安全與存取控制</h3>
          <p>
            所有帳號與訓練紀錄皆儲存於受 Row Level Security (RLS) 保護之雲端資料庫，僅限帳號本人存取。您可隨時於應用程式內刪除訓練紀錄或取消 Strava 授權。
          </p>
        </section>

        <div className="pt-2">
          <Link
            href="/login"
            className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition"
          >
            返回登入頁面
          </Link>
        </div>
      </div>
    </MobileShell>
  );
}
