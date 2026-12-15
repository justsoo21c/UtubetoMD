export function Brand({ children }: { children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-[15px] font-semibold tracking-tight">
        UtubetoMD
        <span className="ml-2 font-normal text-muted-foreground">투자 전략 영상 → 백테스트용 문서</span>
      </p>
      {children}
    </header>
  );
}
