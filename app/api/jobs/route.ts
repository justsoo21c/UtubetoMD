import { getApp } from "@/lib/app";
import { refuseOutsideRequest } from "@/lib/guard";

export async function POST(request: Request) {
  const refused = refuseOutsideRequest(request);
  if (refused) return refused;
  const body = (await request.json().catch(() => null)) as { link?: unknown; reconvert?: unknown } | null;
  const result = getApp().jobs.start(typeof body?.link === "string" ? body.link : "", {
    reconvert: body?.reconvert === true,
  });
  if (result.ok) return Response.json({ job: result.job });
  // 이미 변환한 영상이면 읽기를 시작하지 않고 확인 안내용 정보를 함께 돌려준다(409).
  if (result.existing) return Response.json({ reason: result.reason, existing: result.existing }, { status: 409 });
  return Response.json({ reason: result.reason }, { status: 400 });
}
