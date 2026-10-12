import { getOwnDrop, LaunchError } from "@/server/drops/service";
import { themes, type Launch } from "@/lib/drops";
import { handleLaunchRequest } from "@/server/http";
import { renderLaunchCard } from "@/server/share/image";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return handleLaunchRequest(async () => {
    const drop = await getOwnDrop((await params).id);
    const selected =
      new URL(request.url).searchParams.get("theme") || drop.visualTheme;
    if (!themes.includes(selected as Launch["visualTheme"]))
      throw new LaunchError(400, "Choose a supported card theme.");
    const image = await renderLaunchCard(
      drop,
      selected as Launch["visualTheme"],
    );
    image.headers.set("Cache-Control", "private, no-store");
    image.headers.set("Vary", "Cookie");
    if (new URL(request.url).searchParams.get("download") === "1") {
      image.headers.set(
        "Content-Disposition",
        `attachment; filename="nextin-${drop.slug}-${selected}.png"`,
      );
    }
    return image;
  });
}
