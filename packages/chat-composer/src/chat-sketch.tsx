import { useRef, useState, type PointerEvent } from "react";
import { Button } from "@claw-apps/ui";

// 将输入区的手绘内容导出为可随消息发送的 PNG。
export function ChatSketch({ onAttach }: { onAttach: (file: File) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<number | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [encoding, setEncoding] = useState(false);

  function draw(event: PointerEvent<HTMLCanvasElement>, start = false) {
    const surface = event.currentTarget;
    const context = surface.getContext("2d");
    if (!context) return;
    const bounds = surface.getBoundingClientRect();
    // 用画布内坐标绘制，避免缩放页面后笔迹与指针位置错开。
    const x = (event.clientX - bounds.left) * surface.width / bounds.width;
    const y = (event.clientY - bounds.top) * surface.height / bounds.height;
    if (start) {
      pointer.current = event.pointerId;
      surface.setPointerCapture(event.pointerId);
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x + 0.01, y);
      context.lineWidth = 4;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = "#27201d";
      setDrawn(true);
    } else {
      context.lineTo(x, y);
    }
    context.stroke();
  }

  function clear() {
    const surface = canvas.current;
    if (!surface) return;
    surface.getContext("2d")?.clearRect(0, 0, surface.width, surface.height);
    setDrawn(false);
  }

  function attach() {
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    if (!surface || !context || encoding) return;
    setEncoding(true);
    context.save();
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, surface.width, surface.height);
    context.restore();
    surface.toBlob((blob) => {
      setEncoding(false);
      if (blob) onAttach(new File([blob], "草图.png", { type: "image/png" }));
    }, "image/png");
  }

  return (
    <>
      <h3>绘图</h3>
      <canvas ref={canvas} className="composer__canvas" width={640} height={300} aria-label="草图画板"
        onPointerDown={(event) => { if (event.button === 0 && pointer.current === null) draw(event, true); }}
        onPointerMove={(event) => { if (pointer.current === event.pointerId) draw(event); }}
        onLostPointerCapture={(event) => { if (pointer.current === event.pointerId) pointer.current = null; }}>
        当前环境无法使用草图画板。
      </canvas>
      <div className="composer__popover-actions">
        <Button variant="ghost" disabled={!drawn || encoding} onClick={clear}>清空</Button>
        <Button variant="secondary" disabled={!drawn || encoding} onClick={attach}>附加草图</Button>
      </div>
    </>
  );
}
