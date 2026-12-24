<div align="center">
  <img src="assets/icon.png" width="72" height="72" alt="">
  <h1>Sub2Monitor</h1>
  <p><strong>一个面板，查看多个 Sub2API 站点的负载、响应、费用与告警。</strong></p>
  <p>Windows · macOS · Android · iOS · iPadOS</p>
  <p>
    <a href="https://github.com/BuXianWanYin/Sub2Monitor/releases/latest"><strong>下载最新版</strong></a> &nbsp;·&nbsp;
    <a href="#快速开始">快速开始</a> &nbsp;·&nbsp;
    <a href="docs/monitoring.md">指标与告警</a> &nbsp;·&nbsp;
    <a href="#开发与构建">从源码构建</a>
  </p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png">
    <img src="docs/images/dashboard-light.png" width="960" alt="Sub2Monitor 演示面板：顶部汇总并发、容量和费用，左侧对比三个站点的趋势，右侧按时间列出告警">
  </picture>
  <p><sub>v1.3.19 · 内置演示数据 · <a href="docs/images/dashboard-light.png">浅色预览</a> / <a href="docs/images/dashboard-dark.png">深色预览</a></sub></p>
</div>

Sub2Monitor 通过 HTTPS 直连 [Sub2API](https://github.com/Wei-Shaw/sub2api) 管理接口。无需部署采集服务，也不需要 SSH 或数据库权限。客户端只读取监控数据，不修改站点调度或服务端账单。

- **对比站点负载**：在同一时间范围内查看并发趋势、RPM、TPM、CPU 和内存，结合最近 5 分钟的 SLA 与首字延迟判断响应是否变慢。
- **定位异常**：点击站点卡片上的错误码，直接筛选该站记录。上游返回明细时，可复制含后缀的完整账号名。
- **核对用量与费用**：展开汇总卡查看今日消费、累计消费和 Token 用量。支持按分组折算，也可以单独隐藏金额。

## 下载与安装

[**v1.3.19 · 移动端 Build 41**](https://github.com/BuXianWanYin/Sub2Monitor/releases/tag/v1.3.19)　[版本记录](https://github.com/BuXianWanYin/Sub2Monitor/releases)　[SHA-256 校验清单](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.19/SHA256SUMS)

| 系统 | 安装包 | 安装前须知 |
| --- | --- | --- |
| Windows x64 | [便携版 EXE](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.19/Sub2Monitor-1.3.19-win-x64.exe) | 直接运行，无需安装。未做代码签名。 |
| macOS · Apple 芯片 | [ARM64 DMG](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.19/Sub2Monitor-1.3.19-mac-arm64.dmg) | 适用于 M 系列。仅本地签名，未经 Apple 公证。 |
| macOS · Intel | [x64 DMG](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.19/Sub2Monitor-1.3.19-mac-x64.dmg) | 在「关于本机」中确认处理器。仅本地签名，未经 Apple 公证。 |
| Android 7.0+ | [正式签名 APK](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.19/Sub2Monitor-1.3.19-android-release.apk) | 可覆盖升级同签名的正式版。旧调试版签名不同，请先备份配置。 |
| iPhone / iPad · 系统 15+ | [真机 IPA](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.19/Sub2Monitor-1.3.19-ios-arm64-unsigned.ipa) | **未签名，不能直接安装。** 小组件需系统 17+，请按[签名与安装指南](docs/ios-widget.md#签名与安装)保留扩展和共享权限。 |

<details>
<summary>如何校验下载文件？</summary>

从同一版本的发布页下载与安装包同名的 <code>.sha256</code> 文件，在下载目录执行对应命令。校验不通过时，请勿运行安装包。

**Windows · PowerShell**

```powershell
$file = 'Sub2Monitor-1.3.19-win-x64.exe'
$expected = ((Get-Content "$file.sha256" -Raw).Trim() -split '\s+')[0]
if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $expected) {
    throw 'SHA-256 不匹配'
}
'校验通过'
```

**macOS · 终端**（以 Apple 芯片为例）

```sh
shasum -a 256 -c Sub2Monitor-1.3.19-mac-arm64.dmg.sha256
```

</details>

## 快速开始

想先试用？首次启动时点 **查看演示**。演示不需要账号，也不会连接真实站点。

1. **添加站点**：点击右上角的 **＋**，填写名称和 HTTPS 根地址，例如 `https://monitor.example.org`。无需填写登录页路径或 API 路径。
2. **选择认证方式**：推荐为每台设备单独签发受限管理 Key。也可用管理员账号登录，按站点要求完成两步验证。
3. **测试并保存**：点击 **测试连接 → 保存站点**。看到站点显示「已连接」后，核对采样时间；连续采样后会出现趋势线。
4. **设置容量提醒**：在 **站点管理 → 编辑** 中填写单号并发。默认每号 20 并发，单站 401 并发时需要 21 个可用账号。这个值只影响本地提醒。

### 选择权限

| 需要查看 | 受限管理 Key 权限 |
| --- | --- |
| 并发、可用账号、运维概览 | `ops.read` |
| 消费、Token、RPM、TPM | `dashboard.read` |
| 上游错误明细、报错账号名和额外错误码计数 | 按需增加 `ops.errors.read` |

受限管理 Key 通常以 `adm_sc_` 开头，不能用模型调用 Key 代替。站点需开启运维监控并支持相应接口。管理员账号本身可能有写权限，分发给同事时请使用各自的受限授权。

## 前端与号池分组

打开 **站点管理**，按任务选择页签：

| 页签 | 可以做什么 |
| --- | --- |
| 站点列表 | 添加、编辑、暂停或恢复站点。点「调整顺序」后才显示移动按钮。 |
| 号池归属 | 修改站点角色，选择后端所属的一个或多个前端。保存后点前端名称，号池卡片会在原位展开。 |
| 计费范围 | 勾选计费前端，对照今日与累计消费；点「费用折算」中的站点调整系数。 |

没有关联号池的前端不显示展开按钮。再点一次前端名即可收起，右侧「···」仍打开详情。拖动告警分隔条时，趋势图随空间调整；低于最小可读高度后，卡片区可独立滚动。

- **折叠** 仅影响显示；**暂停** 才会停止对应站点采样、汇总和告警。
- 启用分组后，流量取前端，费用只看勾选的计费前端，容量按关联站点去重。仅在前端自报的可用量不含后端库存时启用「计入自有号池」。
- 分组保存在当前设备。已有五个同名站点时可选用 S2 → P1、P2、P3，S4 → 自有号池的模板，确认后点「保存归属」。不需要跨设备复制授权。[查看统计口径](docs/monitoring.md#前端分组与共享号池)

## 桌面挂件与手机小组件

| 平台 | 添加方式 | 刷新行为 |
| --- | --- | --- |
| [Windows / macOS](docs/widget.md) | 设置 → 桌面挂件 | 总览与独立站点窗口可以同时开启。Mac 还可在设置中打开「顶部悬浮胶囊」。收起主窗口后仍按原间隔采样。 |
| [Android](docs/android-widget.md) | 长按桌面 → 小组件 → Sub2Monitor | 配置独立只读授权后，点刷新箭头可留在桌面采样，无需开启高频刷新。可选 10、30 或 60 秒后台采样。 |
| [iPhone / iPad](docs/ios-widget.md) | 长按主屏幕 → 添加小组件 → Sub2Monitor | 配置独立只读授权后，可在主屏点击刷新。未配置时只重读最近快照。支持的 iPhone 提供灵动岛，iPad 提供自适应锁屏实时活动。 |

每个手机小组件可以独立选择全站或单站，也可以隐藏费用。主面板隐藏金额后，新的共享快照不再包含消费数值。

<details>
<summary>查看 Android 大号与超大号小组件</summary>

<p align="center">
  <img src="docs/images/widget-light.png" width="32%" alt="浅色大号小组件，纵向对比三站趋势和费用">
  <img src="docs/images/widget-dark.png" width="62%" alt="深色超大号小组件，分栏展示三站资源、延迟和费用">
</p>

以上为 Android 16 模拟器的测试数据。实际可选尺寸由桌面启动器决定。

</details>

## 常见问题

**为什么汇总只显示部分站点？**

汇总只包含在线站点。离线不会被当成零；若某项数据缺失，该项会显示「—」。暂停监听才会隐藏对应卡片。

**为什么错误码有计数，告警列表却没有对应账号？**

卡片按趋势窗口统计，告警列表读取最近一小时的明细。请先检查筛选条件和 `ops.errors.read`。如果上游只返回汇总，客户端不会猜测账号名。[了解统计范围与限制](docs/monitoring.md#错误码与告警)

**升级会丢失配置吗？**

桌面端请先通过 **设置 → 退出程序** 完全退出，再用同一系统用户启动新版。兼容的本地配置会继续使用；检查更新不会自动安装。不要先卸载或删除应用数据。已过期或被撤销的授权仍需重新登录。

**如何保护敏感数据？**

原生客户端使用系统安全存储。「记住登录」保存授权，不保存管理员密码、2FA 种子或动态码。分享截图前，请隐藏金额并检查告警中的账号名称。不要将密钥、本地配置或真实告警粘贴到公开 Issue。

## 开发与构建

需要 Node.js 22.12+（推荐 24）和 npm。在仓库根目录运行：

```sh
npm ci
npm test
npm run demo
```

| 目标 | 命令 | 文档 |
| --- | --- | --- |
| Windows / macOS | `npm run dist:win` 或 `npm run dist:mac` | [桌面构建与本地存储](docs/desktop.md) |
| Android / iOS | `npm run sync` → `npm run check:mobile` | [原生工程与签名](docs/mobile.md) · [Bitrise](docs/bitrise.md) |
| Web | `npm run web:demo` 或 `npm run build:web` | [部署与访问控制](docs/web.md) |

[监控使用手册](docs/monitoring.md) · [构建工作流](.github/workflows/build.yml) · [反馈问题](https://github.com/BuXianWanYin/Sub2Monitor/issues)
