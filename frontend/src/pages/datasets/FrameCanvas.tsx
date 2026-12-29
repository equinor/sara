import { useLayoutEffect, useRef } from "react";

export default function FrameCanvas({
  bitmap,
  name,
  thumbnail = false,
}: {
  bitmap: ImageBitmap;
  name: string;
  thumbnail?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const width = thumbnail ? 160 : bitmap.width;
  const height = thumbnail ? Math.round((160 * bitmap.height) / bitmap.width) : bitmap.height;
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
  }, [bitmap, width, height]);
  return <canvas ref={ref} width={width} height={height} role="img" aria-label={name} />;
}
