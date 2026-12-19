// Metadata that turns raw config.ini keys into a human-friendly configuration center.

export const CONFIG_GROUPS = {
  general: { label: '通用设置', icon: 'sliders', description: '服务器标识、监听地址、等待与自动关闭策略。' },
  api: { label: 'API 接口', icon: 'code', description: 'HTTP API 调试、截图与下载目录，以及 API 密钥轮换。' },
  http: { label: 'HTTP / HTTPS', icon: 'monitor', description: 'Web 服务、HTTPS、跨域与访问限制。' },
  rtsp: { label: 'RTSP', icon: 'broadcast', description: 'RTSP / RTSPS 端口、鉴权与传输方式。' },
  rtmp: { label: 'RTMP', icon: 'video', description: 'RTMP / RTMPS 端口与推拉流行为。' },
  rtc: { label: 'WebRTC', icon: 'wifi', description: 'ICE、端口、编码偏好与 NACK 策略。' },
  srt: { label: 'SRT', icon: 'link', description: 'SRT 监听端口、加密口令与缓冲。' },
  rtp_proxy: { label: 'RTP 代理', icon: 'proxy', description: 'RTP 收流端口、PS / H264 / H265 / Opus 映射。' },
  protocol: { label: '协议转换', icon: 'layers', description: '按需生成 HLS、FLV、TS、FMP4，以及 MP4 录制。' },
  hls: { label: 'HLS', icon: 'film', description: '切片时长、保留数量与低延迟参数。' },
  record: { label: '录像', icon: 'video', description: 'MP4 录像应用名、文件缓冲与循环策略。' },
  hook: { label: '事件回调', icon: 'link', description: '推流、播放、无人观看等事件的通知地址。' },
  ffmpeg: { label: 'FFmpeg', icon: 'terminal', description: 'FFmpeg 路径、命令模板与日志。' },
  rtp: { label: 'RTP 参数', icon: 'activity', description: '音视频 MTU、STAP-A 与低延迟选项。' },
  shell: { label: 'Shell', icon: 'terminal', description: '调试 Shell 监听端口与请求大小。' },
  cluster: { label: '集群', icon: 'server', description: '回源地址、重试次数与超时。' },
  multicast: { label: '组播', icon: 'broadcast', description: '组播地址范围与 UDP TTL。' },
  onvif: { label: 'ONVIF', icon: 'wifi', description: 'ONVIF 设备发现端口。' },
  python: { label: 'Python 插件', icon: 'code', description: 'Python 插件路径。' }
};

export const GROUP_ORDER = [
  'general', 'api', 'http', 'rtsp', 'rtmp', 'rtc', 'srt', 'rtp_proxy',
  'protocol', 'hls', 'record', 'hook', 'ffmpeg', 'rtp', 'shell',
  'cluster', 'multicast', 'onvif', 'python'
];

const sw = (label, help, extra = {}) => ({ label, type: 'switch', help, ...extra });
const num = (label, help, extra = {}) => ({ label, type: 'number', help, ...extra });
const text = (label, help, extra = {}) => ({ label, type: 'text', help, ...extra });
const wideText = (label, help, extra = {}) => ({ label, type: 'textarea', help, wide: true, ...extra });
const readonly = (label, help) => ({ label, type: 'readonly', help });

export const CONFIG_FIELDS = {
  // general
  'general.broadcast_player_count_changed': sw('广播观看人数变化', '观看人数变化时触发统计广播，可用于上层业务观察观众数。'),
  'general.check_nvidia_dev': sw('检测 NVIDIA 设备', '启动时检测系统中是否安装了 NVIDIA 显卡设备。'),
  'general.enableVhost': sw('启用虚拟主机', '开启后可按 vhost 区分不同租户或业务。关闭时统一使用默认虚拟主机。'),
  'general.enable_ffmpeg_log': sw('启用 FFmpeg 日志', '将 FFmpeg 的输出写入日志文件，便于排查转码问题。'),
  'general.flowThreshold': num('流量统计阈值 (KB)', '单次播放流量超过该阈值时才触发流量报告。'),
  'general.listen_ip': text('监听 IP', '“::” 表示监听所有 IPv4 / IPv6 地址，也可填入指定网卡 IP。'),
  'general.maxStreamWaitMS': num('等待流注册超时 (ms)', '播放未注册的流时，最长等待流上线的时间。'),
  'general.mediaServerId': text('媒体服务器 ID', '用于集群回源、日志识别与监控的唯一标识。'),
  'general.mergeWriteMS': num('合并写缓冲 (ms)', '将短时间内的发送数据合并写出，0 表示关闭。'),
  'general.resetWhenRePlay': sw('重播时重置', '同一个流重新播放时重置时间戳与缓冲。'),
  'general.streamNoneReaderDelayMS': num('无人观看关闭延迟 (ms)', '流无人观看后延迟多久触发关闭逻辑。'),
  'general.unready_frame_cache': num('未就绪帧缓存', '在 Track 尚未就绪时缓存的帧数量。'),
  'general.wait_add_track_ms': num('等待新增 Track (ms)', '推流开始时等待新 Track 出现的最长时间。'),
  'general.wait_audio_track_data_ms': num('等待音频数据 (ms)', '等待音频 Track 首批数据的超时时间。'),
  'general.wait_track_ready_ms': num('等待 Track 就绪 (ms)', '等待所有 Track 就绪的最长时间。'),

  // api
  'api.secret': {
    label: 'API 密钥（留空不修改）', type: 'password', wide: true,
    help: '出于安全，服务器不会通过配置接口返回当前密钥。填写新密钥并保存后，会同时更新服务器 config.ini 与当前浏览器登录状态；新密钥至少 8 位，且不能使用内置默认密钥。'
  },
  'api.apiDebug': sw('API 调试日志', '记录每次 HTTP API 请求与响应，便于排查调用问题。'),
  'api.defaultSnap': text('默认截图路径', 'FFmpeg 尚未生成截图时返回的默认图片。'),
  'api.downloadRoot': readonly('下载根目录', '受保护字段：出于安全考虑，不允许通过 setServerConfig API 修改。'),
  'api.snapRoot': text('截图保存目录', 'getSnap 生成的截图文件保存目录。'),

  // http
  'http.allow_ip_range': wideText('允许访问的 IP 范围', '仅允许这些网段调用 HTTP API 与访问文件，逗号分隔，支持“起-止”区间。'),
  'http.allow_origins': text('允许的跨域来源', 'CORS 的 Access-Control-Allow-Origin 配置，“*” 表示不限制。'),
  'http.charSet': text('字符集', 'HTTP 响应使用的字符编码，通常为 utf-8。'),
  'http.dirMenu': sw('目录浏览', '访问没有默认首页的目录时，是否列出目录中的文件。'),
  'http.forbidCacheSuffix': text('禁止缓存后缀', '指定后缀的资源禁止浏览器缓存，多个后缀用逗号分隔。'),
  'http.forwarded_ip_header': text('反向代理 IP 头', '位于反向代理之后时，从该请求头读取客户端真实 IP。'),
  'http.keepAliveSecond': num('Keep-Alive 超时 (s)', 'HTTP 长连接空闲超时时间。'),
  'http.maxReqSize': num('最大请求大小 (B)', 'HTTP 请求行和请求头的最大字节数。'),
  'http.maxUploadSize': num('最大上传大小 (B)', 'HTTP 上传内容的最大字节数。'),
  'http.notFound': wideText('404 页面内容', '资源不存在时返回的 HTML 内容。'),
  'http.port': num('HTTP 端口', 'HTTP API、HLS / FLV / WebRTC 与静态文件服务的监听端口。'),
  'http.rootPath': text('HTTP 根目录', '静态文件服务根目录，新版控制台页面就位于此目录。'),
  'http.sendBufSize': num('发送缓冲区 (B)', '每个 HTTP 连接发送缓冲区的字节数。'),
  'http.sslport': num('HTTPS 端口', 'HTTPS 服务监听端口，0 表示关闭。'),
  'http.virtualPath': text('虚拟路径', '将 HTTP 服务挂载到指定路径前缀下，留空表示根路径。'),

  // rtsp
  'rtsp.authBasic': sw('RTSP Basic 鉴权', '使用 Basic 方式校验 RTSP 用户名和密码。'),
  'rtsp.directProxy': sw('RTSP 直接代理', '拉流代理命中 RTSP 源时直接转发，无需重新封装。'),
  'rtsp.handshakeSecond': num('握手超时 (s)', 'RTSP 握手阶段的超时时间。'),
  'rtsp.keepAliveSecond': num('心跳超时 (s)', 'RTSP 会话的心跳或空闲超时时间。'),
  'rtsp.lowLatency': sw('RTSP 低延迟', '减少缓冲，优先降低端到端延迟。'),
  'rtsp.port': num('RTSP 端口', 'RTSP 服务监听端口。'),
  'rtsp.rtpTransportType': {
    label: 'RTP 传输方式', type: 'select', help: '拉流时优先尝试的 RTP 传输方式。',
    options: [
      { value: '-1', label: '自动（TCP / UDP）' },
      { value: '0', label: 'TCP' },
      { value: '1', label: 'UDP' }
    ]
  },
  'rtsp.sslport': num('RTSPS 端口', 'RTSPS 服务监听端口，0 表示关闭。'),

  // rtmp
  'rtmp.directProxy': sw('RTMP 直接代理', '拉流代理命中 RTMP 源时直接转发，减少转封装开销。'),
  'rtmp.enhanced': sw('增强 RTMP', '启用 RTMP 增强特性（如扩展时间戳与编码信息）。'),
  'rtmp.handshakeSecond': num('握手超时 (s)', 'RTMP 握手阶段的超时时间。'),
  'rtmp.keepAliveSecond': num('心跳超时 (s)', 'RTMP 会话空闲超时时间。'),
  'rtmp.port': num('RTMP 端口', 'RTMP 与 FLV 服务监听端口。'),
  'rtmp.sslport': num('RTMPS 端口', 'RTMPS 服务监听端口，0 表示关闭。'),

  // rtc
  'rtc.bfilter': sw('B 帧过滤', 'WebRTC 传输时过滤 B 帧，降低接收端处理压力。'),
  'rtc.datachannel_echo': sw('DataChannel 回显', '收到 DataChannel 消息后原样回显，便于测试。'),
  'rtc.enableTurn': sw('启用 TURN', '启用内置的 TURN 服务，为 NAT 后的客户端中继媒体。'),
  'rtc.externIP': text('公网 IP', '服务器公网出口 IP，用于生成 ICE Candidate。'),
  'rtc.icePort': num('STUN / TURN 端口', 'STUN / TURN 服务监听端口，0 表示关闭。'),
  'rtc.icePwd': text('ICE 密码', 'ICE 凭据中的密码部分。'),
  'rtc.iceSessionTimeoutSec': num('ICE 会话超时 (s)', 'ICE 协商会话的最长保留时间。'),
  'rtc.iceTcpPort': num('STUN / TURN TCP 端口', 'STUN / TURN 的 TCP 监听端口，0 表示关闭。'),
  'rtc.iceTransportPolicy': {
    label: 'ICE 传输策略', type: 'select', help: '控制 ICE 候选地址的收集策略。',
    options: [
      { value: '0', label: '全部候选' },
      { value: '1', label: '仅中继（Relay）' }
    ]
  },
  'rtc.iceUfrag': text('ICE 用户名片段', 'ICE 凭据中的 ufrag 部分。'),
  'rtc.interfaces': text('网卡接口', '指定用于 ICE 的网卡名称或 IP，多个用逗号分隔；留空为自动。'),
  'rtc.jitterAudioMaxCache': num('音频抖动最大缓存', '音频抗抖动缓冲区可容纳的最大包数。'),
  'rtc.jitterAudioMaxJump': num('音频最大跳帧', '音频抖动缓冲一次最多跳过的包数。'),
  'rtc.jitterAudioMaxMS': num('音频抖动缓冲 (ms)', '音频抗抖动缓冲的最大时长。'),
  'rtc.maxRtpCacheMS': num('RTP 最大缓存 (ms)', 'RTP 环形缓存保留的最长时间。'),
  'rtc.maxRtpCacheSize': num('RTP 最大缓存包数', 'RTP 环形缓存保留的最大包数。'),
  'rtc.max_bitrate': num('最大码率 (bps)', 'WebRTC 发送端的最大码率上限，0 表示不限制。'),
  'rtc.max_stun_retry': num('STUN 最大重试', 'STUN 请求的最大重试次数。'),
  'rtc.min_bitrate': num('最小码率 (bps)', 'WebRTC 发送端的最小码率，0 表示不限制。'),
  'rtc.nackAudioRtpSize': num('音频 NACK RTP 大小', '音频 NACK 缓存队列的 RTP 包数量。'),
  'rtc.nackIntervalRatio': num('NACK 间隔比例', 'NACK 重传间隔相对 RTT 的比例。'),
  'rtc.nackMaxCount': num('NACK 最大次数', '同一个 RTP 包最多重传请求次数。'),
  'rtc.nackMaxMS': num('NACK 最大时长 (ms)', 'NACK 缓存保留的最长时间。'),
  'rtc.nackMaxSize': num('NACK 最大缓存包数', '视频 NACK 缓存队列容量。'),
  'rtc.nackRtpSize': num('视频 NACK RTP 大小', '视频 NACK 缓存队列的 RTP 包数量。'),
  'rtc.port': num('WebRTC 媒体 UDP 端口', 'WebRTC 使用的 UDP 媒体端口。'),
  'rtc.port_range': text('UDP 端口范围', 'ICE 候选使用的 UDP 端口范围，格式如 49152-65535。'),
  'rtc.preferredCodecA': text('首选音频编码', '逗号分隔的音频编码偏好顺序，例如 PCMA,PCMU,opus。'),
  'rtc.preferredCodecV': text('首选视频编码', '逗号分隔的视频编码偏好顺序，例如 H264,H265,AV1,VP9,VP8。'),
  'rtc.preferred_tcp': sw('优先 TCP', '优先使用 TCP 建立 WebRTC 媒体连接。'),
  'rtc.rembBitRate': num('REMB 码率 (bps)', 'REMB 估算的初始带宽，0 表示使用默认策略。'),
  'rtc.signalingPort': num('WebRTC 信令端口', '独立信令服务端口，0 表示关闭并通过 HTTP API 协商。'),
  'rtc.signalingSslPort': num('WebRTC 信令 TLS 端口', '独立信令服务的 TLS 端口，0 表示关闭。'),
  'rtc.start_bitrate': num('起始码率 (bps)', 'WebRTC 发送端的初始码率，0 表示自动。'),
  'rtc.tcpPort': num('WebRTC 媒体 TCP 端口', 'WebRTC 媒体流使用的 TCP 端口。'),
  'rtc.timeoutSec': num('WebRTC 超时 (s)', 'WebRTC 会话建立或空闲超时时间。'),

  // srt
  'srt.latencyMul': num('延迟倍数', 'SRT 延迟缓冲倍率，值越大抗抖动能力越强。'),
  'srt.passPhrase': text('加密口令', 'SRT 加密口令，留空表示不加密。'),
  'srt.pktBufSize': num('包缓冲区大小', 'SRT 发送和接收包缓冲区大小。'),
  'srt.port': num('SRT 端口', 'SRT UDP 服务监听端口。'),
  'srt.timeoutSec': num('超时 (s)', 'SRT 会话无数据时的断开超时时间。'),

  // rtp_proxy
  'rtp_proxy.dumpDir': text('RTP 转储目录', '将收到的 RTP 包转储到该目录，留空表示关闭。'),
  'rtp_proxy.gop_cache': sw('GOP 缓存', '缓存最近一个 GOP，播放器起播更快。'),
  'rtp_proxy.h264_pt': num('H.264 Payload Type', 'H.264 在 PS / RTP 中使用的 Payload Type。'),
  'rtp_proxy.h265_pt': num('H.265 Payload Type', 'H.265 在 PS / RTP 中使用的 Payload Type。'),
  'rtp_proxy.merge_frame': sw('合并帧', '将同一时间戳的分片合并成完整帧后再转发。'),
  'rtp_proxy.opus_pt': num('Opus Payload Type', 'Opus 使用的 Payload Type。'),
  'rtp_proxy.port': num('RTP 代理端口', 'RTP 代理收流监听端口。'),
  'rtp_proxy.port_range': text('RTP 代理端口范围', '单端口多流或动态分配时使用的端口范围。'),
  'rtp_proxy.ps_pt': num('PS Payload Type', 'PS 封装使用的 RTP Payload Type。'),
  'rtp_proxy.rtp_g711_dur_ms': num('G.711 打包时长 (ms)', 'G.711 音频打包的间隔时长。'),
  'rtp_proxy.timeoutSec': num('超时 (s)', 'RTP 代理无数据后的超时时间。'),
  'rtp_proxy.udp_recv_socket_buffer': num('UDP 接收缓冲区 (B)', 'RTP 代理 UDP 接收套接字缓冲区大小。'),

  // protocol
  'protocol.add_mute_audio': sw('添加静音音轨', '源流没有音频时，生成一条静音 AAC 音轨以兼容播放器。'),
  'protocol.auto_close': sw('无人观看自动关闭', '流无人观看时自动关闭，不触发 on_stream_none_reader 回调。'),
  'protocol.continue_push_ms': num('断流续推时间 (ms)', '推流断开后等待续推的时间。'),
  'protocol.enable_audio': sw('启用音频', '协议转换时保留音频轨道。'),
  'protocol.enable_fmp4': sw('启用 HTTP-FMP4', '生成 HTTP-FMP4 直播流。'),
  'protocol.enable_hls': sw('启用 HLS', '生成 HLS（MPEG-TS）直播流。'),
  'protocol.enable_hls_fmp4': sw('启用 HLS-FMP4', '生成 HLS-FMP4 直播流与切片。'),
  'protocol.enable_mp4': sw('启用 MP4 录制', '允许将直播流录制为 MP4 文件。'),
  'protocol.enable_rtmp': sw('启用 RTMP / FLV', '生成 RTMP 与 HTTP-FLV 直播流。'),
  'protocol.enable_rtsp': sw('启用 RTSP / WebRTC', '生成 RTSP 与 WebRTC 直播流。'),
  'protocol.enable_ts': sw('启用 HTTP-TS', '生成 HTTP-TS 直播流。'),
  'protocol.fmp4_demand': sw('FMP4 按需生成', '有观众时才生成 FMP4，降低资源占用。'),
  'protocol.hls_demand': sw('HLS 按需生成', '有观众时才生成 HLS。'),
  'protocol.hls_save_path': text('HLS 保存路径', 'HLS 录制或切片文件的保存根目录。'),
  'protocol.modify_stamp': {
    label: '时间戳修正', type: 'select', help: '控制转发流的时间戳处理方式。',
    options: [
      { value: '0', label: '保留源时间戳' },
      { value: '1', label: '使用系统时间戳' },
      { value: '2', label: '使用相对时间戳（推荐）' }
    ]
  },
  'protocol.mp4_as_player': sw('MP4 录制视为观看者', '正在录制的流即使没有播放器也保持在线。'),
  'protocol.mp4_max_second': num('MP4 切片时长 (s)', '单个 MP4 录像切片的最大时长。'),
  'protocol.mp4_save_path': text('MP4 保存路径', 'MP4 录像文件的保存根目录。'),
  'protocol.paced_sender_ms': num('平滑发送间隔 (ms)', '以定时器平滑发送数据，0 表示关闭。'),
  'protocol.rtmp_demand': sw('RTMP 按需生成', '有观众时才生成 RTMP / FLV 直播流。'),
  'protocol.rtsp_demand': sw('RTSP 按需生成', '有观众时才生成 RTSP 直播流。'),
  'protocol.ts_demand': sw('TS 按需生成', '有观众时才生成 HTTP-TS 直播流。'),

  // hls
  'hls.broadcastRecordTs': sw('广播 HLS 切片', '每个 HLS 切片生成后广播事件，供上层业务处理。'),
  'hls.deleteDelaySec': num('删除延迟 (s)', '切片删除后延迟多久清理文件。'),
  'hls.fastRegister': sw('快速注册', '推流后立即注册 HLS 流，加快首屏播放。'),
  'hls.fileBufSize': num('文件缓冲区 (B)', '写入 HLS 文件时使用的缓冲区大小。'),
  'hls.fmp4SegExt': text('FMP4 切片扩展名', 'HLS-FMP4 切片使用的文件扩展名。'),
  'hls.programDateTime': sw('写入 PROGRAM-DATE-TIME', '在 HLS 播放列表中写入绝对时间，便于回溯。'),
  'hls.segDelay': num('切片延迟 (s)', '生成切片前的额外延迟，用于平滑切片。'),
  'hls.segDur': num('切片时长 (s)', '单个 HLS 切片的时长，值越小延迟越低。'),
  'hls.segKeep': num('保留切片数', '播放列表中保留的切片数量，0 表示不保留（录像模式）。'),
  'hls.segNum': num('切片数量', '触发播放列表更新前累计的切片数量。'),
  'hls.segRetain': num('额外保留切片数', '播放列表之外额外保留的切片数量，便于回看。'),

  // record
  'record.appName': text('录像应用名', 'MP4 录像点播使用的特殊应用名，默认为 record。'),
  'record.enableFmp4': sw('启用 FMP4 录像', '使用 FMP4 切片方式录制。'),
  'record.fastStart': sw('快速启动 MP4', '录像结束后将 moov 前置，便于边下边播。'),
  'record.fileBufSize': num('文件缓冲区 (B)', '写录像文件时的缓冲区大小。'),
  'record.fileRepeat': sw('循环点播', '点播 MP4 文件时循环播放。'),
  'record.sampleMS': num('采样间隔 (ms)', 'MP4 点播时读取与发送数据的采样间隔。'),

  // hook
  'hook.alive_interval': num('心跳间隔 (s)', '向 on_server_keepalive 发送心跳的间隔。'),
  'hook.enable': sw('启用事件回调', '开启后，推流、播放、录像等事件会回调到对应 URL。'),
  'hook.on_flow_report': wideText('流量报告回调', '播放结束时报告流量用量的回调地址。'),
  'hook.on_http_access': wideText('HTTP 访问鉴权', '访问 HTTP 文件或目录时触发，用于鉴权。'),
  'hook.on_play': wideText('播放鉴权', 'RTSP / RTMP / HLS / FLV 播放时触发。'),
  'hook.on_publish': wideText('推流鉴权', 'RTSP / RTMP / WebRTC 推流时触发。'),
  'hook.on_record_mp4': wideText('MP4 录制完成回调', 'MP4 录像切片生成后触发。'),
  'hook.on_record_ts': wideText('TS 录制完成回调', 'HLS 切片生成后触发。'),
  'hook.on_rtp_server_timeout': wideText('RTP 服务超时回调', 'RTP 收流服务超时未收到数据时触发。'),
  'hook.on_rtsp_auth': wideText('RTSP 鉴权回调', 'RTSP 播放鉴权时触发，可返回专用鉴权结果。'),
  'hook.on_rtsp_realm': wideText('RTSP Realm 回调', '获取 RTSP 鉴权 Realm 时触发。'),
  'hook.on_send_rtp_stopped': wideText('RTP 发送停止回调', '向外部停止发送 RTP 时触发。'),
  'hook.on_server_exited': wideText('服务退出回调', 'MediaServer 退出前触发。'),
  'hook.on_server_keepalive': wideText('服务心跳回调', '按 alive_interval 周期触发。'),
  'hook.on_server_started': wideText('服务启动回调', 'MediaServer 启动完成后触发。'),
  'hook.on_shell_login': wideText('Shell 登录回调', '调试 Shell 登录时触发鉴权。'),
  'hook.on_stream_changed': wideText('流状态变更回调', '流注册或注销时触发，可按协议过滤。'),
  'hook.on_stream_none_reader': wideText('无人观看回调', '流无人观看时触发，可返回关闭指令。'),
  'hook.on_stream_not_found': wideText('流不存在回调', '播放不存在的流时触发，可用于按需拉流。'),
  'hook.retry': num('回调失败重试次数', '事件回调失败后的重试次数。'),
  'hook.retry_delay': num('重试间隔 (s)', '事件回调失败后再次尝试的间隔。'),
  'hook.stream_changed_schemas': text('流变更通知协议', '需要通过 on_stream_changed 通知的协议列表。'),
  'hook.timeoutSec': num('回调超时 (s)', '事件回调请求的超时时间。'),

  // ffmpeg
  'ffmpeg.bin': readonly('FFmpeg 路径', '受保护字段：不允许通过 setServerConfig API 修改，请直接编辑 config.ini。'),
  'ffmpeg.cmd': wideText('FFmpeg 推流命令', 'FFmpeg 拉流并转推的命令模板。'),
  'ffmpeg.log': text('FFmpeg 日志路径', 'FFmpeg 日志文件保存位置。'),
  'ffmpeg.restart_sec': num('重启间隔 (s)', 'FFmpeg 拉流失败后等待多久重启。'),
  'ffmpeg.snap': readonly('FFmpeg 截图命令', '受保护字段：不允许通过 setServerConfig API 修改，请直接编辑 config.ini。'),

  // rtp
  'rtp.audioMtuSize': num('音频 MTU', '音频 RTP 包的最大载荷长度。'),
  'rtp.h264_stap_a': sw('H.264 STAP-A 聚合', '允许将多个 NALU 聚合为一个 STAP-A 包发送。'),
  'rtp.lowLatency': sw('RTP 低延迟', '减少 RTP 发送缓冲，优先降低延迟。'),
  'rtp.rtpMaxSize': num('最大 RTP 包数', 'RTP 处理队列允许缓存的最大包数。'),
  'rtp.videoMtuSize': num('视频 MTU', '视频 RTP 包的最大载荷长度。'),

  // shell
  'shell.maxReqSize': num('最大请求大小 (B)', '调试 Shell 单条请求允许的最大字节数。'),
  'shell.port': num('Shell 端口', '调试 Shell 服务监听端口，0 表示关闭。'),

  // cluster
  'cluster.origin_url': wideText('集群源站地址', '本机没有该流时，回源到该地址拉流。'),
  'cluster.retry_count': num('回源重试次数', '回源失败后的重试次数。'),
  'cluster.timeout_sec': num('回源超时 (s)', '回源请求的超时时间。'),

  // multicast
  'multicast.addrMax': text('组播最大地址', '自动分配组播地址时的上限。'),
  'multicast.addrMin': text('组播最小地址', '自动分配组播地址时的下限。'),
  'multicast.udpTTL': num('UDP TTL', '组播数据包的生存时间。'),

  'onvif.port': num('ONVIF 端口', 'ONVIF 设备发现服务使用的端口。'),

  'python.plugin': text('Python 插件路径', 'Python 插件脚本的路径；当前编译版本可能未启用 Python。')
};

export function fieldLabel(key) {
  const meta = CONFIG_FIELDS[key];
  if (meta && meta.label) return meta.label;
  const last = String(key || '').split('.').pop() || key;
  return last.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
}

export function fieldMeta(key) {
  const meta = CONFIG_FIELDS[key];
  if (meta) return meta;
  return { label: fieldLabel(key), type: 'text', help: '' };
}

export function fieldType(key, value) {
  const meta = CONFIG_FIELDS[key];
  if (meta && meta.type) return meta.type;
  if (String(value) === '0' || String(value) === '1') return 'text';
  return 'text';
}

export function groupLabel(group) {
  return (CONFIG_GROUPS[group] && CONFIG_GROUPS[group].label) || group || '其他';
}

export function groupMeta(group) {
  return CONFIG_GROUPS[group] || { label: group || '其他', icon: 'sliders', description: '' };
}
