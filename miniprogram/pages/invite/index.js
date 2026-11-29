const { getUserId } = require('../../utils/auth')

Page({
  data: {
    userId: 0,
    inviteCode: '',
  },

  onLoad() {
    const userId = getUserId()
    if (!userId) {
      wx.reLaunch({ url: '/pages/auth/login/index' })
      return
    }
    this.setData({ userId, inviteCode: `INV${userId}` })
  },

  /** 分享给好友：携带邀请人 userId，注册时服务端按此发放奖励 */
  onShareAppMessage() {
    return {
      title: '兰妆有约邀请你，注册各得 100 积分',
      path: `/pages/auth/login/index?inviterId=${this.data.userId}`,
    }
  },

  onShareTimeline() {
    return {
      title: '兰妆有约邀请你，注册各得 100 积分',
      query: `inviterId=${this.data.userId}`,
    }
  },

  copyCode() {
    if (!this.data.inviteCode) return
    wx.setClipboardData({
      data: this.data.inviteCode,
      success() {
        wx.showToast({ title: '邀请码已复制', icon: 'success' })
      },
    })
  },
})
