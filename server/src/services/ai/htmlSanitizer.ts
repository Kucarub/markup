import { AppError } from '../../utils/errors'
import type { BrochureCrop } from './brochureOutput'
import type { ImageManifestItem } from './imageManifest'

const ALLOWED_TAGS = new Set([
  'section', 'header', 'footer', 'main', 'article', 'aside', 'nav',
  'figure', 'figcaption', 'blockquote', 'small',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'div',
  'ul', 'ol', 'li', 'strong', 'em', 'br', 'img',
])
const VOID_TAGS = new Set(['br', 'img'])

/** 模型可写的版式属性；图片裁切样式由服务端根据 crops 重新生成。 */
const ALLOWED_STYLE_PROPERTIES = new Set([
  'display', 'flex', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-content',
  'gap', 'row-gap', 'column-gap',
  'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant',
  'line-height', 'letter-spacing', 'color', 'text-align', 'text-decoration',
  'text-transform', 'text-indent', 'white-space', 'word-break', 'overflow-wrap',
  'background', 'background-color', 'background-image', 'opacity',
  'border', 'border-top', 'border-right', 'border-bottom', 'border-left',
  'border-color', 'border-style', 'border-width', 'border-radius', 'box-shadow',
  'box-sizing', 'overflow', 'list-style-type', 'aspect-ratio', 'z-index',
  'object-fit', 'object-position',
  'align-self', 'justify-self', 'place-items', 'place-content', 'place-self',
  'grid-template-columns', 'grid-template-rows', 'grid-template-areas',
  'grid-auto-flow', 'grid-auto-columns', 'grid-auto-rows',
  'grid-column', 'grid-row', 'grid-column-start', 'grid-column-end',
  'grid-row-start', 'grid-row-end', 'grid-area',
])
const FORBIDDEN_STYLE_VALUE = /(url\s*\(|expression\s*\(|javascript\s*:|@import|behavior\s*:|-moz-binding|[<>{}])/i

const FORBIDDEN_PATTERNS: Array<[RegExp, string]> = [
  [/<!--/i, 'HTML 注释'],
  [/<\s*\/?\s*(script|iframe|form|svg|object|style|link|meta|base)\b/i, '危险标签'],
  [/javascript\s*:/i, 'javascript: 协议'],
  [/expression\s*\(/i, 'expression()'],
  [/url\s*\(/i, 'url(...)'],
  [/\son[a-z]+\s*=/i, '事件属性'],
]

function escapeText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeAttr(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function parseAttributes(raw: string): Map<string, string> {
  const attrs = new Map<string, string>()
  const attrRegex = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g
  let match: RegExpExecArray | null
  let consumed = ''
  while ((match = attrRegex.exec(raw)) !== null) {
    consumed += match[0]
    const key = match[1] ?? ''
    if (!key) continue
    attrs.set(key.toLowerCase(), match[2] ?? match[3] ?? match[4] ?? '')
  }
  const leftover = raw.replace(attrRegex, '').trim()
  if (leftover) throw AppError.badRequest('HTML 标签含不合法属性')
  void consumed
  return attrs
}

/** 模型可能回传绝对地址或把 & 转义成 &amp;；统一归一化后再匹配真实清单。 */
function normalizeImageSrc(value: string): string {
  const decoded = value.replace(/&amp;/g, '&')
  try {
    const url = new URL(decoded, 'http://local')
    return `${url.pathname}${url.search}`
  } catch {
    return decoded
  }
}

function sanitizeInlineStyle(raw: string | undefined): string {
  if (!raw?.trim()) return ''
  const declarations: string[] = []
  for (const part of raw.split(';')) {
    const declaration = part.trim()
    if (!declaration) continue
    const separator = declaration.indexOf(':')
    if (separator <= 0) throw AppError.badRequest('内联 style 格式不合法')
    const property = declaration.slice(0, separator).trim().toLowerCase()
    const value = declaration.slice(separator + 1).trim()
    if (!ALLOWED_STYLE_PROPERTIES.has(property)) {
      throw AppError.badRequest(`内联 style 属性 ${property} 不在白名单`)
    }
    if (!value || value.length > 120 || FORBIDDEN_STYLE_VALUE.test(value)) {
      throw AppError.badRequest(`内联 style 属性 ${property} 的值不合法`)
    }
    declarations.push(`${property}:${value}`)
  }
  return declarations.join(';')
}

function validateCrop(crop: BrochureCrop | undefined, fileId: string): BrochureCrop {
  if (!crop) throw AppError.badRequest(`图片 ${fileId} 缺少裁切参数`)
  if (crop.objectFit !== 'cover' && crop.objectFit !== 'contain') {
    throw AppError.badRequest(`图片 ${fileId} 的 objectFit 不合法`)
  }
  if (!/^\d+(\.\d+)?%\s+\d+(\.\d+)?%$/.test(crop.objectPosition)) {
    throw AppError.badRequest(`图片 ${fileId} 的 objectPosition 不合法`)
  }
  if (!Number.isFinite(crop.scale) || crop.scale < 1 || crop.scale > 1.3) {
    throw AppError.badRequest(`图片 ${fileId} 的 scale 不合法`)
  }
  return crop
}

/**
 * 严格白名单清洗：只保留安全标签、class 与白名单内联 style。
 * 图片 style 一律丢弃，裁切样式由服务端根据 crops 重新生成。
 */
export function sanitizeBrochureHtml(input: {
  html: string
  imageManifest: ImageManifestItem[]
  crops: Record<string, BrochureCrop>
}): string {
  for (const [pattern, label] of FORBIDDEN_PATTERNS) {
    if (pattern.test(input.html)) {
      throw AppError.badRequest(`模型输出 HTML 含${label}，已拒绝生成`)
    }
  }

  const imageByUrl = new Map(
    input.imageManifest.map((item) => [normalizeImageSrc(item.url), item]),
  )
  const tagRegex = /<\s*(\/?)\s*([a-zA-Z][\w-]*)([^>]*)>/g
  let output = ''
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = tagRegex.exec(input.html)) !== null) {
    const text = input.html.slice(lastIndex, match.index)
    if (/[<>]/.test(text)) throw AppError.badRequest('模型输出 HTML 含未闭合标签')
    output += escapeText(text)
    const closing = match[1] === '/'
    const tag = (match[2] ?? '').toLowerCase()
    const rawAttrs = (match[3] ?? '').replace(/\/\s*$/, '')

    if (!ALLOWED_TAGS.has(tag)) {
      throw AppError.badRequest(`模型输出 HTML 含不允许的标签：${tag}`)
    }
    if (closing) {
      if (VOID_TAGS.has(tag)) throw AppError.badRequest(`标签 ${tag} 不应闭合`)
      output += `</${tag}>`
      lastIndex = tagRegex.lastIndex
      continue
    }

    const attrs = parseAttributes(rawAttrs)

    if (tag === 'img') {
      for (const key of attrs.keys()) {
        if (key !== 'src' && key !== 'alt' && key !== 'style') {
          throw AppError.badRequest(`图片标签不允许属性 ${key}`)
        }
      }
      const src = attrs.get('src')
      const image = src ? imageByUrl.get(normalizeImageSrc(src)) : undefined
      if (!image) {
        throw AppError.badRequest('图片地址不在真实作品图清单中')
      }
      const fileId = String(image.fileId)
      const crop = validateCrop(input.crops[fileId], fileId)
      const style = [
        `object-fit:${crop.objectFit}`,
        `object-position:${crop.objectPosition}`,
        `transform:scale(${crop.scale})`,
      ].join(';')
      output += `<img src="${escapeAttr(image.url)}" alt="${escapeAttr(attrs.get('alt') || '')}" data-file-id="${fileId}" style="${style}" />`
    } else {
      const safeStyle = sanitizeInlineStyle(attrs.get('style'))
      for (const key of attrs.keys()) {
        if (key !== 'class' && key !== 'style') {
          throw AppError.badRequest(`标签 ${tag} 不允许属性 ${key}`)
        }
      }
      const className = attrs.get('class')
      if (className && !/^[a-z0-9\- ]{1,80}$/.test(className)) {
        throw AppError.badRequest('class 只能包含小写字母、数字、空格与连字符')
      }
      output += `<${tag}${className ? ` class="${escapeAttr(className)}"` : ''}${safeStyle ? ` style="${escapeAttr(safeStyle)}"` : ''}>`
    }

    lastIndex = tagRegex.lastIndex
  }

  const tail = input.html.slice(lastIndex)
  if (/[<>]/.test(tail)) throw AppError.badRequest('模型输出 HTML 含未闭合标签')
  output += escapeText(tail)
  return output
}
