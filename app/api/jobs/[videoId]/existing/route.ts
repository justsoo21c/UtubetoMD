import { getApp } from "@/lib/app";
import { refuseOutsideRequest } from "@/lib/guard";
import { isVideoId } from "@/lib/youtube-url";

/** 이미 저장된 문서를 다시 읽지 않고 그대로 열기 */
export async function POST(request: Request, { params }: RouteContext<"/api/jobs/[videoId]/existing">) {
  const refused = refuseOutsideRequest(request);
  if (refused) return refused;
  const { videoId } = await params;
  if (!isVideoId(videoId)) return Response.json({ reason: "요청이 올바르지 않습니다." }, { status: 400 });
  try {
    return Response.json({ job: getApp().jobs.openExisting(videoId) });
  } catch (error) {
    return Response.json({ reason: (error as Error).message }, { status: 404 });
  }
}
