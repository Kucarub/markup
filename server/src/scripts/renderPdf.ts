import puppeteer from 'puppeteer-core'
import { env } from '../config/env'

export interface BrochurePdfInput {
  title: string
  subtitle?: string
  sections: Array<{ heading: string; body: string }>
  imageUrls: string[]
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function buildHtml(input: BrochurePdfInput): string {
  const sections = input.sections
    .map(
      (section) => `
        <section>
          <h2>${escapeHtml(section.heading)}</h2>
          <p>${escapeHtml(section.body).replace(/\n/g, '<br/>')}</p>
        </section>`,
    )
    .join('')
  const images = input.imageUrls
    .map((url) => `<img src="${escapeHtml(url)}" alt="AI 生成图片" />`)
    .join('')

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <style>
    @page { size: A4; margin: 18mm; }
    body {
      font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif;
      color: #222;
      line-height: 1.7;
    }
    h1 { font-size: 28px; margin: 0 0 8px; }
    .subtitle { color: #666; margin-bottom: 24px; }
    section { margin-bottom: 20px; page-break-inside: avoid; }
    h2 { font-size: 18px; border-left: 4px solid #9b6dff; padding-left: 10px; }
    p { white-space: normal; }
    img { max-width: 100%; max-height: 90mm; object-fit: contain; margin: 8px 0; }
    .ai-label {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid #ddd;
      color: #666;
      font-size: 11px;
      text-align: right;
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(input.title)}</h1>
  ${input.subtitle ? `<div class="subtitle">${escapeHtml(input.subtitle)}</div>` : ''}
  ${sections}
  ${images}
  <div class="ai-label">AI 生成内容${input.subtitle ? ` · ${escapeHtml(input.subtitle)}` : ''}</div>
</body>
</html>`
}

/** 用 Chrome/Edge 无头模式把 HTML 渲染为 A4 PDF，返回 PDF 字节。 */
export async function renderBrochurePdf(input: BrochurePdfInput): Promise<Buffer> {
  const executablePath = env.PUPPETEER_EXECUTABLE_PATH
  if (!executablePath) {
    throw new Error('PUPPETEER_EXECUTABLE_PATH 未配置，无法生成 PDF')
  }

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  })
  try {
    const page = await browser.newPage()
    await page.setContent(buildHtml(input), {
      waitUntil: 'load',
      timeout: 60000,
    })
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
    })
    return Buffer.from(pdf)
  } finally {
    await browser.close()
  }
}
