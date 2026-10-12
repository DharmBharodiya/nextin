import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { formatLaunchDate, type Launch } from "@/lib/drops";

type CardLaunch = Pick<Launch, "title" | "capacity" | "startsAt">;
let fonts:
  | Promise<
      {
        name: string;
        data: ArrayBuffer;
        weight: 400;
        style: "normal" | "italic";
      }[]
    >
  | undefined;
function loadFonts() {
  return (fonts ??= Promise.all(
    [
      ["Geist", "Geist-Regular.ttf", "normal"],
      ["Geist Mono", "GeistMono-Regular.ttf", "normal"],
      ["Instrument Serif", "InstrumentSerif-Italic.ttf", "italic"],
    ].map(async ([name, file, style]) => ({
      name,
      data: new Uint8Array(
        await readFile(path.join(process.cwd(), "assets", "fonts", file)),
      ).buffer,
      weight: 400 as const,
      style: style as "normal" | "italic",
    })),
  ));
}

export async function renderLaunchCard(
  drop: CardLaunch,
  theme: Launch["visualTheme"] = "editorial",
) {
  const dark = theme === "poster";
  const editorial = theme === "editorial";
  const border = dark ? "#303033" : "#E3E3E1";
  const titleSize =
    drop.title.length > 80 ? 44 : drop.title.length > 45 ? 62 : 94;
  const label = {
    fontFamily: "Geist Mono",
    fontSize: 15,
    color: dark ? "#929296" : "#666664",
    letterSpacing: 1.5,
  };
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        background: dark ? "#0D0D0E" : "#FAFAF9",
        color: dark ? "#F3F3F1" : "#121212",
        padding: "44px 64px",
        fontFamily: "Geist",
        fontWeight: 400,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingBottom: 24,
          borderBottom: `1px solid ${border}`,
        }}
      >
        <div style={{ display: "flex", fontSize: 32, letterSpacing: -1.5 }}>
          nextin
        </div>
        <div style={label}>LIMITED ACCESS</div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          justifyContent: "center",
          padding: "24px 0",
        }}
      >
        <div
          style={{
            display: "flex",
            fontFamily: editorial ? "Geist Mono" : "Instrument Serif",
            fontStyle: editorial ? "normal" : "italic",
            fontSize: editorial ? 17 : 36,
            marginBottom: 18,
          }}
        >
          The launch layer for what’s next.
        </div>
        <div
          style={{
            display: "flex",
            fontSize: titleSize,
            fontFamily: editorial ? "Instrument Serif" : "Geist",
            fontStyle: editorial ? "italic" : "normal",
            lineHeight: 1.04,
            letterSpacing: editorial ? -1 : -3,
            wordBreak: drop.title.split(/\s+/).some((word) => word.length > 25)
              ? "break-all"
              : "normal",
          }}
        >
          {drop.title}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          borderTop: `1px solid ${border}`,
          paddingTop: 24,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={label}>INVITATION CAPACITY</div>
          <div
            style={{ display: "flex", fontSize: 24 }}
          >{`${drop.capacity.toLocaleString("en")} invitations`}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={label}>LAUNCH DATE</div>
          <div style={{ fontSize: 24 }}>{formatLaunchDate(drop.startsAt)}</div>
        </div>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: await loadFonts(),
      headers: { "Cache-Control": "no-store" },
    },
  );
}
