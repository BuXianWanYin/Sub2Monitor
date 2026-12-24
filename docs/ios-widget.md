# iPhone / iPad 主屏幕小组件与实时活动

主程序支持 iOS / iPadOS 15 及以上；本项目的小组件和实时活动共用同一个扩展，需要 **17 及以上**。15、16 上只运行主程序。实时活动使用主程序采样；桌面组件可以单独授权后手动刷新。

## 刷新和实时活动

1. 在主程序中退出演示，登录并启用站点。进入 **设置 → 桌面小组件与实时活动**，点「立即刷新」。已在更新的站点不会重复发起同一轮请求。
2. **桌面原地刷新**：在该页进入「桌面原地刷新授权」，为需要的站点单独配置受限只读 Key（最多五个）。点小组件刷新按钮，由 WidgetKit 执行，不打开主程序。无独立授权时只读取最近快照。锁屏实时活动仍使用主程序数据。主程序的管理员登录不会交给小组件。独立只读授权仅由本设备共享钥匙串保管，可在同一页面撤销。全站只在所有站点同轮成功时更新合计，避免把未刷新站点算作 0。
3. 在同一设置页点「开启实时活动」，并允许系统显示。锁屏显示全站在线数、并发、可用数和趋势；支持灵动岛的 iPhone 另有紧凑和展开视图。**锁屏可能被他人看到**，活动里不含站名、地址、消费、Token 用量或凭据。要移除活动，点「结束实时活动」。系统关闭权限、用户移除或超时后，程序不会自行重启活动。
4. 采样为空时活动显示「待同步」，超过 3 分钟时按系统的过期标志隐藏读数。主程序挂起后不会持续联网；本版本只使用本地 ActivityKit，不申请推送令牌或后台常驻。根据 [Apple 的实时活动说明](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities)，单次活动通常最多运行 8 小时，结束后系统可能再保留锁屏卡片最多 4 小时。实际展示位置、时长和更新时机由系统决定。

## 添加和编辑

1. 安装包含扩展、已正确签名的应用。先打开 Sub2Monitor，等至少一个已启用的站点产生有效数据。
2. 长按主屏幕空白处，点「编辑 → 添加小组件」（部分系统显示「+」），搜索 **Sub2Monitor**。选择小、中、大号，支持的 iPad 另有超大号。小号显示并发与趋势，中号可选全站简表或单站详情，大号显示分站卡片。iPad 超大号浅色左侧汇总、深色分列。全站最多列出前三站，汇总不限于这三站。
3. 长按已放置的小组件，选「编辑小组件」。在「监控范围」选全站或具体站点。可同时添加多个实例，各自选择不同站点。可选列表最多 64 站；全站汇总不按这个上限截断。
4. 每个实例默认开启「显示消费金额」，可分别关闭。需要显示时，主程序也须允许显示消费并取得有效账单，所有尺寸都支持按实例隐藏或显示。主程序隐藏金额后，新快照不再包含消费数值。金额包括今日和累计消费，小号使用缩略金额。中号选单站可查看 RPM、TPM、CPU、RAM、SLA、TTFT 和今日 Token。共享快照中可能含有站点简称，请勿将敏感信息用作站名。

「待同步」时请解锁并在主程序内刷新。「站点不可用」时请检查站点或重新编辑监控范围，组件不会自行切换到别的站点。各站按各自的采样时间计算，满 3 分钟后隐藏消费数值，不会因其他站点刷新而延长有效期。北京时间跨日后，上一天的消费和今日 Token 暂不显示，直到有新样本。WidgetKit 控制实际刷新时间，状态切换和清空都可能延迟，不能作为实时告警。

## 签名与安装

CI 导出的 **unsigned.ipa 不含真机签名**。包内存在 `Payload/App.app/PlugIns/MonitorWidget.appex` 只说明打包时包含扩展。

- **免费 Apple 账户 / Personal Team**：可以先用 Xcode 在自己的设备开发测试。[Apple iOS 能力表](https://developer.apple.com/help/account/reference/supported-capabilities-ios/) 在免费的 Apple Developer 列中列有 App Groups 和 Data Protection；以 Xcode 为两个 target 实际生成的描述文件和设备签名为准。[免费账户限制](https://developer.apple.com/support/compare-memberships/) 包括最多 10 个 App ID、3 台设备、每台最多 3 个应用，描述文件签发 7 天后到期，需重新构建安装。主程序和扩展使用不同的 App ID。免费团队不支持 TestFlight 或 App Store 分发。
- **Sideloadly**：[官网](https://sideloadly.io/) 说明免费账户可重签，签名有效期 7 天，也有移除扩展的选项。需要小组件时应保留 MonitorWidget；工具能安装主程序并不意味着它能为扩展签名并让两个目标保留同名 App Group。重签若更换组名而源码仍指向原组，也会失去共享能力。
- **如何判断**：扩展被移除时，小组件和实时活动都不可用。若保留了有效扩展，但主程序或扩展缺少同一共享组，主屏卡片可能显示「共享空间不可用」或「待同步」；此时可单独尝试开启实时活动，它直接接收全站汇总，不读取共享文件。设置页仅检测扩展文件、系统开关及主程序能否取得共享容器，不能替代真机签名检查。主程序仍可正常监控。

推荐在有相应能力的 Apple 开发团队下，由项目所有者在 Mac 上配置两个 target：

| Target | Bundle Identifier | App Group | 其他要求 |
| --- | --- | --- | --- |
| App | `app.sub2monitor.mobile` | `group.app.sub2monitor.mobile` | iOS 15+ |
| MonitorWidget | `app.sub2monitor.mobile.MonitorWidget` | `group.app.sub2monitor.mobile` | iOS 17+，Data Protection → Complete Protection |

1. 使用 Node 24、Xcode 26。在仓库根目录运行 `npm ci`、`npm test`、`npm run sync`、`npm run check:mobile`、`npm run open:ios`，等待 Swift Package Manager 解析完毕。
2. 在 Apple Developer 注册两个可用的显式 App ID 和同一个 App Group。扩展 ID 须以主程序 ID 加句点开头。在 Xcode「Signing & Capabilities」中为两个 target 选同一 Team，并让各自的描述文件都包含该组，扩展另需完全保护。若使用自有标识符，同步调整工程、两个 `.entitlements`、`Shared/WidgetData.swift` 中的组名及 CI 标识符检查；改应用 ID 另见 [移动端说明](mobile.md)。更换 Team 或标识符可能导致原 Keychain 数据不可访问。
3. 选 **App** scheme 和目标设备运行；已加入 Apple Developer Program 的团队可用 Product → Archive 与 TestFlight 分发测试。不要在仓库内存放私钥或签名材料。若组件缺失，优先核对最终签名产物。

对已签名的真机归档，可在 Mac 上检查嵌入和权限：

```sh
app="/path/to/App.xcarchive/Products/Applications/App.app"
ext="$app/PlugIns/MonitorWidget.appex"
test -x "$ext/MonitorWidget" && codesign --verify --deep --strict "$app"
codesign -d --entitlements - "$app"
codesign -d --entitlements - "$ext"
```

检查两份输出中 `com.apple.security.application-groups` 的组名相同，并确认扩展的 `com.apple.developer.default-data-protection` 为 `NSFileProtectionComplete`。

## 数据与验证

- 主程序通过本地 Capacitor 插件 `Sub2HomeWidget.publish` 提交快照。原生层按 `WidgetData` 校验、重新编码，以完全文件保护和原子替换写入共享组的 `widget-v1.json` 并排除备份。共享组不包含 API Key、授权会话、站点地址、原始响应或完整配置。扩展不链接 Capacitor 或凭据存储插件。
- 普通更新合并为每分钟最多一次 WidgetKit 时间线请求。桌面刷新使用 AppIntent；实时活动仍使用固定的 `sub2monitor://refresh`；详情只接受 `sub2monitor://site/<32 位小写十六进制站点 ID>`，不包含站点地址、名称或授权，不接受其他参数。详情只定位当前可访问的已启用站点，不修改配置。点击后 30 秒内的首份有效快照可提前请求刷新，连续手动请求按 15 秒合并。移除站点、隐藏金额或清空快照时可立即请求刷新；空对象 `{}` 用于删除文件。文件保护和视图隐私标记不等于系统已立即清除旧的渲染缓存。
- `startLive`、`stopLive` 和 `liveStatus` 返回运行状态、系统可用性与共享容器状态。活动使用独立的只读汇总投影，普通更新按 15 秒合并，空包或无效数据立即请求清空读数。过期时间从采样时刻算起，重新展示不会延长有效期。上述时间是应用侧提交控制，并非系统保证的显示频率。
- 在 Apple Silicon Mac 上完成同步后，执行 `BITRISE_DEPLOY_DIR="$PWD/out" bash ci/bitrise-ios.sh`，再执行 `BITRISE_DEPLOY_DIR="$PWD/out" bash ci/bitrise-ipa.sh`。前者测试共享模型并验证模拟器嵌入、启动和仪表盘；后者在打包前、重新解压后各校验一次真机架构、扩展类型和版本。脚本核对源权限配置，不证明真机签名生效。
- 真机验收：在 iPhone 和 iPad 分别添加各尺寸、并列两个不同站点实例；检查浅色/深色、金额开关、锁屏再解锁、数据过期、删除站点和退出后的显示。分别在主程序未运行、已打开、后台挂起时点单站曲线，确认能打开站点详情。另点刷新按钮，确认配置授权后可以在桌面更新采样时间，未配置时只重读快照。开启活动后检查锁屏和支持的灵动岛不显示站名或金额，等待三分钟过期、刷新、结束；再检查系统关闭授权、移除活动和没有共享组时的表现。另确认 15/16 上主程序仍可启动。以上设备体验需要实际安装验证。

## 灵动岛与 iPad 锁屏

在 **设置 → 桌面小组件与实时活动 → 开启实时活动** 启用。支持灵动岛的 iPhone 在紧凑状态显示趋势与并发，展开可查看在线数、可用账号、更新时间和趋势，最小状态显示状态图标。iPad 锁屏按实际可用宽度使用单行或双行。没有有效新样本时显示待同步或过期提示；不展示账号、密钥、费用或站点名称。实时活动是快照展示，不等于后台持续采集。

## 分组快照

在应用内保存分组后，重新采样一次再看主屏。全站图表使用前端负载，费用只加计费前端，共享号池按站点 ID 去重。单站仍使用自身数据；非计费站点不显示费用。独立刷新最多授权 5 站，每轮最多 3 站并发，未成功的全站刷新不会用不完整数据重算合计。主屏组件不是展开式主面板，显示数量仍受尺寸限制。
