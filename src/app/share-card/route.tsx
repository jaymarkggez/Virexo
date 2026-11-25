import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const dynamic = "force-static";

export async function GET() {
  const logo = await readFile(join(process.cwd(), "public/virexo.svg"), "base64");
  return new ImageResponse(
    <div style={{
      width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
      padding: "68px 84px", backgroundColor: "#101a22", color: "#f2f5fa", fontFamily: "sans-serif",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
        <img src={"data:image/svg+xml;base64," + logo} width={70} height={70} alt="" />
        <div style={{ display: "flex", fontWeight: 800, fontSize: 52, letterSpacing: -4 }}>virexo<span style={{ color: "#39e6b2" }}>.</span></div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", fontSize: 75, fontWeight: 800, letterSpacing: -4, lineHeight: 1.12 }}>
        <span>Transform anything.</span>
        <span style={{ color: "#39e6b2" }}>Simplify everything.</span>
      </div>
      <div style={{ display: "flex", fontSize: 28, color: "#bbcad4" }}>Media and file tools, right in your browser.</div>
    </div>,
    { width: 1200, height: 630 },
  );
}

