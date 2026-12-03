export default function OnboardingLoading() {
  return (
    <div className="min-h-dvh w-full bg-slate-100 sm:py-6 sm:px-4 flex justify-center">
      <div className="w-full max-w-md min-h-dvh sm:min-h-[calc(100dvh-3rem)] bg-white sm:rounded-[30px] sm:border sm:border-slate-200/80 p-5 space-y-4">
        <div className="h-7 w-40 rounded-xl bg-slate-100 animate-pulse" />
        <div className="h-2 w-full rounded-full bg-slate-100 animate-pulse" />
        <div className="h-36 w-full rounded-2xl bg-slate-100 animate-pulse" />
        <div className="h-36 w-full rounded-2xl bg-slate-100 animate-pulse" />
      </div>
    </div>
  );
}
