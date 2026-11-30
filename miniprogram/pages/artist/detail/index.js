const request = require('../../../utils/request')
const {
  getToken,
  getRole,
  redirectToLogin,
  setLoginRedirect,
} = require('../../../utils/auth')
const { fetchProfile } = require('../../../utils/guard')
const { absoluteUrl, signWorkUrl } = require('../../../utils/upload')
const { STYLE_OPTIONS, styleLabels } = require('../../../utils/dict')
const env = require('../../../config/env')

const PAGE_SIZE = 100
const STYLE_FILTERS = [{ code: '', label: '全部' }].concat(STYLE_OPTIONS)
const DEVICE_KEY = 'device_id'
const STATE_LABEL = {
  available: '可约',
  booked: '已排',
  rest: '休息',
  none: '不可接',
}

/** 设备标识：本地持久化，服务端只存 SHA-256 用于 UV 去重 */
function deviceId() {
  let id = wx.getStorageSync(DEVICE_KEY)
  if (!id) {
    id = `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    wx.setStorageSync(DEVICE_KEY, id)
  }
  return id
}

/**
 * 化妆师公开主页（E5-04 / E5-05 / E5-06 / E5-07）。
 * - 首屏展示头像、姓名、城市、年限、风格、档期摘要与首批作品；
 * - 作品分页加载，图片懒加载；
 * - 支持转发卡片与小程序码；进入即上报一次 UV（同设备同日自动去重）。
 */
Page({
  data: {
    loading: true,
    error: '',
    artistId: null,
    profile: null,
    labels: [],
    scheduleDays: [],
    works: [],
    workColumns: [[], []],
    styleFilters: STYLE_FILTERS,
    activeStyle: '',
    worksPage: 1,
    hasMore: false,
    loadingMore: false,
    isOwner: false,
    reviewCards: [],
    qrcodeUrl: '',
    qrcodeError: false,
    showQrcode: false,
  },

  onLoad(query) {
    const artistId = query && query.id ? Number(query.id) : 0
    if (!artistId) {
      this.setData({ loading: false, error: '缺少化妆师 ID' })
      return
    }
    this.setData({ artistId })
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    if (!this.data.hasMore || this.data.loadingMore || this.data.loading) return
    this.setData({ loadingMore: true })
    this.fetchWorks(this.data.worksPage + 1)
  },

  load() {
    this.setData({ loading: true, error: '' })
    return request
      .get(`/api/artist/${this.data.artistId}`, null, { showError: false })
      .then((profile) => {
        // 头像可能存相对路径（/api/avatars/<fileId>），统一拼域名后再展示与分享
        if (profile.avatarUrl) profile.avatarUrl = absoluteUrl(profile.avatarUrl)
        const days = (profile.schedule && profile.schedule.days) || []
        const latest = (profile.reviews && profile.reviews.latest) || []
        this.setData({
          profile,
          labels: styleLabels(profile.styles),
          reviewCards: latest.map((item) => ({
            ...item,
            stars: '★★★★★'.slice(0, item.rating),
            dateText: String(item.createdAt || '').slice(0, 10),
          })),
          scheduleDays: days.map((day) => ({
            date: day.date,
            month: day.date.slice(5, 7),
            day: day.date.slice(8, 10),
            state: day.state,
            stateLabel: STATE_LABEL[day.state] || '不可接',
          })),
          loading: false,
        })
        this.reportVisit()
        return this.fetchWorks(1)
      })
      .catch(() => this.setData({ loading: false, error: '主页不存在或尚未完善个人信息' }))
  },

  fetchWorks(page) {
    return request
      .get(
        `/api/artist/${this.data.artistId}/portfolios`,
        { page, size: PAGE_SIZE },
        { showError: false },
      )
      .then((data) => {
        const mapped = (data.list || []).map((item) => ({
          id: item.id,
          fileId: item.fileId,
          type: item.type,
          isVideo: item.type === 'video',
          // 对外展示优先水印版本（E14-02）
          cover: absoluteUrl(item.displayPath || item.path),
          styles: item.styles || [],
          title: item.title,
          featured: Boolean(item.featured),
        }))
        this._allWorks = page === 1 ? mapped : (this._allWorks || []).concat(mapped)
        this.setData({
          worksPage: page,
          hasMore: false,
          loadingMore: false,
        }, () => this.applyStyleFilter())
      })
      .catch(() => this.setData({ loadingMore: false }))
  },

  /** 按风格筛选并重建瀑布流；index 重排以适配放大预览 */
  applyStyleFilter(activeStyle) {
    const code = activeStyle === undefined ? this.data.activeStyle : activeStyle
    const all = this._allWorks || []
    const filtered = code
      ? all.filter((item) => (item.styles || []).indexOf(code) > -1)
      : all.slice()
    // 代表作固定排在最前，其余保持后台排序（不依赖 sort 稳定性）
    const featured = filtered.filter((item) => item.featured)
    const rest = filtered.filter((item) => !item.featured)
    const works = featured.concat(rest).map((item, index) => ({ ...item, index }))
    const workColumns = [[], []]
    works.forEach((item, index) => workColumns[index % 2].push(item))
    this.setData({ activeStyle: code, works, workColumns })
  },

  onStyleFilter(event) {
    this.applyStyleFilter(event.currentTarget.dataset.code || '')
  },

  /** 本人预览不计 UV */
  reportVisit() {
    const artistId = this.data.artistId
    const visit = (isOwner) => {
      if (isOwner) {
        this.setData({ isOwner: true })
        return
      }
      request
        .post(`/api/artist/${artistId}/visit`, { deviceId: deviceId() }, { showError: false })
        .catch(() => {})
    }

    if (!getToken()) {
      visit(false)
      return
    }
    fetchProfile()
      .then((profile) => visit(Boolean(profile) && profile.profileId === artistId))
      .catch(() => visit(false))
  },

  async onPreviewWork(event) {
    const index = Number(event.currentTarget.dataset.index)
    const item = this.data.works[index]
    if (!item) return

    // 私有桶签名 15 分钟过期：点击时重新换取当前作品的访问地址
    const refreshUrl = (work) => {
      const cover = absoluteUrl(work.cover || '')
      if (!work.fileId || !cover) return Promise.resolve(cover)
      return signWorkUrl(work.fileId)
        .then((signed) => absoluteUrl(signed.path))
        .catch(() => cover)
    }

    const currentUrl = await refreshUrl(item)
    if (!currentUrl) {
      wx.showToast({ title: '图片地址已失效，请重新进入主页', icon: 'none' })
      return
    }

    if (item.isVideo) {
      const sources = this.data.works
        .filter((work) => work.isVideo)
        .map((work) => ({
          url: work === item ? currentUrl : absoluteUrl(work.cover || ''),
          type: 'video',
        }))
        .filter((source) => source.url)
      const currentIndex = sources.findIndex((source) => source.url === currentUrl)
      wx.previewMedia({ sources, current: currentIndex >= 0 ? currentIndex : 0 })
      return
    }

    const urls = this.data.works
      .map((work, workIndex) => (workIndex === index ? currentUrl : absoluteUrl(work.cover || '')))
      .filter(Boolean)
    wx.previewImage({ current: currentUrl, urls })
  },

  onContact() {
    if (this.data.isOwner) {
      wx.showToast({ title: '这是你的主页', icon: 'none' })
      return
    }
    if (getRole() === 'artist') {
      wx.showToast({ title: '请切换为客户身份后再预约', icon: 'none' })
      return
    }
    this.goBooking('')
  },

  /** 点选某天档期（E9-01）：仅可接日期可发起预约 */
  onDayTap(event) {
    const { date, state } = event.currentTarget.dataset
    if (state !== 'available') {
      wx.showToast({ title: '该日期不可预约，请选择绿色可约日期', icon: 'none' })
      return
    }
    this.goBooking(date || '')
  },

  /** 进入定向预约页；未登录先登录，登录后回到本页（E9-01 / E9-02） */
  goBooking(date) {
    const artistId = this.data.artistId
    if (!getToken()) {
      setLoginRedirect(`/pages/artist/detail/index?id=${artistId}`)
      redirectToLogin()
      return
    }
    if (getRole() !== 'customer') {
      wx.showToast({ title: '请切换为客户身份后再预约', icon: 'none' })
      return
    }
    const name = (this.data.profile && this.data.profile.name) || ''
    const query = [
      `artistId=${artistId}`,
      `artistName=${encodeURIComponent(name)}`,
      date ? `date=${date}` : '',
    ]
      .filter(Boolean)
      .join('&')
    wx.navigateTo({ url: `/pkg-customer/pages/demand/create/index?${query}` })
  },

  /** 举报入口（E14-03）：携带对象信息进入举报页 */
  onReport() {
    const name = this.data.profile && this.data.profile.name ? this.data.profile.name : '该化妆师'
    wx.navigateTo({
      url: `/pages/report/index?targetType=artist&targetId=${this.data.artistId}&artistId=${this.data.artistId}&targetLabel=${encodeURIComponent(`化妆师「${name}」`)}`,
    })
  },

  onShowQrcode() {
    if (!this.data.qrcodeUrl) {
      this.setData({
        qrcodeUrl: `${env.baseURL}/api/artist/${this.data.artistId}/qrcode`,
        qrcodeError: false,
      })
    }
    this.setData({ showQrcode: true })
  },

  onQrcodeError() {
    this.setData({ qrcodeError: true })
  },

  closeQrcode() {
    this.setData({ showQrcode: false })
  },

  /** 阻止点击弹层内部时冒泡到遮罩 */
  stopProp() {},

  saveQrcode() {
    if (this.data.qrcodeError) {
      wx.showToast({ title: '暂未配置小程序 AppID，无法生成小程序码', icon: 'none' })
      return
    }
    wx.showLoading({ title: '保存中', mask: true })
    wx.downloadFile({
      url: this.data.qrcodeUrl,
      success: (res) => {
        if (res.statusCode !== 200) {
          wx.hideLoading()
          wx.showToast({ title: '小程序码暂不可用', icon: 'none' })
          return
        }
        wx.saveImageToPhotosAlbum({
          filePath: res.tempFilePath,
          success: () => {
            wx.hideLoading()
            wx.showToast({ title: '已保存到相册' })
          },
          fail: () => {
            wx.hideLoading()
            wx.showToast({ title: '保存失败，请检查相册权限', icon: 'none' })
          },
        })
      },
      fail: () => {
        wx.hideLoading()
        wx.showToast({ title: '下载失败，请稍后重试', icon: 'none' })
      },
    })
  },

  onShareAppMessage() {
    const profile = this.data.profile || {}
    const payload = {
      title: `${profile.name || '化妆师'} · ${profile.city ? `${profile.city}专业化妆师` : '作品主页'}`,
      path: `/pages/artist/detail/index?id=${this.data.artistId}`,
    }
    const image = profile.avatarUrl || absoluteUrl(profile.coverPath)
    if (image) payload.imageUrl = image
    return payload
  },

  onShareTimeline() {
    const profile = this.data.profile || {}
    const payload = {
      title: `${profile.name || '化妆师'} · ${profile.city ? `${profile.city}专业化妆师` : '作品主页'}`,
      query: `id=${this.data.artistId}`,
    }
    const image = profile.avatarUrl || absoluteUrl(profile.coverPath)
    if (image) payload.imageUrl = image
    return payload
  },
})
