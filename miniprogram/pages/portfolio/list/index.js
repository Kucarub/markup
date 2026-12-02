const request = require('../../../utils/request')
const { getToken } = require('../../../utils/auth')
const { businessGuard, fetchProfile } = require('../../../utils/guard')
const { absoluteUrl } = require('../../../utils/upload')
const { STYLE_OPTIONS, styleLabels } = require('../../../utils/dict')

const PAGE_SIZE = 100
const STYLE_FILTERS = [{ code: '', label: '全部' }].concat(STYLE_OPTIONS)

/** 从大模型返回中稳健提取宣传册文案（兼容 JSON 前后带说明文字 / 代码块） */
function extractBrochure(content) {
  const text = String(content || '').trim()
  if (!text) return { title: '', intro: '', tags: [] }

  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start > -1 && end > start) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1))
      const tags = Array.isArray(parsed.tags || parsed.styles)
        ? (parsed.tags || parsed.styles)
            .filter((item) => typeof item === 'string' && item.trim())
            .map((item) => item.trim())
            .slice(0, 4)
        : []
      const result = {
        title: String(parsed.title || '').trim(),
        intro: String(parsed.intro || parsed.summary || parsed.description || '').trim(),
        tags,
      }
      if (result.title || result.intro || result.tags.length) return result
    } catch (error) {
      // 模型偶尔会输出非严格 JSON，降级为纯文本简介
    }
  }
  return { title: '', intro: text, tags: [] }
}

function buildBrochurePrompt(profile, works) {
  const name = profile.nickname || profile.name || '化妆师'
  const city = [profile.city, profile.district].filter(Boolean).join('')
  const years = profile.years ? `${profile.years} 年从业经验` : '从业年限未提供'
  const styles = styleLabels(profile.styles || []).join('、') || '未提供'
  const intro = profile.intro ? `个人简介：${String(profile.intro).slice(0, 300)}` : ''
  const workLines = (works || [])
    .slice(0, 9)
    .map((item, index) => {
      const style = (item.labels || []).join('、') || '未标注风格'
      return `${index + 1}. ${item.title || '未命名作品'}（${style}）`
    })
    .join('\n')

  return [
    '请基于以下真实资料，为这位化妆师生成一份宣传册文案。',
    '不要编造未提供的信息，不要使用“顶级 / 第一 / 最专业”等夸张表述，语气专业克制。',
    '只输出 JSON，格式：{"title":"宣传标题","intro":"80 字以内简介","tags":["风格1","风格2","风格3"]}',
    `姓名：${name}`,
    city ? `城市：${city}` : '',
    `资历：${years}`,
    `擅长风格：${styles}`,
    intro,
    `作品（共 ${(works || []).length} 个）：`,
    workLines || '暂无作品',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * 作品管理列表（E5-02 / E5-03 / E5-07）。
 * - 分页拉取，顺序与首页瀑布流一致（sort 升序）；
 * - 长按作品可编辑 / 上移 / 下移 / 删除；
 * - 首屏骨架屏 + 图片懒加载。
 */
Page({
  data: {
    loading: true,
    artistId: null,
    list: [],
    listColumns: [[], []],
    styleFilters: STYLE_FILTERS,
    activeStyle: '',
    page: 1,
    total: 0,
    hasMore: false,
    loadingMore: false,
    counts: { image: 0, video: 0, minImages: 6 },
    belowThreshold: false,
    generatingBrochure: false,
    templateModalVisible: false,
    templateOptions: [],
    selectedTemplateId: null,
    remark: '',
    showRemark: false,
    userPoints: 0,
    aiPointCost: 100,
  },

  onShow() {
    // 切换身份后角色可能变化：每次页面显示都让底部导航按最新角色重建
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().refresh()
    }
    this.load()
  },

  onPullDownRefresh() {
    this.load(true).then(() => wx.stopPullDownRefresh())
  },

  onReachBottom() {
    if (!this.data.hasMore || this.data.loadingMore || this.data.loading) return
    this.fetchPage(this.data.page + 1, true)
  },

  /** 守卫 + 当前 artistId + 首屏数据 */
  load(fromPullDown) {
    return businessGuard()
      .then((ok) => {
        if (!ok) {
          this.setData({ loading: false })
          return null
        }
        return fetchProfile()
      })
      .then((profile) => {
        if (!profile) return null
        // 作品集为化妆师专属：客户越权进入时退回「我的」
        if (profile.role !== 'artist') {
          this.setData({ loading: false, list: [], total: 0, hasMore: false })
          wx.switchTab({
            url: '/pages/mine/index',
            success: () => wx.showToast({ title: '作品集仅对化妆师开放', icon: 'none' }),
          })
          return null
        }
        const artistId = profile.profileId || null
        this.setData({ artistId })
        if (!artistId) {
          this.setData({ loading: false, list: [], total: 0, hasMore: false })
          return null
        }
        return this.fetchPage(1, false, !fromPullDown)
      })
      .catch(() => this.setData({ loading: false, loadingMore: false }))
  },

  fetchPage(page, append, showSkeleton) {
    if (showSkeleton) this.setData({ loading: true })

    return request
      .get(
        `/api/artist/${this.data.artistId}/portfolios`,
        { page, size: PAGE_SIZE },
        { showError: false },
      )
      .then((data) => {
        const counts = data.counts || { image: 0, video: 0, minImages: 6 }
        const mapped = (data.list || []).map((item) => ({
          id: item.id,
          title: item.title,
          type: item.type,
          isVideo: item.type === 'video',
          cover: absoluteUrl(item.path),
          styles: item.styles || [],
          labels: styleLabels(item.styles),
          index: item.sort + 1,
          featured: Boolean(item.featured),
        }))
        this._allList = append ? (this._allList || []).concat(mapped) : mapped
        this.setData({
          page,
          hasMore: false,
          counts,
          belowThreshold: counts.image < counts.minImages && counts.video < 1,
          loading: false,
          loadingMore: false,
        }, () => this.applyStyleFilter())
      })
      .catch(() => {
        this.setData({ loading: false, loadingMore: false })
      })
  },

  /** 按风格筛选并重建两列瀑布流 */
  applyStyleFilter(activeStyle) {
    const code = activeStyle === undefined ? this.data.activeStyle : activeStyle
    const all = this._allList || []
    const list = code ? all.filter((item) => (item.styles || []).indexOf(code) > -1) : all.slice()
    const listColumns = [[], []]
    list.forEach((item, index) => listColumns[index % 2].push(item))
    this.setData({ activeStyle: code, list, listColumns, total: list.length })
  },

  onStyleFilter(event) {
    this.applyStyleFilter(event.currentTarget.dataset.code || '')
  },

  onCreate() {
    if (!this.data.artistId) {
      wx.showToast({ title: '请先登录并完善个人信息', icon: 'none' })
      return
    }
    wx.navigateTo({ url: '/pages/artist/portfolio/edit/index' })
  },

  /** AI 生成 A4 宣传册：先选风格模板，可填写低优先级备注 */
  async onGenerateBrochure() {
    if (this.data.generatingBrochure) return
    if (!this.data.artistId) {
      wx.showToast({ title: '请先登录并完善个人信息', icon: 'none' })
      return
    }

    wx.showLoading({ title: '加载模板中', mask: true })
    try {
      const [templates, points] = await Promise.all([
        request.get('/api/ai/templates', null, { showError: false }),
        request.get('/api/points/me', null, { showError: false }).catch(() => null),
      ])
      if (!Array.isArray(templates) || templates.length === 0) {
        wx.showToast({ title: '暂无可用的宣传册模板', icon: 'none' })
        return
      }
      this.setData({
        templateOptions: templates,
        selectedTemplateId: templates[0].id,
        remark: '',
        showRemark: false,
        userPoints: points && typeof points.points === 'number' ? points.points : 0,
        templateModalVisible: true,
      })
    } catch (error) {
      wx.showToast({ title: (error && error.message) || '加载模板失败', icon: 'none' })
    } finally {
      wx.hideLoading()
    }
  },

  onTemplateSelect(event) {
    this.setData({ selectedTemplateId: Number(event.currentTarget.dataset.id) })
  },

  onToggleRemark() {
    this.setData({ showRemark: !this.data.showRemark })
  },

  onRemarkInput(event) {
    this.setData({ remark: event.detail.value || '' })
  },

  onCloseTemplateModal() {
    if (this.data.generatingBrochure) return
    this.setData({ templateModalVisible: false })
  },

  async onConfirmGenerate() {
    if (this.data.generatingBrochure) return
    const templateId = this.data.selectedTemplateId
    if (!templateId) return
    if (this.data.userPoints < this.data.aiPointCost) {
      wx.showToast({ title: `积分不足，生成需要 ${this.data.aiPointCost} 积分`, icon: 'none' })
      return
    }

    this.setData({ generatingBrochure: true, templateModalVisible: false })
    wx.showLoading({ title: '正在生成 PDF', mask: true })
    try {
      const idempotencyKey = `a4-${Date.now()}-${Math.floor(Math.random() * 1000000)}`
      const task = await request.post(
        '/api/ai/generate',
        {
          scene: 'brochure_a4',
          input: {
            artistId: this.data.artistId,
            templateId,
            remark: this.data.remark.trim(),
          },
          idempotencyKey,
        },
        { showError: false, timeout: 60000 },
      )
      this.setData({ userPoints: this.data.userPoints - this.data.aiPointCost })
      const result = await this.pollA4Task(task.id)
      wx.hideLoading()

      const pdf = (result.resultUrls || []).find((item) => item.mimeType === 'application/pdf')
      if (!pdf) {
        wx.showToast({ title: '生成完成但未找到 PDF', icon: 'none' })
        return
      }
      const filePath = await this.downloadA4Pdf(pdf.url)
      wx.openDocument({ filePath, fileType: 'pdf', showMenu: true })
    } catch (error) {
      wx.hideLoading()
      wx.showToast({ title: (error && error.message) || '生成失败，请稍后重试', icon: 'none' })
    } finally {
      this.setData({ generatingBrochure: false })
    }
  },

  async pollA4Task(taskId) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const task = await request.get(`/api/ai/tasks/${taskId}`, null, { showError: false })
      if (task.status === 'succeeded') return task
      if (task.status === 'failed') throw new Error(task.error || '生成失败')
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
    throw new Error('生成超时，请稍后在后台任务中查看')
  },

  downloadA4Pdf(url) {
    return new Promise((resolve, reject) => {
      wx.downloadFile({
        url: absoluteUrl(url),
        success: (res) =>
          res.statusCode === 200
            ? resolve(res.tempFilePath)
            : reject(new Error('PDF 下载失败')),
        fail: () => reject(new Error('PDF 下载失败')),
      })
    })
  },

  copyBrochure() {
    const brochure = this._brochure
    if (!brochure) return
    const tags = brochure.tags.length ? `风格：${brochure.tags.join(' / ')}` : ''
    const text = [brochure.title, brochure.intro, tags].filter(Boolean).join('\n')
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '文案已复制' }),
    })
  },

  onPreview() {
    if (!this.data.artistId) {
      wx.showToast({ title: '请先登录并完善个人信息', icon: 'none' })
      return
    }
    wx.navigateTo({ url: `/pages/artist/detail/index?id=${this.data.artistId}` })
  },

  /** 游客 / 未建档：先登录选角色，再引导完善个人信息 */
  onGoApply() {
    if (!getToken()) {
      wx.switchTab({ url: '/pages/mine/index' })
      return
    }
    wx.navigateTo({ url: '/pkg-artist/pages/artist/apply/index' })
  },

  onOpen(event) {
    const item = this.data.list.filter((work) => work.id === event.currentTarget.dataset.id)[0]
    if (!item) return
    wx.navigateTo({
      url:
        `/pages/artist/portfolio/edit/index?id=${item.id}` +
        `&title=${encodeURIComponent(item.title)}` +
        `&styles=${encodeURIComponent(item.styles.join(','))}`,
    })
  },

  onLongPress(event) {
    const id = event.currentTarget.dataset.id
    const item = this.data.list.filter((work) => work.id === id)[0]
    if (!item) return

    // 代表作只能有一个：菜单文案随当前状态切换
    const featuredLabel = item.featured ? '取消代表作' : '设为代表作'
    wx.showActionSheet({
      itemList: ['编辑标题与风格', featuredLabel, '上移', '下移', '删除作品'],
      success: (res) => {
        if (res.tapIndex === 0) {
          this.onOpen(event)
          return
        }
        if (res.tapIndex === 1) {
          this.setFeatured(item, !item.featured)
          return
        }
        if (res.tapIndex === 4) {
          this.confirmDelete(item)
          return
        }
        this.move(id, res.tapIndex === 2 ? 'up' : 'down')
      },
    })
  },

  /** 设置 / 取消代表作：本地同步把其它作品的标记清掉，保证只有一个 */
  setFeatured(item, featured) {
    request
      .put(`/api/portfolio/${item.id}/featured`, { featured }, { showError: false })
      .then(() => {
        this._allList = (this._allList || []).map((work) => ({
          ...work,
          featured: featured ? work.id === item.id : false,
        }))
        this.applyStyleFilter()
        wx.showToast({ title: featured ? '已设为代表作' : '已取消代表作' })
      })
      .catch((error) =>
        wx.showToast({ title: (error && error.message) || '设置失败', icon: 'none' }),
      )
  },

  move(id, direction) {
    request
      .put(`/api/portfolio/${id}`, { move: direction }, { showError: false })
      .then((result) => {
        if (!result.moved) {
          wx.showToast({ title: direction === 'up' ? '已经是第一个' : '已经是最后一个', icon: 'none' })
          return
        }
        return this.fetchPage(1)
      })
      .catch(() => {})
  },

  confirmDelete(item) {
    wx.showModal({
      title: '删除作品',
      content: `确定删除「${item.title}」吗？删除后不可恢复。`,
      confirmText: '删除',
      confirmColor: '#D9534F',
      success: (res) => {
        if (!res.confirm) return
        request
          .del(`/api/portfolio/${item.id}`, null, { showError: false })
          .then(() => {
            wx.showToast({ title: '已删除' })
            return this.fetchPage(1)
          })
          .catch(() => {})
      },
    })
  },
})
