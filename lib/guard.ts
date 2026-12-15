const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * 로그인이 없는 로컬 앱이다. 다른 웹사이트가 이 PC의 앱을 시켜
 * 영상을 읽거나 폴더를 열지 못하게, 이 PC의 화면에서 온 요청만 받는다.
 */
export function refuseOutsideRequest(request: Request): Response | null {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  const local = (value: string) => {
    try {
      return LOCAL.has(new URL(value).hostname);
    } catch {
      return false;
    }
  };
  if (local(`http://${host}`) && (origin === null || local(origin))) return null;
  return Response.json({ reason: "이 PC에서 연 화면에서만 쓸 수 있습니다." }, { status: 403 });
}
