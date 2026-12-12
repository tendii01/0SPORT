'use client';

import React from 'react';
import { ChevronRight, UserPlus, Users } from 'lucide-react';
import type { FriendActivityItem, FriendCheerReceived } from '@/types';

interface FriendsSummaryCardProps {
  friends: FriendActivityItem[];
  receivedCheersToday: FriendCheerReceived[];
  loading?: boolean;
  onOpenFriendsHub: () => void;
}

export function FriendsSummaryCard({
  friends,
  receivedCheersToday,
  loading = false,
  onOpenFriendsHub,
}: FriendsSummaryCardProps) {
  const activeFriendsThisWeek = friends.filter(
    (f) => (f.weeklySessions ?? 0) > 0
  ).length;

  return (
    <button
      type="button"
      onClick={onOpenFriendsHub}
      className="w-full text-left rounded-2xl bg-white hover:bg-slate-50/80 border border-slate-200 p-4 space-y-2.5 transition active:scale-[0.99]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
            {friends.length > 0 ? (
              <Users className="w-4 h-4 text-emerald-600" />
            ) : (
              <UserPlus className="w-4 h-4 text-emerald-600" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 truncate">
              運動夥伴近況牆
              {friends.length > 0 ? `（${friends.length} 位夥伴）` : ''}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {loading
                ? '讀取夥伴動態中...'
                : friends.length > 0
                ? activeFriendsThisWeek > 0
                  ? `本週有 ${activeFriendsThisWeek} 位夥伴已完成運動打卡`
                  : '點進來看看夥伴近況、互相送出加油打氣'
                : '邀請朋友、家人或同學一起動起來'}
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
      </div>

      {receivedCheersToday.length > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-2 text-xs text-amber-950 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <span>{receivedCheersToday[0].emoji || '👏'}</span>
            <span className="truncate">
              {receivedCheersToday[0].senderName}
              {receivedCheersToday.length > 1
                ? ` 等 ${receivedCheersToday.length} 位夥伴`
                : ''}
              今天幫你加油打氣！
            </span>
          </div>
          {receivedCheersToday[0].message && (
            <p className="text-xs text-amber-900/90 leading-relaxed line-clamp-2">
              「{receivedCheersToday[0].message}」
            </p>
          )}
        </div>
      )}

      {friends.length > 0 && (
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center -space-x-2">
            {friends.slice(0, 5).map((f) =>
              f.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={f.friendId}
                  src={f.avatarUrl}
                  alt={f.fullName}
                  className="w-7 h-7 rounded-full object-cover border-2 border-white"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div
                  key={f.friendId}
                  className="w-7 h-7 rounded-full bg-slate-800 text-white text-xs font-bold flex items-center justify-center border-2 border-white"
                >
                  {f.fullName.slice(0, 1)}
                </div>
              )
            )}
            {friends.length > 5 && (
              <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center border-2 border-white">
                +{friends.length - 5}
              </div>
            )}
          </div>
          <span className="text-xs font-semibold text-emerald-700">
            查看近況與隱私設定
          </span>
        </div>
      )}
    </button>
  );
}
