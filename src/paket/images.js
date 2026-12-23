// Turns JPEG, PNG and PDF files into plain JPEGs without any metadata.
import { readJpegMetadata, readPngMetadata, dayFromDateText, dayFromXmp } from './metadata.js';
import { sniffType } from './shared/files.js';

export const MAX_EDGE = 1600;

const QUALITIES = [0.86, 0.8, 0.74, 0.67, 0.6, 0.52];
const EDGES = [MAX_EDGE, 1400, 1200, 1000, 800, 600, 400];
const PDFJS = '/365/paket/pdfjs';

let pdfjsPromise = null;

async function openPdf(bytes) {
  pdfjsPromise ??= import('./pdfjs/pdf.min.mjs').then((module) => {
    module.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.mjs`;
    return module;
  });
  const pdfjs = await pdfjsPromise;
  const task = pdfjs.getDocument({
    data: bytes.slice(), // pdf.js takes the data over
    cMapUrl: `${PDFJS}/cmaps/`,
    standardFontDataUrl: `${PDFJS}/standard_fonts/`,
    wasmUrl: `${PDFJS}/wasm/`,
    iccUrl: `${PDFJS}/iccs/`,
  });
  return { document: await task.promise, close: () => task.destroy() };
}

/** Type and day of a file. type 'other' means it cannot be used. */
export async function inspect(bytes) {
  const type = sniffType(bytes);
  if (type === 'jpeg') return { type, day: readJpegMetadata(bytes).day };
  if (type === 'png') return { type, day: (await readPngMetadata(bytes)).day };
  if (type !== 'pdf') return { type: 'other', day: null };
  const pdf = await openPdf(bytes);
  try {
    const { info, metadata } = await pdf.document.getMetadata();
    const xmp = metadata?.getRaw?.() ?? '';
    return { type, day: dayFromDateText(info?.CreationDate) ?? dayFromXmp(xmp) };
  } finally {
    await pdf.close();
  }
}

async function loadImage(parts, type) {
  const url = URL.createObjectURL(new Blob(parts, { type }));
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  return image;
}

function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
}

function releaseCanvas(canvas) {
  canvas.width = 0; // Safari keeps canvas memory for a long time otherwise
  canvas.height = 0;
}

function shrink(source, width, height, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const { canvas, context } = createCanvas(width * scale, height * scale);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Canvas transforms for EXIF orientation 2 to 8, for a picture of w by h.
const TURNS = {
  2: (w) => [-1, 0, 0, 1, w, 0],
  3: (w, h) => [-1, 0, 0, -1, w, h],
  4: (w, h) => [1, 0, 0, -1, 0, h],
  5: () => [0, 1, 1, 0, 0, 0],
  6: (w, h) => [0, 1, -1, 0, h, 0],
  7: (w, h) => [0, -1, -1, 0, h, w],
  8: (w) => [0, -1, 1, 0, 0, w],
};

function turn(source, orientation) {
  const { width: w, height: h } = source;
  const swap = orientation >= 5;
  const { canvas, context } = createCanvas(swap ? h : w, swap ? w : h);
  context.setTransform(...TURNS[orientation](w, h));
  context.drawImage(source, 0, 0);
  return canvas;
}

/** First step for every file: upright, complete, at most maxEdge pixels long. */
async function toCanvas(bytes, maxEdge) {
  const type = sniffType(bytes);
  if (type === 'jpeg') {
    // Browsers apply the EXIF orientation of a JPEG themselves.
    const image = await loadImage([bytes], 'image/jpeg');
    return shrink(image, image.naturalWidth, image.naturalHeight, maxEdge);
  }
  if (type === 'png') {
    const { orientation, pixels } = await readPngMetadata(bytes);
    const image = await loadImage(pixels, 'image/png');
    const canvas = shrink(image, image.naturalWidth, image.naturalHeight, maxEdge);
    if (orientation === 1) return canvas;
    const turned = turn(canvas, orientation);
    releaseCanvas(canvas);
    return turned;
  }
  if (type === 'pdf') return renderPdf(bytes, maxEdge);
  throw new Error('unsupported type');
}

async function renderPdf(bytes, maxEdge) {
  const pdf = await openPdf(bytes);
  try {
    const page = await pdf.document.getPage(1);
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: maxEdge / Math.max(size.width, size.height) });
    const { canvas } = createCanvas(viewport.width, viewport.height);
    // 'print' keeps rendering while the tab is in the background.
    await page.render({ canvas, viewport, intent: 'print', background: '#ffffff' }).promise;
    return canvas;
  } finally {
    await pdf.close();
  }
}

/** Not toBlob: Chrome postpones that until the page is idle, up to a second each. */
function toJpeg(canvas, quality) {
  const url = canvas.toDataURL('image/jpeg', quality);
  if (!url.startsWith('data:image/jpeg')) throw new Error('encoding failed');
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (char) => char.charCodeAt(0));
  return new Blob([bytes], { type: 'image/jpeg' });
}

/** Best quality that fits into maxBytes. Makes the picture smaller if necessary. */
export function encodeCanvas(canvas, maxBytes) {
  let blob = null;
  for (const edge of EDGES) {
    const small = Math.max(canvas.width, canvas.height) > edge ? shrink(canvas, canvas.width, canvas.height, edge) : canvas;
    for (const quality of QUALITIES) {
      blob = toJpeg(small, quality);
      if (blob.size <= maxBytes) break;
    }
    if (small !== canvas) releaseCanvas(small);
    if (blob.size <= maxBytes) return blob;
  }
  return blob;
}

/** Final JPEG for the package. */
export async function convert(bytes, maxBytes) {
  if (sniffType(bytes) === 'jpeg' && bytes.length <= maxBytes && readJpegMetadata(bytes).clean) {
    // Already prepared, for example from an earlier package: keep the quality.
    const image = await loadImage([bytes], 'image/jpeg');
    if (Math.max(image.naturalWidth, image.naturalHeight) <= MAX_EDGE) return new Blob([bytes], { type: 'image/jpeg' });
  }
  const canvas = await toCanvas(bytes, MAX_EDGE);
  try {
    return encodeCanvas(canvas, maxBytes);
  } finally {
    releaseCanvas(canvas);
  }
}

export async function thumbnail(bytes) {
  const canvas = await toCanvas(bytes, 264);
  try {
    return toJpeg(canvas, 0.8);
  } finally {
    releaseCanvas(canvas);
  }
}
