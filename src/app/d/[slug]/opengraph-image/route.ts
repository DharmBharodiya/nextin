import { getPublicDrop } from "@/server/drops/service";
import { renderLaunchCard } from "@/server/share/image";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const drop = await getPublicDrop((await params).slug);
  if (!drop)
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  return renderLaunchCard(drop, drop.visualTheme);
}
