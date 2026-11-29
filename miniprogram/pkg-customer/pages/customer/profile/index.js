const request = require('../../../../utils/request')
const { getToken } = require('../../../../utils/auth')
const { clearProfileCache } = require('../../../../utils/guard')
const { CITIES } = require('../../../../utils/dict')

Page({
  data: {
    cities: CITIES,
    cityIndex: 0,
    nickname: '',
    city: '',
    district: '',
    loading: true,
    saving: false,
  },

  onShow() {
    if (!getToken()) {
      wx.showToast({ title: '请先登录', icon: 'none' })
      this.setData({ loading: false })
      return
    }
    this.load()
  },

  load() {
    return request
      .get('/api/customer/me', null, { showError: false })
      .then((profile) => {
        const cities = CITIES.slice()
        if (profile.city && cities.indexOf(profile.city) === -1) {
          cities.unshift(profile.city)
        }
        const cityIndex = profile.city ? Math.max(0, cities.indexOf(profile.city)) : 0
        this.setData({
          cities,
          cityIndex,
          nickname: profile.nickname || '',
          city: profile.city || '',
          district: profile.district || '',
          loading: false,
        })
      })
      .catch(() => this.setData({ loading: false }))
  },

  onNicknameInput(event) {
    this.setData({ nickname: event.detail.value || '' })
  },

  onCityChange(event) {
    const index = Number(event.detail.value)
    const city = this.data.cities[index] || ''
    this.setData({ cityIndex: index, city })
  },

  onDistrictInput(event) {
    this.setData({ district: event.detail.value || '' })
  },

  submit() {
    if (this.data.saving) return
    if (!getToken()) {
      wx.showToast({ title: '请先登录', icon: 'none' })
      return
    }

    const nickname = this.data.nickname.trim()
    const district = this.data.district.trim()
    if (!nickname) {
      wx.showToast({ title: '请填写昵称', icon: 'none' })
      return
    }
    if (nickname.length > 32 || district.length > 32) {
      wx.showToast({ title: '昵称或区域不超过 32 个字', icon: 'none' })
      return
    }

    this.setData({ saving: true })
    request
      .put(
        '/api/customer/me',
        { nickname, city: this.data.city || '', district },
        { showError: false },
      )
      .then(() => {
        clearProfileCache()
        wx.showToast({ title: '已保存' })
        setTimeout(() => wx.navigateBack(), 700)
      })
      .catch((error) => {
        wx.showToast({ title: (error && error.message) || '保存失败', icon: 'none' })
      })
      .then(() => this.setData({ saving: false }))
  },
})
