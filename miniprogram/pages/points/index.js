const request = require('../../utils/request')

function pad(value) {
  return String(value).padStart(2, '0')
}

function timeText(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value || '')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 积分流水 DTO → 展示模型：正数显示 +，负数保留 -，按时间倒序 */
function toRow(log) {
  const plus = log.delta > 0
  return {
    ...log,
    tone: plus ? 'plus' : 'minus',
    signText: plus ? '+' : '−',
    amountText: plus ? `+${log.delta}` : String(log.delta),
    timeText: timeText(log.createdAt),
  }
}

Page({
  data: {
    points: 0,
    limit: 50,
    list: [],
    loading: true,
    error: '',
  },

  onLoad() {
    this.load()
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh())
  },

  load() {
    this.setData({ loading: true, error: '' })
    return request
      .get('/api/points/me', null, { showError: false })
      .then((data) => {
        this.setData({
          points: data.points,
          limit: data.limit || 50,
          list: (data.logs || []).map(toRow),
          loading: false,
        })
        return data
      })
      .catch((error) => {
        this.setData({
          loading: false,
          error: (error && error.message) || '加载失败，请下拉重试',
        })
      })
  },

  onRetry() {
    this.load()
  },
})
