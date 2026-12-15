import { getApp } from "@/lib/app";
import { refuseOutsideRequest } from "@/lib/guard";
import type { Decisions } from "@/lib/types";
import { isVideoId } from "@/lib/youtube-url";

/** 문서 만들기 */
export async function POST(request: Request, { params }: RouteContext<"/api/jobs/[videoId]/document">) {
  const refused = refuseOutsideRequest(request);
  if (refused) return refused;
  const { videoId } = await params;
  const body = (await request.json().catch(() => null)) as { decisions?: Decisions } | null;
  if (!isVideoId(videoId) || typeof body?.decisions !== "object" || body.decisions === null) {
    return Response.json({ reason: "요청이 올바르지 않습니다." }, { status: 400 });
  }
  try {
    return Response.json({ job: getApp().jobs.finalize(videoId, body.decisions) });
  } catch (error) {
    return Response.json({ reason: (error as Error).message }, { status: 400 });
  }
}
