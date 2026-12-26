<div align="center">
  <img src="assets/icon.png" width="72" height="72" alt="">
  <h1>Sub2Monitor</h1>
  <p><strong>在一个面板上对比多个 Sub2API 站点的负载、延迟、费用和告警。</strong></p>
  <p>Windows · macOS · Android · iPhone · iPad</p>
  <p>
    <a href="#下载与安装"><strong>下载安装包</strong></a> &nbsp;·&nbsp;
    <a href="#快速开始">快速开始</a> &nbsp;·&nbsp;
    <a href="#站点与号池">站点与号池</a> &nbsp;·&nbsp;
    <a href="#告警与费用">告警与费用</a> &nbsp;·&nbsp;
    <a href="#桌面挂件与手机小组件">挂件与小组件</a>
  </p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.png">
    <img src="docs/images/dashboard-light.png" width="960" alt="横屏演示：前端青岚下展开云汐和星野两个号池，右侧为告警记录">
  </picture>
  <p><sub>界面预览 · 演示数据 · <a href="docs/images/dashboard-light.png">浅色预览</a> / <a href="docs/images/dashboard-dark.png">深色预览</a></sub></p>
</div>

Sub2Monitor 通过 HTTPS 直连 [Sub2API](https://github.com/Wei-Shaw/sub2api) 管理接口，不需要 SSH、数据库权限或单独的采集服务。分组、告警和费用折算都在本机处理，不改变服务端调度或扣费。

**第一次使用？** 打开应用，点 **查看演示**，再点「青岚」旁的 **展开 2 个号池**。两张卡片会直接出现在下方，不会跳转页面。演示不需要登录，也不会连接真实站点。

## 下载与安装

[**v1.3.26 · 移动端 Build 48**](https://github.com/BuXianWanYin/Sub2Monitor/releases/tag/v1.3.26)　[版本记录](https://github.com/BuXianWanYin/Sub2Monitor/releases)　[SHA-256 校验清单](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.26/SHA256SUMS)

| 系统 | 安装包 | 安装前须知 |
| --- | --- | --- |
| Windows x64 | [便携版 EXE](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.26/Sub2Monitor-1.3.26-win-x64.exe) | 直接运行，无需安装。未做代码签名。 |
| macOS · Apple 芯片 | [ARM64 DMG](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.26/Sub2Monitor-1.3.26-mac-arm64.dmg) | 适用于 M 系列。仅本地签名，未经 Apple 公证。 |
| macOS · Intel | [x64 DMG](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.26/Sub2Monitor-1.3.26-mac-x64.dmg) | 在「关于本机」中确认处理器。仅本地签名，未经 Apple 公证。 |
| Android 7.0+ | [正式签名 APK](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.26/Sub2Monitor-1.3.26-android-release.apk) | 已在 Android 16 模拟器验证从 v1.3.19 正式版覆盖升级。调试版签名不同。 |
| iPhone / iPad · 系统 15+ | [真机 IPA](https://github.com/BuXianWanYin/Sub2Monitor/releases/download/v1.3.26/Sub2Monitor-1.3.26-ios-arm64-unsigned.ipa) | **未签名，不能直接安装。** 小组件需系统 17+，请按[签名与安装指南](docs/ios-widget.md#签名与安装)保留扩展和共享权限。 |

<details>
<summary>如何校验下载文件？</summary>

从同一版本的发布页下载与安装包同名的 <code>.sha256</code> 文件，在下载目录执行对应命令。校验不通过时，请勿运行安装包。

**Windows · PowerShell**

```powershell
$file = 'Sub2Monitor-1.3.26-win-x64.exe'
$expected = ((Get-Content "$file.sha256" -Raw).Trim() -split '\s+')[0]
if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $expected) {
    throw 'SHA-256 不匹配'
}
'校验通过'
```

**macOS · 终端**（以 Apple 芯片为例）

```sh
shasum -a 256 -c Sub2Monitor-1.3.26-mac-arm64.dmg.sha256
```

</details>

## 1.3.26 更新重点

| 使用场景 | 变化 |
| --- | --- |
| 多站点常驻 | 重用数值格式和号池明细。即使总数不变，各池分配改变时，明细也会更新。 |
| 告警与布局 | 从统计或详情返回时恢复原筛选与滚动位置，不再保留旧列表。切换布局或清空筛选结果时，释放已移除的卡片。 |
| 桌面通知与挂件 | Windows、macOS 更早释放隐藏的通知窗口，不缩短阅读时间。永久移除站点时一并清理其独立挂件位置，暂停不会抹掉位置。 |
| 手机与平板 | Android 优化桌面小组件重绘；iPhone、iPad 复用小组件与实时活动的数字格式和分组汇总结果。 |

以上优化不降低采样频率。桌面端、前台应用与系统小组件的刷新机制不同，详见[挂件与小组件](#桌面挂件与手机小组件)。

## 快速开始

1. **添加站点**：点右上角 **＋**，填写名称和 HTTPS 根地址，例如 <code>https://monitor.example.org</code>，不带登录页或 API 路径。
2. **选择登录方式**：填写受限管理 Key，或用管理员账号登录并按提示完成两步验证。需要下次自动恢复时，勾选「记住登录」。
3. **测试连接 → 保存站点**：返回主面板，先看在线数量和采样时间。首次采样只有一个点，收到后续样本后会连成趋势线。
4. **调整容量提醒**：在 **站点管理 → 站点列表 → 编辑** 中设置单号并发。默认每号 20 并发；例如单站并发 401，最低需要 ⌈401 ÷ 20⌉ = 21 个账号。保存后按新值计算，无需重启。

### 选择权限

| 需要查看 | 受限管理 Key 权限 |
| --- | --- |
| 并发、可用账号、运维概览 | `ops.read` |
| 消费、Token、RPM、TPM | `dashboard.read` |
| 上游错误明细、报错账号名和额外错误码计数 | 按需增加 `ops.errors.read` |

受限管理 Key 通常以 `adm_sc_` 开头，不能用模型调用 Key 代替。站点需开启运维监控并支持相应接口。管理员账号本身可能有写权限，分发给同事时请使用各自的受限授权。

## 站点与号池

**前端**接收请求，**号池**提供可用账号，**独立站点**单独显示。没有配置前端时，面板按普通站点汇总。

<p align="center">
  <img src="docs/images/station-list.png" width="30%" alt="站点列表：查看站点角色，编辑或暂停监听">
  <img src="docs/images/pool-assignment.png" width="30%" alt="号池归属：云汐和星野均归属青岚">
  <img src="docs/images/inline-pools.png" width="30%" alt="原位展开：青岚下方显示两个完整的号池趋势卡片">
</p>
<p align="center"><sub>站点列表 · 号池归属 · 原位展开（模拟数据）</sub></p>

### 示例：两个前端，三个后端号池

假设 S2 使用 P1、P2、P3 提供的账号，S4 只用自己的账号，费用只统计 S2 和 S4。打开 **站点管理**：

| 页签 | 操作 |
| --- | --- |
| 站点列表 | 确认五个站点都在监听。需要排序时点「调整顺序」。 |
| 号池归属 | 在「修改站点角色」中将 S2、S4 设为前端，P1、P2、P3 设为后端号池。把三个号池都分配给 S2；只给 S4 开启「计入自有号池」，再点「保存归属」。 |
| 计费范围 | 勾选 S2、S4，核对今日和累计消费后点「保存计费范围」。 |

如果五个站点的名称与示例一致，可以在「号池归属」直接套用模板。**归属和计费范围分别保存**，更改归属后请单独核对计费站点。

- **展开与收起**：在「前端分组」布局中点 S2，顺序变为 **S2 → P1 → P2 → P3 → S4**。再点 S2 收起。S4 没有关联后端，不显示展开按钮。点「···」查看站点详情。
- **暂停与恢复**：收起卡片不影响采样。点「暂停」才会隐藏该站，并将它移出汇总和告警。误点可撤销，也可在站点列表恢复。暂停前端不会自动暂停后端。
- **拖动分隔条**：上拉告警区时，趋势图随卡片缩小；下拉恢复。空间不足时滚动卡片区查看其余站点。宽屏可在「布局与筛选」启用右侧告警。

分组按设备保存。一个号池可关联多个前端，同一个号池在全站只计一次。

**如何核对汇总？** 假设两个前端分别有 228、202 并发，每号 20 并发。全站并发为 430，最低账号为 12 + 11 = 23。P1、P2、P3 承接的是前端已统计的请求，不再叠加其并发、RPM、TPM、最低账号和错误码。开启「计入自有号池」只改变可用账号数。前后端告警记录均保留。[查看统计口径](docs/monitoring.md#前端分组与共享号池)

## 告警与费用

**查报错**：点卡片上的错误码筛选本站告警。需要对比多站时，打开 **设置 → 告警记录**，按站点、时段和错误码筛选。明细包含账号时，可复制带后缀的完整名称。

| 要看什么 | 在哪里设置 |
| --- | --- |
| 卡片和挂件显示哪些错误码 | 设置 → 错误码设置 → 卡片常显，可选 1–12 个，例如 429、529、502、503 |
| 哪些错误进入列表或触发桌面通知 | 「告警列表」与「弹窗提醒」分开选择。提醒间隔由桌面端「弹窗通知」控制 |
| 多少次报错才标红 | 「标红阈值」按错误码设置，留空不按次数标红 |
| 统计多长时间 | 趋势和卡片计数可选 5、15、30 或 60 分钟；SLA 和首字延迟（TTFT）固定看近 5 分钟 |

**核对费用**：「计费范围」决定算哪些前端，「费用折算」决定某个服务端分组怎么算。例如该组实扣 100 美元，系数为 0.22，本机就显示 22 美元，其他组不变。系数乘的是实扣金额，不是原价，也不再乘一次后台倍率。

点底栏 **账单明细** 查看各站金额和取数时间。账单与并发可能在不同时间返回；「≈」表示暂用上次完整账单。[查看折算示例与数据时效](docs/monitoring.md#分组费用折算)

## 桌面挂件与手机小组件

| 平台 | 添加方式 | 刷新行为 |
| --- | --- | --- |
| [Windows / macOS](docs/widget.md) | 设置 → 桌面挂件 | 总览与独立站点窗口可以同时开启。Mac 还可在设置中打开「顶部悬浮胶囊」。收起主窗口后仍按原间隔采样。 |
| [Android](docs/android-widget.md) | 长按桌面 → 小组件 → Sub2Monitor | 配置独立只读授权后，点刷新箭头可留在桌面采样，无需开启高频刷新。可选 10、30 或 60 秒后台采样。 |
| [iPhone / iPad](docs/ios-widget.md) | 长按主屏幕 → 添加小组件 → Sub2Monitor | 配置独立只读授权后，可在主屏点击刷新。未配置时只重读最近快照。支持的 iPhone 提供灵动岛，iPad 提供自适应锁屏实时活动。 |

**桌面原地刷新**：Android 进入「设置 → 桌面小组件」，iPhone / iPad 进入「设置 → 小组件与实时活动」，再选择「原地刷新授权」。这个授权与主程序登录分开。点组件上的刷新箭头取数，点站点卡片看详情。

每个组件都可以单独选择站点、隐藏费用。主面板关闭金额显示后，所有组件的新快照都不含消费数值。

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

全站错误码只统计在线前端；号池卡片显示本池数据，告警列表同时保留前后端明细。卡片按趋势窗口统计，告警列表默认查看最近一小时，可另选更短时段。请先检查筛选条件和 `ops.errors.read`。如果上游只返回汇总，客户端不会猜测账号名。[了解统计范围与限制](docs/monitoring.md#错误码与告警)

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
