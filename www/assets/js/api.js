export class ApiError extends Error {
  constructor(message, code = 'error', raw = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.raw = raw;
    this.isAuth = code === -100;
  }
}

export class ApiClient {
  constructor() {
    this.secret = '';
    this.onAuthError = null;
    this.onNetworkError = null;
    this.onSuccess = null;
  }

  setSecret(secret) {
    this.secret = String(secret || '').trim();
  }

  buildUrl(endpoint, params = {}) {
    const query = new URLSearchParams();
    if (this.secret) query.set('secret', this.secret);
    Object.entries(params || {}).forEach(([key, value]) => {
      if (value === undefined || value === null) return;
      query.set(key, String(value));
    });
    const qs = query.toString();
    const cleanEndpoint = String(endpoint).replace(/^\/+/, '');
    return `/index/api/${cleanEndpoint}${qs ? '?' + qs : ''}`;
  }

  async request(endpoint, params = {}, options = {}) {
    const { method = 'GET', body, timeoutMs = 15000 } = options;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const init = {
        method,
        signal: controller.signal,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {}
      };
      if (body !== undefined) {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
      }
      const response = await fetch(this.buildUrl(endpoint, params), init);
      const text = await response.text();
      let data;
      try {
        data = text ? JSON.parse(text) : {};
      } catch (e) {
        throw new ApiError(`服务返回了无法解析的数据（HTTP ${response.status}）`, response.status, text.slice(0, 300));
      }
      if (!response.ok) {
        const message = (data && (data.msg || data.message)) || `请求失败（HTTP ${response.status}）`;
        throw new ApiError(message, response.status, data);
      }
      if (data && typeof data === 'object' && data.code === undefined) data.code = 0;
      if (typeof this.onSuccess === 'function') this.onSuccess();
      if (data && data.code !== 0) {
        const err = new ApiError((data && data.msg) || `请求失败（${data && data.code}）`, data.code, data);
        if (err.isAuth && typeof this.onAuthError === 'function') this.onAuthError(err);
        throw err;
      }
      return data;
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new ApiError('请求超时，MediaServer 暂未响应', 'timeout');
      }
      if (err instanceof ApiError) throw err;
      if (typeof this.onNetworkError === 'function') this.onNetworkError(err);
      throw new ApiError('无法连接到 MediaServer，请确认服务正在运行', 'network', err && err.message);
    } finally {
      clearTimeout(timer);
    }
  }

  get(endpoint, params = {}, options = {}) {
    return this.request(endpoint, params, options);
  }

  post(endpoint, body = {}, params = {}, options = {}) {
    return this.request(endpoint, params, { ...options, method: 'POST', body });
  }
}
