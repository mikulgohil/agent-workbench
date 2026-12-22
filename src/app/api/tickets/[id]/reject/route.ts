import { decide } from "@/lib/run/decision";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  return decide((await params).id, false, req);
}
