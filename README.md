# Spotify 原文与简体中文 · Nextin 实验版

本项目尝试在 Spotify 已返回的每行歌词下添加简体中文。原有时间轴保留。它不获取音频，不补全缺失的歌词，也不会在翻译菜单里新增语言。已用模拟数据测试 JSON 和 Protobuf，尚未在 Nextin 和 Spotify 真机组合上验证。

想采用有社区实测记录的方案，可查看 [DualSubs 的 Spotify 安装说明](https://dualsubs.github.io/guide/spotify.html) 和 [Surge 历史测试记录](https://github.com/orgs/DualSubs/discussions/1)。本项目独立于 DualSubs，两者请勿同时启用。

## 使用前先了解数据流向

- Nextin 会在本机解密配置所列四个 Spotify 域名的 HTTPS 流量，涉及这些域名上的其他请求。只在自己管理的设备上使用自己生成并信任的证书。请先检查[配置](spotify.conf)和[脚本](lyrics.js)。
- 脚本把待译文字放在 HTTPS 请求的查询参数中发给 Google 翻译。它不转发 Spotify 的账号凭据、请求头或原始链接。能查看完整网址的日志可能包含文字。非官方翻译接口可能限流或变动。
- 配置从 GitHub 下载固定版本的脚本。脚本仅尝试在本机保存最近一次处理状态和 UTC 时间，不在该存储中写入歌词。

## 导入

1. 停用旧版 Spotify 重写和临时拦截测试分组，选择「规则」模式。确认 Nextin 的「HTTPS 重写」已启用，且本机 CA 显示「已信任」。
2. 在「设置 → HTTPS 重写 → 导入重写规则」的 URL 栏填入下方地址，点「读取 URL」再点「导入」。新分组应有 2 条脚本和 4 个域名。重新连接代理。

   ```text
   https://raw.githubusercontent.com/Fuyip/spotify-nextin-lyrics/main/spotify.conf
   ```

3. 在 Safari 打开[本地自测页](https://guc3-spclient.spotify.com/nextin-lyrics-status)。只有请求脚本生效时才会生成这个页面。自测向 Google 发送固定短语 `Open file`。应看到「脚本执行」与「翻译服务」均为 `OK`。
4. 重启 Spotify，打开一首此前未查看歌词的外语歌，保持 Spotify 自带的「翻译」关闭。直接查看歌词正文，然后刷新自测页，比对最近请求的时间和状态。
5. 如需恢复，停用此分组并重连代理，重启 Spotify。不再使用本机 HTTPS 重写时，可关闭该功能并移除专用证书。

## 如何看结果

| 结果 | 含义 |
| --- | --- |
| 404、空白或没有 Nextin lyrics 1 | 无法确认自测脚本执行。检查分组启用状态和脚本下载。 |
| NO_EVENT 或时间没变 | 没有读到新的歌词事件。可能涉及缓存、接口或域名变化、脚本未执行或存储未共享。 |
| NO_STORAGE | 无法读取状态存储。 |
| NO_HTTP、HTTP_API | 脚本运行环境的网络接口不可用或调用失败。 |
| NETWORK、HTTP_429、TIMEOUT | 翻译请求失败、被限流或处理超时。 |
| HIT、TRANSLATING | 已进入歌词脚本，尚未记录处理完成。 |
| BODY、DECODE、ENCODE | 正文不可用或格式处理失败。 |
| LINE_COUNT、RESPONSE、NO_ZH | 译文行数不匹配、响应无法解析或没有可用中文。 |
| PARTIAL、BILINGUAL | 脚本已生成部分或完整的修改响应。实际能否显示两行取决于客户端。 |

排查时只需提供自测页的状态和时间。请勿公开证书、完整请求、账号信息或歌词内容。
