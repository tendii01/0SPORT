export default function DashboardLoading() {
  return (
    <div className="min-h-dvh w-full bg-slate-100 sm:py-6 sm:px-4 flex justify-center">
      <div className="w-full max-w-md min-h-dvh sm:min-h-[calc(100dvh-3rem)] bg-white sm:rounded-[30px] sm:border sm:border-slate-200/80 p-5 space-y-4">
        <div className="h-8 w-44 rounded-xl bg-slate-100 animate-pulse" />
        <div className="h-44 w-full rounded-3xl bg-slate-900/10 animate-pulse" />
        <div className="h-28 w-full rounded-2xl bg-slate-100 animate-pulse" />
        <div className="h-28 w-full rounded-2xl bg-slate-100 animate-pulse" />
      </div>
    </div>
  );
}
