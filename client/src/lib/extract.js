/**
 * All extraction runs in the browser so big files never leave the device.
 * pdfjs-dist handles PDFs, Tesseract.js (in its own Web Worker) handles images.
 */

let pdfjsPromise = null;
function loadPdf() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]).then(([mod, workerUrl]) => {
      let src = workerUrl;
      if (typeof src !== "string") {
        src = src?.href || src?.default || src?.url || "";
      }
      if (src) mod.GlobalWorkerOptions.workerSrc = src;
      return mod;
    });
  }
  return pdfjsPromise;
}

let tesseractPromise = null;
function loadTesseract() {
  if (!tesseractPromise) {
    tesseractPromise = import("tesseract.js");
  }
  return tesseractPromise;
}

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export const MAX_IMAGE_PAGES = 20;

export function validateFiles(files, existingImages = 0) {
  const errors = [];
  let pdfCount = 0;
  for (const f of files) {
    if (f.type === "application/pdf") pdfCount++;
    else if (!IMAGE_TYPES.includes(f.type))
      errors.push(`"${f.name}" — unsupported type. Use PDF, JPG, PNG or WebP.`);
    if (pdfCount > 1) errors.push("Only one PDF can be processed at a time.");
    if (f.size > 15 * 1024 * 1024) errors.push(`"${f.name}" is larger than 15 MB.`);
  }
  const totalImages = files.filter((f) => IMAGE_TYPES.includes(f.type)).length + existingImages;
  if (totalImages > MAX_IMAGE_PAGES) {
    errors.push(
      `You can upload at most ${MAX_IMAGE_PAGES} photos per book (you'd have ${totalImages}).`,
    );
  }
  return errors;
}

function renderPageToCanvas(page, { maxWidth = 420, scale: forcedScale } = {}) {
  const vp = page.getViewport({ scale: 1 });
  const scale = forcedScale || Math.min(1, maxWidth / vp.width);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext("2d");
  return page.render({ canvasContext: ctx, viewport }).promise.then(() => canvas);
}

export async function canvasToDataUrl(canvas, maxWidth = 420, quality = 0.72) {
  const scale = Math.min(1, maxWidth / canvas.width);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(canvas.width * scale));
  out.height = Math.max(1, Math.round(canvas.height * scale));
  out.getContext("2d").drawImage(canvas, 0, 0, out.width, out.height);
  try {
    return out.toDataURL("image/jpeg", quality);
  } catch {
    return "";
  }
}

export function fileToDataUrl(file, maxWidth = 420, quality = 0.72) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch {
        URL.revokeObjectURL(url);
        resolve("");
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve("");
    };
    img.src = url;
  });
}

/**
 * Extract text from every page of a PDF locally.
 * onProgress({ phase, current, total, fraction })
 */
export async function extractPdf(file, { onProgress = () => {} } = {}) {
  const pdfjs = await loadPdf();
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const total = pdf.numPages;

  const pages = [];
  let thumb = null;

  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();

    let text = content.items.map((it) => (it.str ?? "") + (it.hasEOL ? " " : "")).join("");
    text = text
      .replace(/[ \t]+/g, " ")
      .replace(/\s*\n\s*/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    text = text.replace(/- (\w)/g, "$1");

    pages.push({ n: i, text });
    onProgress({ phase: "pdf", current: i, total, fraction: i / total });

    if (i === 1) {
      try {
        const canvas = await renderPageToCanvas(page, { maxWidth: 420 });
        thumb = await canvasToDataUrl(canvas);
      } catch {
        thumb = "";
      }
    }

    if (i % 6 === 0) await new Promise((r) => setTimeout(r, 0)); // let the UI breathe
  }

  return { pages, numPages: total, thumb };
}

/**
 * OCR a list of images locally with Tesseract.js. Images are processed
 * sequentially so 30+ photos don't exhaust the browser's memory.
 * onProgress({ phase, current, total, fraction })
 */
export async function ocrImages(files, { onProgress = () => {} } = {}) {
  const { createWorker } = await loadTesseract();
  const total = files.length;

  const worker = await createWorker("eng", 1, {
    logger: (m) => {
      if (m.status === "recognizing text") {
        onProgress({
          phase: "ocr",
          current: Math.min(workIdx + 1, total),
          total,
          fraction: m.progress,
        });
      }
    },
  });

  let workIdx = 0;
  const pages = [];
  const thumbs = [];

  for (let i = 0; i < total; i++) {
    workIdx = i;
    onProgress({ phase: "ocr", current: i + 1, total, fraction: 0, pageStart: true });
    const thumb = await fileToDataUrl(files[i]);
    const { data } = await worker.recognize(files[i]);
    pages.push({ n: i + 1, text: (data.text || "").replace(/\n{3,}/g, "\n\n").trim() });
    thumbs.push(thumb);
    onProgress({ phase: "ocr", current: i + 1, total, fraction: 1, pageDone: true });
  }

  await worker.terminate();
  return { pages, numPages: total, thumb: thumbs[0] || "" };
}

export function extractAll({ pdfFile, imageFiles }, onProgress) {
  if (pdfFile) {
    return extractPdf(pdfFile, { onProgress }).then((r) => ({ ...r, kind: "pdf" }));
  }
  return ocrImages(imageFiles, { onProgress }).then((r) => ({ ...r, kind: "images" }));
}

/** How much of a book actually has readable text (0–1). */
export function textCoverage(pages) {
  if (!Array.isArray(pages) || !pages.length) return 0;
  const withText = pages.filter((p) => String(p.text || "").trim().length > 0).length;
  return withText / pages.length;
}

/**
 * Fallback for scanned/image-only PDFs: rasterizes every page with pdf.js and
 * runs Tesseract OCR on the rendered images — still 100% local.
 * onProgress({ phase: "ocr", current, total, fraction })
 */
export async function ocrPdf(file, { onProgress = () => {} } = {}) {
  const pdfjs = await loadPdf();
  const { createWorker } = await loadTesseract();

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
  const total = pdf.numPages;

  const worker = await createWorker("eng", 1, {
    logger: (m) => {
      if (m.status === "recognizing text") {
        onProgress({
          phase: "ocr",
          current: Math.min(ocrIdx + 1, total),
          total,
          fraction: m.progress,
        });
      }
    },
  });

  let ocrIdx = 0;
  const pages = [];
  let thumb = null;

  for (let i = 1; i <= total; i++) {
    ocrIdx = i - 1;
    onProgress({ phase: "ocr", current: i, total, fraction: 0, pageStart: true });
    const page = await pdf.getPage(i);
    // ~2x resolution reads far better for OCR than screen-size renders
    const canvas = await renderPageToCanvas(page, { scale: 2 });
    if (i === 1) thumb = await canvasToDataUrl(canvas);
    const { data } = await worker.recognize(canvas);
    pages.push({ n: i, text: (data.text || "").replace(/\n{3,}/g, "\n\n").trim() });
    onProgress({ phase: "ocr", current: i, total, fraction: 1, pageDone: true });
    if (i % 6 === 0) await new Promise((r) => setTimeout(r, 0));
  }

  await worker.terminate();
  return { pages, numPages: total, thumb, kind: "pdf-ocr" };
}
