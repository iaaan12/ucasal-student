import { ImageResponse } from "next/og";

const supportedSizes = new Set([192, 512]);

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> },
): Promise<Response> {
  const requestedSize = Number((await params).size);
  if (!supportedSizes.has(requestedSize)) {
    return new Response(null, { status: 404 });
  }

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "white",
        background: "#4F7892",
        fontSize: Math.round(requestedSize * 0.49),
        fontWeight: 700,
      }}
    >
      U
    </div>,
    { width: requestedSize, height: requestedSize },
  );
}
