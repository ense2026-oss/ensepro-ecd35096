/* ───────────── Thai Font Loader for jsPDF ───────────── */
import jsPDF from "jspdf";

import THSarabunNewUrl from "@/assets/fonts/THSarabunNew.ttf";
import THSarabunNewBoldUrl from "@/assets/fonts/THSarabunNew-Bold.ttf";

let cached: Promise<[string, string]> | null = null;

function loadFontAsBase64(url: string): Promise<string> {
  return fetch(url)
    .then((r) => r.arrayBuffer())
    .then((buf) => {
      const bytes = new Uint8Array(buf);
      const chunks: string[] = [];
      for (let i = 0; i < bytes.length; i += 8192) {
        chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
      }
      return btoa(chunks.join(""));
    });
}

function loadBoth(): Promise<[string, string]> {
  if (!cached) {
    cached = Promise.all([
      loadFontAsBase64(THSarabunNewUrl),
      loadFontAsBase64(THSarabunNewBoldUrl),
    ]).catch((err) => { cached = null; throw err; });
  }
  return cached;
}

export function preloadFonts(): void { loadBoth(); }

export async function registerThaiFont(doc: jsPDF): Promise<void> {
  const [normalBase64, boldBase64] = await loadBoth();
  doc.addFileToVFS("THSarabunNew.ttf", normalBase64);
  doc.addFont("THSarabunNew.ttf", "THSarabunNew", "normal");
  doc.addFileToVFS("THSarabunNew-Bold.ttf", boldBase64);
  doc.addFont("THSarabunNew-Bold.ttf", "THSarabunNew", "bold");
  doc.setFont("THSarabunNew", "normal");
}
