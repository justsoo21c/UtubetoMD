import { getApp } from "@/lib/app";
import { refuseOutsideRequest } from "@/lib/guard";
import { isVideoId } from "@/lib/youtube-url";

/** 요청문 복사를 기록한다(출시 후 점검에서 센다). */
export async function POST(request: Request, { params }: RouteContext<"/api/jobs/[videoId]/copied">) {
  const refused = refuseOutsideRequest(request);
  if (refused) return refused;
  const { videoId } = await params;
  if (!isVideoId(videoId)) return Response.json({ reason: "요청이 올바르지 않습니다." }, { status: 400 });
  getApp().storage.appendLog({ type: "copied", videoId, at: new Date().toISOString() });
  return Response.json({ ok: true });
}
