/// <reference path="./assets.d.ts" />

import {
  AnnotationMode,
  getDocument,
  PDFWorker,
  type PDFDocumentProxy,
  type RenderTask,
} from "pdfjs-dist";
import workerSource from "pdfjs-dist/build/pdf.worker.min.mjs?raw";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@claw-apps/ui";

export default function PdfPreview({ bytes, suffix }: { bytes: Uint8Array; suffix: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [document, setDocument] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [view, setView] = useState<{ page: number; error?: string }>();
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    const showLoadError = () => {
      if (active) setLoadError(true);
    };

    // 第一步，将随应用打包的脚本交给 Worker，兼容打包后的 file:// 页面。
    const source = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
    let port: Worker;
    try {
      port = new Worker(source, { type: "module" });
    } catch {
      URL.revokeObjectURL(source);
      showLoadError();
      return;
    }
    const worker = PDFWorker.create({ port });
    const releaseWorker = () => {
      worker.destroy();
      port.terminate();
      URL.revokeObjectURL(source);
    };
    port.addEventListener(
      "error",
      () => {
        showLoadError();
        releaseWorker();
      },
      { once: true },
    );

    // 第二步，在 Worker 中解析文件，界面只绘制页面内容。
    const task = getDocument({
      worker,
      data: new Uint8Array(bytes),
      enableXfa: false,
      disableWorkerRendering: true,
      useWasm: false,
      useSystemFonts: true,
      maxImageSize: 32_000_000,
    });
    void task.promise
      .then((loaded) => {
        if (active) setDocument(loaded);
      })
      .catch(showLoadError);
    return () => {
      active = false;
      void task
        .destroy()
        .catch(() => {})
        .finally(releaseWorker);
    };
  }, [bytes]);

  useEffect(() => {
    const target = canvas.current;
    if (!document || !target) return;
    let active = true;
    let render: RenderTask | undefined;

    void document
      .getPage(page)
      .then((current) => {
        if (!active) return;
        const size = current.getViewport({ scale: 1 });
        const scale = Math.min(2, 1800 / size.width, 2400 / size.height);
        const viewport = current.getViewport({ scale });
        target.width = Math.ceil(viewport.width);
        target.height = Math.ceil(viewport.height);
        render = current.render({
          canvas: target,
          viewport,
          annotationMode: AnnotationMode.DISABLE,
        });
        return render.promise;
      })
      .then(() => {
        if (active) setView({ page });
      })
      .catch(() => {
        if (active) setView({ page, error: "这一页无法预览。" });
      });
    return () => {
      active = false;
      render?.cancel();
    };
  }, [document, page]);

  if (loadError)
    return (
      <p className="page-feedback" role="alert">
        无法读取 PDF{suffix}
      </p>
    );
  if (!document)
    return (
      <p className="page-feedback" role="status">
        正在打开 PDF…
      </p>
    );
  const loading = view?.page !== page;
  const error = view?.page === page ? view.error : undefined;
  function turnPage(offset: number) {
    setView(undefined);
    setPage((previous) => previous + offset);
  }
  return (
    <div className="artifact-preview__pdf">
      <div className="artifact-preview__pdf-nav">
        <Button variant="secondary" disabled={page <= 1} onClick={() => turnPage(-1)}>
          <ChevronLeft size={16} aria-hidden="true" />
          上一页
        </Button>
        <span role="status">
          第 {page} / {document.numPages} 页
        </span>
        <Button
          variant="secondary"
          disabled={page >= document.numPages}
          onClick={() => turnPage(1)}
        >
          下一页
          <ChevronRight size={16} aria-hidden="true" />
        </Button>
      </div>
      {loading && (
        <p className="page-feedback" role="status">
          正在渲染页面…
        </p>
      )}
      {error && (
        <p className="page-feedback" role="alert">
          {error}
        </p>
      )}
      <canvas
        ref={canvas}
        hidden={loading || Boolean(error)}
        role="img"
        aria-label={`PDF 第 ${page} 页`}
      />
    </div>
  );
}
