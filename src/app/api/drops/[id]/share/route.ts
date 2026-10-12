import { getOwnDrop } from "@/server/drops/service";
import { handleLaunchRequest } from "@/server/http";
import { renderLaunchCard } from "@/server/share/image";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return handleLaunchRequest(async () => {
    const drop = await getOwnDrop((await params).id);
    const image = await renderLaunchCard(drop);
    image.headers.set("Cache-Control", "private, no-store");
    image.headers.set("Vary", "Cookie");
    if (new URL(request.url).searchParams.get("download") === "1") {
      image.headers.set(
        "Content-Disposition",
        `attachment; filename="nextin-${drop.slug}.png"`,
      );
    }
    return image;
  });
}
