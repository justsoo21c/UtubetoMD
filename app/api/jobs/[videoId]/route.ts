import { getApp } from "@/lib/app";
import { refuseOutsideRequest } from "@/lib/guard";
import { isVideoId } from "@/lib/youtube-url";

const missing = () => Response.json({ reason: "진행 중인 작업이 없습니다." }, { status: 404 });

export async function GET(request: Request, { params }: RouteContext<"/api/jobs/[videoId]">) {
  const refused = refuseOutsideRequest(request);
  if (refused) return refused;
  const { videoId } = await params;
  const job = isVideoId(videoId) ? getApp().jobs.view(videoId) : null;
  return job ? Response.json({ job }) : missing();
}

/** 중지 */
export async function DELETE(request: Request, { params }: RouteContext<"/api/jobs/[videoId]">) {
  const refused = refuseOutsideRequest(request);
  if (refused) return refused;
  const { videoId } = await params;
  if (!isVideoId(videoId)) return missing();
  getApp().jobs.stop(videoId);
  return Response.json({ ok: true });
}
