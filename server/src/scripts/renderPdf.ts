import puppeteer from 'puppeteer-core'
import { env } from '../config/env'
import { AppError } from '../utils/errors'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export interface A4PdfInput {
  /** 已经过 htmlSanitizer 清洗的 HTML 片段。 */
  html: string
  pageTitle?: string
  /** 相对图片地址需要 base URL 才能在无头浏览器中解析。 */
  baseUrl?: string
  label?: string
}

function buildA4Html(input: A4PdfInput): string {
  const base = input.baseUrl ? `<base href="${escapeHtml(input.baseUrl)}" />` : ''
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  ${base}
  <title>${escapeHtml(input.pageTitle || 'A4 宣传册')}</title>
  <style>
    @page { size: A4; margin: 18mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif;
      color: #222;
      line-height: 1.7;
      margin: 0;
    }
    .brochure-page { min-height: 235mm; }
    section { margin-bottom: 20px; page-break-inside: avoid; }
    h1, h2, h3 { line-height: 1.35; }
    p { white-space: normal; }
    img { max-width: 100%; max-height: 95mm; margin: 8px 0; border-radius: 6px; }
    .ai-label {
      margin-top: 16px;
      padding-top: 8px;
      border-top: 1px solid #ddd;
      color: #666;
      font-size: 11px;
      text-align: right;
    }
  </style>
</head>
<body>
  <main class="brochure-page">${input.html}</main>
  <div class="ai-label">${escapeHtml(input.label || 'AI 辅助排版')}</div>
</body>
</html>`
}

function countPdfPages(pdf: Buffer): number {
  const matched = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)
  return matched?.length ?? 0
}

/** 把已清洗的 HTML 打印为单页 A4 PDF；超过一页直接失败，避免静默截断。 */
export async function renderA4Pdf(input: A4PdfInput): Promise<Buffer> {
  const executablePath = env.PUPPETEER_EXECUTABLE_PATH
  if (!executablePath) {
    throw AppError.internalError('PUPPETEER_EXECUTABLE_PATH 未配置，无法生成 PDF')
  }

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  })
  try {
    const page = await browser.newPage()
    await page.emulateMediaType('print')
    await page.setContent(buildA4Html(input), {
      waitUntil: 'load',
      timeout: 60000,
    })
    const bytes = Buffer.from(
      await page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
      }),
    )
    const pages = countPdfPages(bytes)
    if (pages !== 1) {
      throw AppError.badRequest(`宣传册内容必须为一页 A4，实际渲染 ${pages} 页`)
    }
    return bytes
  } finally {
    await browser.close()
  }
}
