export interface DailyCheerTemplate {
  emoji: string;
  title: string;
  /** 不含寄件者姓名的趣味金句本體，適合顯示於 App 內卡片與推播 */
  line: string;
  /** 推播內文開頭動詞片語（會接在 senderName 後方，例如「幫你點燃今日運動魂」） */
  actionLead: string;
}

export interface DailyCheerResolved {
  emoji: string;
  title: string;
  /** 完整推播內文（含寄件者姓名） */
  body: string;
  /** App 內卡片顯示的精簡趣味語錄 */
  shortLine: string;
  index: number;
}

/**
 * 36 組台灣口吻、幽默又暖心的每日運動加油語錄（涵蓋跑步、超慢跑、健走、瑜珈與休養族）
 * 總數 > 31，搭配日期遞增偏移演算法可確保任意一個月（連續 31 天）內 100% 不重複。
 */
export const DAILY_CHEER_POOL: readonly DailyCheerTemplate[] = [
  {
    emoji: '🔥',
    title: '🔥 收到夥伴熱血點火！',
    actionLead: '幫你點燃今日運動魂',
    line: '先換上運動鞋，就已經贏過 80% 還在沙發上的人啦！',
  },
  {
    emoji: '🔋',
    title: '🔋 夥伴傳來滿格電量！',
    actionLead: '隔空幫你充飽電',
    line: '動一動不是消耗體力，是在幫明天的自己存健康本錢！',
  },
  {
    emoji: '🐢',
    title: '🐢 慢就是快，穩穩推進！',
    actionLead: '幫你加油打氣',
    line: '就算今天只動 10 分鐘，烏龜穩穩走也贏過睡過頭的兔子！',
  },
  {
    emoji: '⚡',
    title: '⚡ 粒線體發電廠開工囉！',
    actionLead: '提醒你開機暖身',
    line: '輕鬆動起來，腿部微血管與粒線體都在替你默默升級中！',
  },
  {
    emoji: '🍌',
    title: '🍌 夥伴遞上一根能量香蕉！',
    actionLead: '幫你補滿能量',
    line: '流一點汗、喝口水，今天的煩惱就順便跟著汗水排掉吧！',
  },
  {
    emoji: '🎉',
    title: '🎉 今日份快樂多巴胺已送達！',
    actionLead: '幫你按讚加油',
    line: '不求破紀錄，只要今天比昨天多愛自己一點點就超棒！',
  },
  {
    emoji: '🚀',
    title: '🚀 逃脫沙發引力計畫啟動！',
    actionLead: '在身後推你一把',
    line: '最難的從來不是運動本身，而是離開沙發的那第一步，加油！',
  },
  {
    emoji: '☀️',
    title: '☀️ 夥伴送來陽光應援！',
    actionLead: '幫你加油打氣',
    line: '出門曬曬太陽動一動，心情會跟腳步一樣慢慢亮起來！',
  },
  {
    emoji: '🎯',
    title: '🎯 今日健康打卡神隊友！',
    actionLead: '給你一個大讚',
    line: '有夥伴一起互相盯場，今天想偷懶都變得有點不好意思囉！',
  },
  {
    emoji: '💆',
    title: '💆 溫柔照顧身體就是贏家！',
    actionLead: '傳來暖心加油',
    line: '有力就輕鬆動、覺得累就安心伸展，無痛長久才是最強運動大師！',
  },
  {
    emoji: '🏆',
    title: '🏆 今日隱形金牌得主！',
    actionLead: '頒發今日堅持獎給你',
    line: '每一次願意出發，都是在幫未來的自己囤積體力與活力！',
  },
  {
    emoji: '🎵',
    title: '🎵 輕快節奏響起來！',
    actionLead: '幫你打節拍應援',
    line: '戴上耳機、邁開輕快小步伐，把今天的壓力通通踩在腳底下！',
  },
  {
    emoji: '🌱',
    title: '🌱 每天灌溉一點健康種子！',
    actionLead: '幫你澆水加油',
    line: '運動就像存複利，每天一點點，三個月後會超感謝今天的自己！',
  },
  {
    emoji: '👟',
    title: '👟 你的運動鞋在門口呼喚你！',
    actionLead: '幫鞋櫃傳話給你',
    line: '鞋子說它今天想出門透透氣，順便帶你去收集好心情！',
  },
  {
    emoji: '🌈',
    title: '🌈 動完一定比動前更開心！',
    actionLead: '拍胸脯跟你保證',
    line: '沒有人會後悔出門運動，但很多人後悔沒出門，一起加油！',
  },
  {
    emoji: '🫶',
    title: '🫶 夥伴遠端擊掌成功！',
    actionLead: '跟你隔空擊個掌',
    line: '一個人走得快，但有一群夥伴互相加油，我們一定走得更遠！',
  },
  {
    emoji: '💨',
    title: '💨 去吹吹風、流點舒服的汗！',
    actionLead: '幫你熱血應援',
    line: '把腦袋裡的待辦清單暫停 20 分鐘，專心享受呼吸與腳步吧！',
  },
  {
    emoji: '🧩',
    title: '🧩 拼上今天的健康拼圖！',
    actionLead: '幫你加油打氣',
    line: '今天這塊運動拼圖就差你完成，輕鬆動一動就能漂亮收工！',
  },
  {
    emoji: '🌟',
    title: '🌟 你比自己想像的更有毅力！',
    actionLead: '給你掌聲鼓勵',
    line: '能持續走到今天已經很了不起，繼續照著自己的步調閃閃發亮！',
  },
  {
    emoji: '🥤',
    title: '🥤 運動完這杯水特別甜！',
    actionLead: '幫你加油打氣',
    line: '先去活動筋骨流點汗，等一下喝下的第一口水保證比手搖飲還過癮！',
  },
  {
    emoji: '🧘',
    title: '🧘 伸展一下，肩膀放下 5 公分！',
    actionLead: '溫柔提醒你',
    line: '不管是快走、超慢跑還是拉筋，讓身體舒展開來就是最棒的投資！',
  },
  {
    emoji: '🚦',
    title: '🚦 跟著紅黃綠燈安全前進！',
    actionLead: '幫你加油應援',
    line: '綠燈開心動、黃紅燈安心養，懂聽身體聲音的人才能動一輩子！',
  },
  {
    emoji: '🎈',
    title: '🎈 幫心情充氣，輕盈出發！',
    actionLead: '傳來加油打氣',
    line: '別給自己太大壓力，把今天的運動當成一場輕鬆的微旅行吧！',
  },
  {
    emoji: '💎',
    title: '💎 自律是最保值的珠寶！',
    actionLead: '給你按個大讚',
    line: '別人花錢買保養品，你靠流汗與呼吸就能越動越年輕！',
  },
  {
    emoji: '🐕',
    title: '🐕 像出門散步的小狗一樣開心！',
    actionLead: '幫你加油打氣',
    line: '今天不拚成績，單純享受身體能自由活動的快樂就滿分啦！',
  },
  {
    emoji: '🌊',
    title: '🌊 像海浪一樣有節奏地前進！',
    actionLead: '幫你溫柔打氣',
    line: '呼吸放慢、腳步放輕，維持自己最舒服的節奏就能走得好久！',
  },
  {
    emoji: '🍀',
    title: '🍀 好運藏在流過的每一滴汗裡！',
    actionLead: '送上幸運加油',
    line: '願你今天腳步輕盈、膝蓋乖巧、回程心情直接衝上滿分！',
  },
  {
    emoji: '🔔',
    title: '🔔 叮咚！夥伴點名時間到！',
    actionLead: '微笑點名應援中',
    line: '今天不管動幾分鐘，只要有開始，我們就先幫你鼓掌 10 秒鐘！',
  },
  {
    emoji: '🧭',
    title: '🧭 方向對了，慢一點也會到！',
    actionLead: '幫你加油打氣',
    line: '不用跟別人比速度，跟昨天的自己比，有持續就是最強王者！',
  },
  {
    emoji: '☕',
    title: '☕ 比咖啡更提神的天然開關！',
    actionLead: '幫你按讚打氣',
    line: '覺得昏沉沒精神嗎？動個 15 分鐘，保證比雙份美式還醒腦！',
  },
  {
    emoji: '🪁',
    title: '🪁 迎著風，把疲憊通通放飛！',
    actionLead: '幫你加油打氣',
    line: '換上舒服的裝備去活動筋骨，今天的你一定帥氣又健康！',
  },
  {
    emoji: '🍽️',
    title: '🍽️ 今日份美食扣打應援團！',
    actionLead: '在場邊大喊加油',
    line: '多動這 15 分鐘，晚餐就能多吃兩口好料還完全無罪惡感！',
  },
  {
    emoji: '🎶',
    title: '🎶 身體會記住你的每一份努力！',
    actionLead: '幫你按讚鼓勵',
    line: '也許今天看不出巨大改變，但身體正在悄悄變得更強壯喔！',
  },
  {
    emoji: '🏅',
    title: '🏅 完賽精神從日常累積！',
    actionLead: '幫你加油打氣',
    line: '大賽事的從容與微笑，都來自平常這些看起來很輕鬆的小練習！',
  },
  {
    emoji: '🌤️',
    title: '🌤️ 天氣好壞都擋不住好心情！',
    actionLead: '幫你熱情打氣',
    line: '外面下雨就在家超慢跑或伸展，好心情永遠不受天氣影響！',
  },
  {
    emoji: '🤝',
    title: '🤝 說好要一起健康變老的喔！',
    actionLead: '傳來最真心的加油',
    line: '今天也一起好好照顧身體，十年後我們還要一起開心到處玩！',
  },
];

function parseDateStringToDayNumber(dateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return Math.floor(Date.now() / 86_400_000);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function stableHash32(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * 依據台北日期與寄件者／收件者配對，決定當天專屬的趣味加油金句：
 * - 同一組夥伴連續 36 天（超過一整個月 31 天）100% 不重複
 * - 同天不同夥伴加油也會自然錯開語句，不顯得制式
 * - 推播與 App 內卡片共用同一組演算法，前後端文字完全一致且無需資料庫改表
 */
export function getDailyCheerMessage(params: {
  dateStr: string;
  senderId: string;
  receiverId: string;
  senderName?: string | null;
}): DailyCheerResolved {
  const poolLen = DAILY_CHEER_POOL.length;
  const dayNum = parseDateStringToDayNumber(params.dateStr);
  const pairOffset = stableHash32(`${params.senderId}:${params.receiverId}`) % poolLen;
  const index = (((dayNum + pairOffset) % poolLen) + poolLen) % poolLen;
  const tpl = DAILY_CHEER_POOL[index];
  const displayName = params.senderName?.trim() || '你的運動夥伴';

  return {
    emoji: tpl.emoji,
    title: tpl.title,
    body: `${displayName} ${tpl.actionLead}：${tpl.line}`,
    shortLine: tpl.line,
    index,
  };
}
