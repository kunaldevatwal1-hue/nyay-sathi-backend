import puppeteer from 'puppeteer';
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, Header, Footer, AlignmentType, PageBreak } from 'docx';
import { ensureDirectory } from './files.js';
import path from 'node:path';

function mm(value) {
  return `${Number(value)}mm`;
}

export function buildHtml(content, layout = {}) {
  const margins = layout.margins ?? {top:20,right:20,bottom:20,left:20};
  const first = layout.first_page_layout?.mode === 'right-half';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${layout.page_size === 'LEGAL' ? 'legal' : 'A4'} ${layout.orientation === 'landscape' ? 'landscape' : 'portrait'}; margin: ${mm(margins.top)} ${mm(margins.right)} ${mm(margins.bottom)} ${mm(margins.left)}; }
    body { color:#111; background:#fff; font-family:"Noto Sans Devanagari","Noto Serif Devanagari","DejaVu Sans",sans-serif; font-size:${layout.font_size ?? 12}pt; line-height:${layout.line_spacing ?? 1.5}; }
    h1,h2,h3 { page-break-after:avoid; } table { width:100%; border-collapse:collapse; page-break-inside:avoid; } td,th { border:1px solid #333; padding:4pt; }
    ${first ? '@page:first { margin-right: 55%; }' : ''}
  </style></head><body>${content}</body></html>`;
}

export async function renderPdf(html, outputPath) {
  await ensureDirectory(path.dirname(outputPath));
  const browser = await puppeteer.launch({ headless:true, args:['--no-sandbox','--disable-setuid-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setContent(html, {waitUntil:'networkidle0'});
    await page.pdf({
      path:outputPath,
      printBackground:true,
      preferCSSPageSize:true,
    });
  } finally {
    await browser.close();
  }
}

export async function renderDocx(html, outputPath, layout = {}) {
  await ensureDirectory(path.dirname(outputPath));
  const plain = html
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<\/(p|h[1-6]|div)>/gi,'\n')
    .replace(/<[^>]+>/g,'')
    .replace(/&nbsp;/g,' ')
    .replace(/&amp;/g,'&')
    .replace(/&lt;/g,'<')
    .replace(/&gt;/g,'>');
  const paragraphs = plain.split(/\n{2,}|\n/).filter(Boolean).map(text =>
    new Paragraph({ children:[new TextRun({text, font:layout.font_family ?? 'Noto Sans Devanagari', size:(layout.font_size ?? 12)*2})] })
  );
  const margins = layout.margins ?? {top:20,right:20,bottom:20,left:20};
  const doc = new Document({
    sections:[{
      properties:{ page:{margin:{top:margins.top*56.7,right:margins.right*56.7,bottom:margins.bottom*56.7,left:margins.left*56.7}} },
      headers:{ default:new Header({children:[new Paragraph('')]}) },
      footers:{ default:new Footer({children:[new Paragraph('')]}) },
      children:paragraphs,
    }],
  });
  await Packer.toBuffer(doc).then(async buffer => {
    await (await import('node:fs/promises')).writeFile(outputPath, buffer);
  });
}
