const request = require('../../utils/request')
const { getToken } = require('../../utils/auth')
const { chooseMedia, compressImageToLimit } = require('../../utils/media')
const { uploadFeedbackFile } = require('../../utils/upload')

const TYPES = [
  { code: 'bug', label: '功能异常' },
  { code: 'account', label: '账号问题' },
  { code: 'order', label: '订单/预约' },
  { code: 'content', label: '化妆师/作品' },
  { code: 'other', label: '其他建议' },
]

const MAX_CONTENT = 500
const MAX_IMAGES = 5
const SUPPORT_EMAIL = 'kucarub@gmail.com'

function toast(title) {
  wx.showToast({ title, icon: 'none' })
}

Page({
  data: {
    types: TYPES,
    type: 'bug',
    content: '',
    images: [],
    maxContent: MAX_CONTENT,
    maxImages: MAX_IMAGES,
    supportEmail: SUPPORT_EMAIL,
    submitting: false,
  },

  onLoad() {
    if (!getToken()) toast('请先登录后再提交反馈')
  },

  copyEmail() {
    wx.setClipboardData({
      data: SUPPORT_EMAIL,
      success() {
        wx.showToast({ title: '邮箱已复制', icon: 'success' })
      },
      fail() {
        toast('复制失败，请手动复制邮箱')
      },
    })
  },

  onPickType(event) {
    const code = event.currentTarget.dataset.code
    if (!code) return
    this.setData({ type: code })
  },

  onContentInput(event) {
    this.setData({ content: event.detail.value || '' })
  },

  patchImage(key, patch) {
    const images = this.data.images.map((item) =>
      item.key === key ? Object.assign({}, item, patch) : item,
    )
    this.setData({ images })
  },

  findImage(key) {
    return this.data.images.filter((item) => item.key === key)[0] || null
  },

  chooseImages() {
    if (this.data.submitting) return
    const remain = MAX_IMAGES - this.data.images.length
    if (remain <= 0) {
      toast(`最多上传 ${MAX_IMAGES} 张图片`)
      return
    }

    chooseMedia({ count: remain, mediaType: ['image'] })
      .then((files) => {
        if (!files.length) return null
        const base = Date.now()
        const additions = files.map((file, index) => ({
          key: `feedback-${base}-${index}`,
          localPath: file.path,
          path: file.path,
          size: file.size || 0,
          status: 'uploading',
          message: '',
          fileId: null,
        }))
        this.setData({ images: this.data.images.concat(additions) })
        return Promise.all(additions.map((item) => this.uploadOne(item.key)))
      })
      .catch((error) => toast((error && error.message) || '选择图片失败'))
  },

  async uploadOne(key) {
    const target = this.findImage(key)
    if (!target || target.fileId) return
    try {
      if (target.status !== 'uploading') {
        this.patchImage(key, { status: 'uploading', message: '' })
      }
      const current = this.findImage(key)
      const compressed = await compressImageToLimit(current.localPath)
      const size = compressed.size || current.size || 0
      if (!size) throw new Error('无法读取图片大小，请重试')
      this.patchImage(key, {
        localPath: compressed.path,
        path: compressed.path,
        size,
        status: 'uploading',
      })
      const uploaded = await uploadFeedbackFile(compressed.path, size)
      this.patchImage(key, { fileId: uploaded.fileId, status: 'done' })
    } catch (error) {
      this.patchImage(key, {
        status: 'error',
        message: (error && error.message) || '上传失败',
      })
    }
  },

  retryImage(event) {
    const key = event.currentTarget.dataset.key
    const item = this.findImage(key)
    if (!item || item.status !== 'error') return
    this.uploadOne(key)
  },

  removeImage(event) {
    if (this.data.submitting) return
    const key = event.currentTarget.dataset.key
    this.setData({ images: this.data.images.filter((item) => item.key !== key) })
  },

  submit() {
    if (this.data.submitting) return
    if (!getToken()) {
      toast('请先登录后再提交反馈')
      return
    }
    const content = this.data.content.trim()
    if (!this.data.type) {
      toast('请选择问题类型')
      return
    }
    if (!content) {
      toast('请填写建议内容')
      return
    }
    if (content.length > MAX_CONTENT) {
      toast(`建议内容最多 ${MAX_CONTENT} 字`)
      return
    }
    const pending = this.data.images.filter(
      (item) => item.status !== 'done' || !item.fileId,
    )
    if (pending.length) {
      toast('图片还在上传，请稍后再试')
      return
    }

    this.setData({ submitting: true })
    request
      .post(
        '/api/feedbacks',
        {
          type: this.data.type,
          content,
          imageFileIds: this.data.images.map((item) => item.fileId),
        },
        { showError: false },
      )
      .then(() => {
        wx.showToast({ title: '反馈已提交', icon: 'success' })
        this.setData({ type: 'bug', content: '', images: [] })
        setTimeout(() => wx.navigateBack(), 800)
      })
      .catch((error) => toast((error && error.message) || '反馈提交失败'))
      .then(() => this.setData({ submitting: false }))
  },
})
