// Placeholder packages for trying out the app. Only shown with ?test.
import { LEAP_DAY, dayFromDate, fileNameForDay, formatDay } from './shared/calendar.js';
import { serializeTitles } from './shared/titles.js';
import { ZipWriter } from './shared/zip.js';
import { encodeCanvas } from './images.js';

const SHAPES = [[1200, 1600], [1600, 1200], [1400, 1400], [900, 1600], [1600, 760], [700, 1600]];
const TARGET_BYTES = 245_000; // 365 of these are close to the largest real package

function createNoise() {
  const canvas = document.createElement('canvas');
  canvas.width = 1700;
  canvas.height = 1700;
  const context = canvas.getContext('2d');
  const pixels = context.createImageData(canvas.width, canvas.height);
  let seed = 365;
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const value = (seed >> 16) & 0xff;
    pixels.data[i] = value;
    pixels.data[i + 1] = value;
    pixels.data[i + 2] = value;
    pixels.data[i + 3] = 26;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

function drawPlaceholder(day, noise) {
  const [width, height] = SHAPES[day % SHAPES.length];
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const hue = 170 + ((day * 7) % 60);
  context.fillStyle = `hsl(${hue} 14% 66%)`;
  context.fillRect(0, 0, width, height);
  context.fillStyle = `hsl(${hue} 16% 48%)`;
  context.fillRect(0, height * 0.62, width, height * 0.38);
  context.fillStyle = `hsl(${hue + 20} 20% 82%)`;
  context.beginPath();
  context.arc(width * (0.2 + (day % 7) / 10), height * 0.3, Math.min(width, height) * 0.12, 0, Math.PI * 2);
  context.fill();
  context.drawImage(noise, -(day % 100), -(day % 90));
  context.fillStyle = '#22282a';
  context.textAlign = 'center';
  context.font = '500 150px "Hanken Grotesk", sans-serif';
  context.fillText(day === LEAP_DAY ? '29.2.' : String(day), width / 2, height / 2);
  context.font = '400 64px "Hanken Grotesk", sans-serif';
  context.fillText(formatDay(day), width / 2, height / 2 + 110);
  return canvas;
}

export async function createTestPackage(days, onProgress) {
  const noise = createNoise();
  const today = dayFromDate(new Date());
  const zip = new ZipWriter();
  let position = 0;
  for (const day of days) {
    onProgress(++position, days.length);
    const canvas = drawPlaceholder(day, noise);
    const blob = encodeCanvas(canvas, TARGET_BYTES);
    canvas.width = 0;
    zip.add(fileNameForDay(day), new Uint8Array(await blob.arrayBuffer()));
  }
  const titles = serializeTitles({ common: 'Gemeinsamer Testtitel', days: { [today]: 'Eigener Titel für heute' } });
  zip.add('titles.txt', new TextEncoder().encode(titles));
  return zip.finish();
}

export function smallTestDays() {
  const now = new Date();
  const near = [-1, 0, 1, 2].map((shift) => dayFromDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + shift)));
  return [...new Set([1, ...near, 365])].sort((a, b) => a - b);
}

export const allDays = () => Array.from({ length: 365 }, (_, index) => index + 1);
