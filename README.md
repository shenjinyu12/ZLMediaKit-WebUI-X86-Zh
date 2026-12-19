# ZLMediaKit Web Console

**版本 2.1.0** · 纯静态 · 无构建 · 无 CDN · 离线可用 · 响应式

一套为 [ZLMediaKit](https://github.com/ZLMediaKit/ZLMediaKit) 重新设计的本地 Web 控制台。它把直播流、播放预览、拉流代理、录像回放、会话排查和服务器配置整合进同一个工作台，并针对 H.265 / G.711 摄像头流做了浏览器兼容性处理。

> 本项目是独立维护的第三方 Web 前端，不是 ZLMediaKit 官方内置页面。它不修改 MediaServer 源码或二进制文件，只是替换发布包里的静态 `www` 目录。

![运行概览](preview/dashboard-light.png)

## 目录

- [亮点](#亮点)
- [界面预览](#界面预览)
- [快速开始](#快速开始)
- [页面与功能](#页面与功能)
- [编码兼容性（H.265 / G.711 必读）](#编码兼容性h265--g711-必读)
- [常见问题](#常见问题)
- [安全说明](#安全说明)
- [兼容性与验证](#兼容性与验证)
- [已知边界](#已知边界)
- [目录结构](#目录结构)
- [技术实现](#技术实现)
- [更新日志](#更新日志)
- [许可证与致谢](#许可证与致谢)

## 亮点

- **开箱即用**：复制 `www` 即可使用，不需要 Node.js、编译步骤或后端服务。
- **一个入口，全部打通**：概览、直播流、播放器、拉流代理、录像回放、会话、配置、系统信息都在同一个界面完成。
- **多协议播放**：WebRTC / HLS / HTTP-FLV 同窗口切换。
- **编码兼容性探测**：播放前检查浏览器 MSE / WebRTC 能力与流编码，自动禁用不兼容协议，避免 `flv.js` 反复报 `CodecUnsupported`。
- **真·管理闭环**：在直播流中开启 MP4 录制，录制文件直接进入录像回放；在配置中心轮换 API 密钥后当前浏览器自动同步。
- **配置中心**：中文名称与说明、分类导航、搜索、类型化控件、未保存拦截、保存与回退、JSON 导出。
- **本地离线**：图标、样式、播放器库全部在本地；页面不会请求外部 CDN、字体或统计服务。
- **深浅主题 + 移动端**：桌面与手机均可使用，自动跟随系统主题。

## 界面预览

| 运行概览（深色） | 直播流 |
| --- | --- |
| ![运行概览深色](preview/dashboard-dark.png) | ![直播流](preview/streams.png) |

| 多协议播放器 | 配置中心 |
| --- | --- |
| ![播放器](preview/player.png) | ![配置中心](preview/config.png) |

| 录像回放 | 移动端 |
| --- | --- |
| ![录像回放](preview/recordings.png) | ![移动端](preview/mobile-dashboard.png) |

登录页：

![登录页](preview/auth.png)

> 预览图来自开发验证环境，画面中使用了测试流名称与测试端口；实际运行时显示你服务器上的内容。

## 快速开始

### 环境要求

- 一个可用的 ZLMediaKit MediaServer，建议使用源码版本 **2026-12-18 / `a76407e` 或更新版本**。
- 现代浏览器（推荐 Chrome / Edge，需支持所需视频编码；详见下文）。
- 不需要额外安装依赖。

### 替换 `www`

1. 停止正在运行的 `MediaServer.exe`。
2. 备份原发布包的 `www` 目录。
3. 删除原 `www` 中的旧文件，将本项目的 **`www/` 全部内容**复制进去。
4. 启动 `MediaServer.exe`。
5. 浏览器打开 `http://127.0.0.1/`（如果改过 `[http] port`，替换成实际端口）。

> 只需要复制 `www/`。`README.md`、`preview/`、`licenses/` 和 `LICENSE` 不参与服务器运行。

### 登录

第一次访问会要求输入 API Secret。在 MediaServer 目录的 `config.ini` 中找到：

```ini
[api]
secret=你的密钥
```

也可以直接访问：

```text
http://127.0.0.1/?secret=你的密钥
```

验证成功后，地址栏中的 `secret` 会被自动清理，密钥保存在当前浏览器的 `localStorage` 中。右上角的“API 密钥”按钮可以更换或清除当前浏览器保存的密钥。

> ZLMediaKit 首次启动时会把内置默认密钥替换为随机 32 位密钥并写回 `config.ini`，所以请以实际配置文件为准。

### 从 2.0 升级

建议直接用新的 `www` 完整覆盖一次，覆盖后按 `Ctrl+F5` 强制刷新，避免浏览器继续使用旧缓存。与 2.1.0 编码兼容修复直接相关的文件：

- `www/assets/js/codec-support.js`（新增）
- `www/assets/js/player.js`
- `www/assets/js/pages/recordings.js`
- `www/assets/js/pages/system.js`
- `www/assets/css/app.css`

旧路径兼容处理如下：

| 地址 | 行为 |
| --- | --- |
| `/` | 新版控制台 |
| `/webassist/` | 自动跳转到新版控制台 |
| `/webrtc/` | 自动跳转到新版直播流页 |
| `/readme/` | 自动跳转到新版控制台 |
| `/swagger/` | 保留原发布包内的 Swagger 文档 |

原来 `www` 根目录的 `logo.png`、`logo.ico`、`ZLMRTCClient.js` 也保留了下来，避免默认截图路径或旧链接失效。

## 页面与功能

| 页面 | 主要能力 |
| --- | --- |
| **运行概览** | 在线流数、观看连接、拉流代理数、实时入站带宽、事件线程与后台线程负载趋势、直播流快速播放、服务器信息、推流/播放地址生成器。 |
| **直播流** | 把同一路流的多个协议源合并为一张卡片；展示编码、分辨率、帧率、观看人数、码率、累计流量、录制状态；搜索、按应用筛选、排序；播放、查看推拉流地址、关闭流。 |
| **多协议播放器** | WebRTC / HLS / HTTP-FLV 同窗口切换；按编码与浏览器能力自动禁用不兼容协议；显示当前地址并支持复制；可在播放窗口内开始/停止 MP4 录制。 |
| **拉流代理** | 查看代理状态、源地址、重试次数、运行时长、观看人数、接收速率和轨道；支持 RTSP / RTMP / HLS 等来源；添加时自动从地址提取流 ID，可配置转换协议、同时录 MP4、重试次数与连接超时；支持预览与删除。 |
| **录像回放** | 选择在线流或手动输入 app/stream，按日期浏览服务器上的 MP4 录像；通过 `loadMP4File` 临时加载为流预览；支持复制完整路径、删除单个文件或当天目录；关闭播放器后自动释放临时流。 |
| **会话连接** | 查看 HTTP / RTSP / RTMP / WebRTC / SRT 等会话及对端地址，支持类型筛选、搜索和断开指定连接；HTTP 会话默认不提供单独断开按钮，避免误断当前页面。 |
| **配置中心** | 按分组展示服务端返回的全部配置（当前验证版本为 19 组、184 项），带中文名称、说明及开关/数字/下拉/多行文本/密码控件；支持搜索、只读字段提示、未保存标记、离开拦截、放弃更改、导出 JSON、保存应用。支持在界面内轮换 API 密钥。 |
| **系统信息** | 分支、提交、构建时间、媒体服务器 ID、虚拟主机开关、监听端口与协议开关、`getStatistic` 对象统计、Swagger 文档、GitHub / Wiki 入口。 |

### 页面之间的衔接

- 概览、直播流、拉流代理的“播放”打开的是同一个播放器。
- 在播放器里开始 MP4 录制后，文件会出现在录像回放中。
- 添加拉流代理后，直播流和概览会自动更新，可以立即播放。
- 配置中心修改 `api.secret` 并保存后，当前浏览器会自动切换到新密钥，不会把自己锁在门外。
- 录像回放会读取媒体轨道信息，并遵循与直播流相同的编码兼容规则。
- 概览、直播流、拉流代理、会话每 5 秒自动刷新；页面不可见时暂停请求；顶部可暂停/开启自动刷新。

## 编码兼容性（H.265 / G.711 必读）

浏览器能不能播放，不只取决于 ZLMediaKit 能不能转出某种协议，还取决于**浏览器自己的解码能力**。当前播放器分别使用：

- WebRTC：`ZLMRTCClient` + 浏览器原生 WebRTC 解码
- HLS：`hls.js` + Media Source Extensions（MSE）
- HTTP-FLV：`flv.js` + Media Source Extensions（MSE）

### 支持矩阵

| 流编码 | HTTP-FLV | HLS | WebRTC |
| --- | --- | --- | --- |
| H.264 + AAC | ✅ | ✅ | 视频可用；AAC 音频在部分浏览器不会携带 |
| H.264 + G.711 A/μ（PCMA/PCMU） | ❌ MSE 不支持 G.711 | 视频可播，G.711 音频无法解码 | ✅（H.264 + PCMA/PCMU） |
| H.265 / HEVC + AAC | ❌ `flv.js` 不支持 H.265 的 Enhanced-FLV | 浏览器支持 HEVC MSE 时可用 | 浏览器/显卡支持 HEVC 时可用 |
| H.265 / HEVC + G.711 | ❌ | 浏览器支持 HEVC MSE 时仅画面可用 | ✅（浏览器/显卡支持 HEVC 时） |

### 2.1.0 的处理方式

- 打开播放器前先用 `MediaSource.isTypeSupported`、`RTCRtpReceiver.getCapabilities` 和媒体轨道编码判断各协议是否可用。
- 对 H.265 视频或 G.711/PCMA/PCMU 音频，**HTTP-FLV 标签会直接置灰**，鼠标悬停可以看到原因，不再初始化 `flv.js`，因此不会再刷出大量 `Unsupported codec` / `Unsupported audio codec` 日志。
- H.265 + G.711 流默认使用 WebRTC；如果浏览器/显卡不支持 H.265，则回退到可用的 HLS，或者显示明确的兼容说明。
- 当浏览器完全没有 HEVC 解码能力时，三个协议会同时不可用，播放器会在视频区域给出提示，而不是黑屏。
- HLS 无法携带 G.711 音频时，播放器会在提示栏说明“仅画面可用”；WebRTC 不携带 AAC 音频时也会提示切换到 HLS。
- 播放器打开/切换协议时如果遇到 `play()` 被新的加载操作打断（`AbortError`），会自动重试，不再误报为播放失败。

### 关于 HTTP-FLV 的限制

当前流若是 **H.265 视频 + G.711 音频**，仅靠 `flv.js` 或换成 `mpegts.js` 都无法在普通浏览器里完整播放：

- `flv.js` 只识别传统 FLV 的 H.264 视频与 AAC/MP3 音频。
- 浏览器 MSE 本身不支持 G.711/PCMA/PCMU 音频。
- 即使使用支持 H.265 Enhanced-FLV 的 `mpegts.js`，G.711 音频仍会卡住，实测仍会报 `Unsupported audio codec idx: 7`。

如果业务**必须使用 HTTP-FLV**，可选方向：

1. 把摄像机切换到 **H.264 子码流**（通常同时改为 AAC 音频，成本最低）；
2. 在服务端把音频转码为 AAC（需要 MediaServer 启用 FFmpeg，且增加 CPU 开销）；
3. 在页面中集成带 WASM 软解码能力的播放器（例如 Jessibuca 一类），代替 `flv.js` 的 MSE 解码路径。

参考：[ZLMediaKit issue #3962](https://github.com/ZLMediaKit/ZLMediaKit/issues/3962)、[mpegts.js releases](https://github.com/xqq/mpegts.js/releases)。

### H.265 需要硬件解码

Chrome / Edge 能否播放 H.265，取决于浏览器版本、操作系统和显卡驱动是否提供 HEVC 硬件解码。建议：

- 使用较新的 Chrome / Edge；
- 在浏览器设置中开启“使用硬件加速”；
- 确认显卡驱动支持 HEVC；
- 如果设备不支持，优先使用摄像头的 H.264 子码流。

## 常见问题

### 打开根路径仍然是文件目录列表，不是控制台？

说明新版 `www` 没有替换完整，或 `index.html` 放在了错误层级。`www/index.html` 必须直接位于 `www` 根目录下；只复制 `www` 目录里的内容，不要多套一层 `ZLMediaKit-WebUI/www`。

### 看不到登录页，或者页面要求输入 API Secret？

这是正常的保护机制。密钥在 MediaServer 同目录 `config.ini` 的 `[api] secret=`。如果密钥仍然是内置默认值，MediaServer 启动时会自动生成随机密钥并写回配置。

### 控制台提示 `Please login first` 或提示密钥无效？

请确认使用的是 `config.ini` 中**当前保存**的密钥。如果刚刚在别处修改过 `api.secret`，需要刷新页面并输入新密钥。可以在右上角“API 密钥”中更换，也可以在配置中心 → “API 接口”分组中修改。

### 浏览器控制台报 `Flv: Unsupported audio codec idx: 7`？

音频编码是 G.711 A-law（PCMA），浏览器 MSE 无法解码。新版会禁用 HTTP-FLV 并提示原因；请使用 WebRTC，或切换到 H.264 + AAC 的摄像头子码流。

### 浏览器控制台报 `Flv: Unsupported codec in video frame`？

流中视频很可能是 H.265/HEVC，而 `flv.js` 不支持 Enhanced-FLV 中的 H.265。新版会禁用 HTTP-FLV；请使用 WebRTC/HLS，或在服务端转码、切换摄像头子码流。

### WebRTC 标签不可用或黑屏？

- WebRTC 需要 HTTPS 或 `localhost` / `127.0.0.1`，普通 HTTP 的局域网 IP 访问无法使用。
- H.265 视频需要浏览器/显卡支持 HEVC 解码；不支持的设备会显示为禁用并附带原因。
- 检查 MediaServer 的 UDP/TCP 媒体端口（`rtc.port`、`rtc.tcpPort`）以及系统防火墙。

### HLS 能出画面但没有声音？

常见于 G.711/PCMA/PCMU 音频。浏览器 MSE 不支持这类音频，HLS 只能显示画面；需要声音请改用 WebRTC。

### 直播流页面看不到拉流代理，但代理页显示正常？

请给媒体流几秒钟的启动时间，页面每 5 秒会自动刷新；也可以手动点击顶部刷新按钮。若源站离线，代理会按配置的重试策略重连。

### 录像回放里没有文件？

- 确认流在录制时已开启 MP4 录制（播放器内“录制 MP4”或配置中心 `protocol.enable_mp4=1` / 推流参数 `enable_mp4=1`）。
- 默认录像位于 `mp4_root/record/<app>/<stream>/<日期>/`，由 `protocol.mp4_save_path` 决定。
- 如果流一直处于录制状态，目录可能暂时没有完成切片，稍后刷新即可。

### 在配置中心保存后，有些设置没有生效？

端口、监听地址、事件循环等底层参数需要重启 `MediaServer.exe` 后才会生效。`api.downloadRoot`、`ffmpeg.bin`、`ffmpeg.snap` 属于受保护配置，界面显示为只读，请直接编辑 `config.ini`。

### 如何恢复旧版页面？

停止 MediaServer，把之前备份的 `www_old` 改回 `www`，重新启动即可。控制台不会修改 `config.ini` 或 `MediaServer.exe`，回退只涉及静态页面。

## 安全说明

- API Secret 保存在当前浏览器的 `localStorage` 中，请勿在公共电脑上保持登录状态；使用完可点击“退出登录”。
- 控制台和 MediaServer 必须同源部署（替换 `www` 即满足）。不要把未加额外防护的 MediaServer 直接暴露在公网。
- 配置中心会通过官方 `setServerConfig` 写入 `config.ini`；保存 API 密钥后，当前浏览器会使用新密钥，其他浏览器需要使用新密钥重新登录。
- 页面不会把密钥发送到除当前 MediaServer 之外的任何地方；所有请求均发往同源 `/index/api/`。
- `swagger/` 文档与第三方播放器库沿用原发布包或开源项目，请遵循其各自许可证。

## 兼容性与验证

- 源码基线：ZLMediaKit `master`，提交 `a76407e35e7f1103597777004129bbb37a7cdccf`（2026-12-18）。
- 验证环境：Windows x64 MediaServer；Chrome 158（Playwright，桌面 1440×1000、移动端 390×844）。
- 浏览器目标：现代 Chrome / Edge / Firefox / Safari；实际逐项测试以 Chrome 为主，H.265 场景建议使用支持 HEVC 的 Chrome / Edge。
- 需要 MediaServer 暴露以下 API：`version`、`getServerConfig`、`setServerConfig`、`getMediaList`、`close_streams`、`startRecord`、`stopRecord`、`listStreamProxy`、`addStreamProxy`、`delStreamProxy`、`getMP4RecordFile`、`loadMP4File`、`deleteRecordDirectory`、`getAllSession`、`kick_session`、`getStatistic`、`getThreadsLoad`、`getWorkThreadsLoad`、`getApiList`。旧版缺少某些接口时，对应页面会提示错误，其余页面仍可使用。

已验证的主要路径：

- 错误密钥提示、正确密钥登录、`?secret=` 深链、地址栏密钥自动清理。
- 概览页数据、线程负载、快速播放、地址生成器。
- 直播流搜索、筛选、排序、播放器协议切换。
- 拉流代理添加（含校验与自动提取流名）和删除。
- 录像列表、`loadMP4File` 回放、单文件删除、当天目录删除。
- 会话列表、类型筛选、搜索、HTTP 会话防误踢。
- 配置修改、离开拦截、保存/回退、只读字段、API 密钥轮换。
- 系统信息、深浅主题、移动端抽屉与单列布局、旧路径跳转。

**编码场景专项验证：**

- H.265 2560×1440 + PCMA（G.711 A）摄像机流：HTTP-FLV 被禁用；开启 GPU 时 WebRTC 可正常播放画面和声音，HLS 可播放画面；关闭 GPU 后三个协议全部禁用并显示编码提示；测试期间不再出现 `CodecUnsupported` / `Unsupported audio codec` 控制台错误。
- H.264 + AAC 流：三个协议标签均可用，WebRTC 显示 AAC 音频缺失提示，HLS 可正常播放；`flv.js` 仅在编码兼容时初始化。
- H.265 + G.711 录像回放：读取轨道编码后禁用 FLV、回退到 WebRTC，播放成功。
- 所有页面无外部网络请求，无 4xx/5xx 静态资源请求，无控制台错误。

## 已知边界

- **同源部署**：页面假定自己与 MediaServer 同源（替换 `www` 即满足）；没有实现“前端部署在别处、远程连接另一个 MediaServer”的跨域代理模式。
- **页面覆盖范围**：控制台聚焦直播预览、拉流代理、录像、会话与日常配置；FFmpeg 拉流管理、RTP Server、推流转推代理、ONVIF 搜索等较少用的 API 没有单独做图形页面，仍可通过 `/swagger/` 或直接调用 `/index/api/` 使用。
- **Swagger 文档**：`www/swagger/` 沿用原发布包内的文件，可能不包含 ZLMediaKit 后续新增的每个 API。
- **录像直接下载**：默认 `api.downloadRoot` 不包含 `mp4_root`，页面采用 `loadMP4File` 临时加载为流预览，而不是直链下载；如需直接下载请自行调整 `config.ini` 的 `api.downloadRoot` 并评估安全边界。
- **浏览器验证**：主要在 Chrome 上做了逐项测试；其他现代浏览器使用标准 API，但未做同样的覆盖验证。
- **不支持的播放方式**：没有集成 WASM 软解码播放器；G.711 音频的 MSE 播放、H.265 在无硬件解码设备上的播放都需要换方案或转码，参见上文编码兼容性章节。

## 目录结构

```text
ZLMediaKit-WebUI/
├─ README.md
├─ LICENSE                        # 本控制台前端代码的 MIT 许可证
├─ preview/                       # 截图预览（无需复制到 www）
├─ licenses/                      # ZLMediaKit、hls.js、flv.js 等第三方许可证
└─ www/                           # ★ 用这个目录替换发布包中的 www
   ├─ index.html                  # 控制台入口
   ├─ assets/
   │  ├─ css/app.css
   │  ├─ img/favicon.svg
   │  ├─ js/
   │  │  ├─ app.js                # 路由、登录、主题、自动刷新
   │  │  ├─ api.js                # ZLMediaKit HTTP API 封装
   │  │  ├─ player.js             # WebRTC / HLS / FLV 播放器
   │  │  ├─ codec-support.js      # 编码与浏览器能力探测
   │  │  ├─ proxy-dialog.js       # 添加拉流对话框
   │  │  ├─ schema.js             # 配置字段中文说明与输入类型
   │  │  ├─ ui.js / icons.js / utils.js / urls.js
   │  │  └─ pages/                # 各页面模块
   │  └─ vendor/
   │     ├─ hls.min.js            # hls.js 1.7.5
   │     ├─ flv.min.js            # flv.js 1.6.2
   │     └─ ZLMRTCClient.js       # 来自 ZLMediaKit 发布包
   ├─ webassist/index.html        # 旧路径跳转
   ├─ webrtc/index.html           # 旧路径跳转
   ├─ readme/index.html           # 旧路径跳转
   ├─ swagger/                    # 原有 Swagger 文档
   ├─ logo.png / logo.ico         # 原有默认截图与站点图标
   └─ ZLMRTCClient.js             # 原有根路径客户端兼容保留
```

## 技术实现

- 纯 HTML + CSS + 原生 ES Modules；没有构建步骤，也没有 Node.js 运行时依赖。
- 不修改 ZLMediaKit 源码或二进制；全部管理操作通过同源 `/index/api/` 完成。
- 播放器库按需加载；页面只加载当前需要的资源。
- 图标为内联 SVG；页面不依赖外部字体、CDN、统计脚本或图片服务。
- 状态来自 MediaServer 的实时 API；列表页每 5 秒自动刷新，配置页不会自动覆盖未保存修改。
- 所有动态文本在插入 HTML 前都经过转义；表单参数经过校验。
- 配置中心在浏览器端维护 `original` / `working` 两份数据，只提交发生变化的字段。
- 进入播放器前进行编码兼容性分析，不支持当前流的协议不会创建播放实例。

### 第三方组件

| 组件 | 版本 | 许可证 | 说明 |
| --- | --- | --- | --- |
| ZLMediaKit | `a76407e` | MIT | 服务端；本控制台通过其 HTTP API 工作 |
| hls.js | 1.7.5 | Apache-2.0 | HLS 播放 |
| flv.js | 1.6.2 | Apache-2.0 | HTTP-FLV 播放 |
| ZLMRTCClient | 1.1.2 | 随 ZLMediaKit 发布包 | WebRTC 播放 |
| Swagger UI | 随原发布包 | Apache-2.0 | 接口文档静态资源 |

`licenses/` 中附有 ZLMediaKit、hls.js、flv.js 的许可证文本；ZLMRTCClient 来自 ZLMediaKit 发布包，Swagger UI 的许可证见其项目主页或原发布包。

## 更新日志

### 2.1.0

- 新增浏览器编码兼容性探测（MSE / WebRTC / 媒体轨道编码）。
- H.265 或 G.711/PCMA/PCMU 流不再尝试 `flv.js`，HTTP-FLV 标签置灰并显示原因，避免 `CodecUnsupported` 错误刷屏。
- H.265 + G.711 流优先回退 WebRTC；无 HEVC 解码能力时显示明确指引。
- HLS 在浏览器不支持 HEVC MSE 时自动禁用；HLS 无法携带 G.711 音频时给出提示。
- 修复协议切换时 `play()` 请求被新的加载操作打断导致的误报。
- 录像回放先读取轨道编码，H.265 + G.711 录像同样自动禁用 FLV。
- 播放器内显示编码兼容提示与当前协议说明。
- 更新预览图与文档。

### 2.0.0

- 首个版本：概览、直播流、多协议播放器、拉流代理、录像回放、会话连接、配置中心、系统信息。
- 支持深浅主题、移动端布局、自动刷新、API 密钥登录与配置中心密钥轮换。
- 旧路径 `/webassist/`、`/webrtc/`、`/readme/` 自动跳转；保留 `/swagger/`。

## 许可证与致谢

- 本控制台前端代码（`www/assets/js`、`www/assets/css`、`www/index.html` 等，不含第三方资产）采用 **MIT License**，见 [LICENSE](LICENSE)。
- ZLMediaKit 采用 MIT License；hls.js、flv.js、Swagger UI 等第三方组件遵循各自许可证，详见 [licenses/](licenses/ZLMediaKit-LICENSE.txt)。
- 感谢 ZLMediaKit、hls.js、flv.js、ZLMRTCClient 及所有开源贡献者。

---

如果这个控制台对你的项目有帮助，欢迎在遵守各自许可证的前提下使用、修改和分发。遇到问题时，请优先检查浏览器控制台、MediaServer 日志以及 `config.ini` 中的编码/端口相关配置。
