# RunSense AI — AI 運動訓練與狀態管理系統 (MVP)

補足 Garmin / COROS 等運動手錶「只看心肺數據、不看局部傷痛與生活壓力」的盲區，透過高度模組化 Persona Config 同時服務 **零基礎／回鍋跑者**、**進階跑者** 與 **瑜珈／伸展族** 的 Mobile-first PWA Web App。

- 正式登入方式：**Google OAuth** 與 **Strava OAuth**（預設關閉訪客模式）。
- 完整架構規劃請見 [`PLAN.md`](./PLAN.md)；環境變數清單請見 [`.env.example`](./.env.example)。

## 本地開發

```bash
npm install
npm test
npm run dev
```

*(若本機開發尚未設定 OAuth 需暫時預覽，可在 `.env.local` 設 `NEXT_PUBLIC_ENABLE_GUEST_MODE=true`；正式站請維持 `false` 或不設定。)*
