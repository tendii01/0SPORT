import type { Metadata } from 'next';
import { SharedRaceCalendarCard } from '@/components/races/SharedRaceCalendarCard';
import { decodeRaceCalendarToken } from '@/lib/races/calendar';
import { getRaceCategoryShortLabel } from '@/lib/races/races';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const race = decodeRaceCalendarToken(token);

  if (race) {
    const cat = getRaceCategoryShortLabel(race.category);
    const dist = race.distanceKm ? ` ${race.distanceKm}K` : '';
    return {
      title: `📅 ${race.name}（${cat}${dist}）｜加入 Google 行事曆`,
      description: `${race.raceDate}${
        race.startTime ? ` ${race.startTime}` : ''
      }${race.venueName ? ` • ${race.venueName}` : ''} — 點此一鍵加入 Google 或手機行事曆！`,
    };
  }

  return {
    title: '賽事行事曆分享｜最懂你的運動大師',
    description: '一鍵將路跑賽事加入 Google 行事曆或手機行事曆。',
  };
}

export default async function SharedRaceCalendarPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const race = decodeRaceCalendarToken(token);

  return <SharedRaceCalendarCard race={race} />;
}
