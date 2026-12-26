function getBaseUrl() {
  return String(getApp().globalData.baseUrl || '').replace(/\/+$/, '');
}

function buildQuery(params) {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

function request(path, params) {
  const query = buildQuery(params || {});
  const url = `${getBaseUrl()}${path}${query ? `?${query}` : ''}`;

  return new Promise((resolve, reject) => {
    wx.request({
      url,
      method: 'GET',
      timeout: 20000,
      success(res) {
        if (res.statusCode === 200) {
          resolve(res.data);
          return;
        }
        const message = (res.data && res.data.message) || `请求失败（${res.statusCode}）`;
        const error = new Error(message);
        error.statusCode = res.statusCode;
        error.code = res.data && res.data.error;
        reject(error);
      },
      fail(err) {
        const timeout = err && err.errMsg && err.errMsg.indexOf('timeout') !== -1;
        reject(new Error(timeout ? '请求超时，请稍后再试' : '网络异常，请检查后端地址与网络'));
      },
    });
  });
}

function fetchPlayer({ name, shard, limit = 3 }) {
  return request('/api/player', { name, shard, limit });
}

module.exports = {
  fetchPlayer,
  request,
};
