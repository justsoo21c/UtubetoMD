import { getApp } from "@/lib/app";
import { refuseOutsideRequest } from "@/lib/guard";

export async function POST(request: Request) {
  const refused = refuseOutsideRequest(request);
  if (refused) return refused;
  const body = (await request.json().catch(() => null)) as { link?: unknown } | null;
  const result = getApp().jobs.start(typeof body?.link === "string" ? body.link : "");
  return result.ok ? Response.json({ job: result.job }) : Response.json({ reason: result.reason }, { status: 400 });
}
