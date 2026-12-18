# iPhone / iPad 主屏幕小组件

主程序支持 iOS / iPadOS 15 及以上；用 WidgetKit、App Intents 编辑的小组件需要 **17 及以上**。15、16 上只运行主程序。小组件显示上次前台监控结果，不会在后台独立登录或轮询站点。

## 添加和编辑

1. 安装包含扩展、已正确签名的应用。先打开 Sub2Monitor，等至少一个已启用的站点产生有效数据。
2. 长按主屏幕空白处，点「编辑 → 添加小组件」（部分系统显示「+」），搜索 **Sub2Monitor**。选择小、中、大号，支持的 iPad 另有超大号。小号显示并发和可用/最低，中号叠放三站趋势，大号提供全站或单站详情，超大号采用左右分栏；全站布局最多列三行，汇总不限于这三站。
3. 长按已放置的小组件，选「编辑小组件」。在「监控范围」选全站或具体站点。可同时添加多个实例，各自选择不同站点。可选列表最多 64 站；全站汇总不按这个上限截断。
4. 每个实例默认开启「隐藏消费金额」。需要显示时，主程序也须允许显示消费并取得有效账单，所有尺寸都支持按实例隐藏或显示。主程序隐藏金额后，新快照不再包含消费数值。共享快照中可能含有站点简称，请勿将敏感信息用作站名。

「待同步」时请解锁并在主程序内刷新。「站点不可用」时请检查站点或重新编辑监控范围，组件不会自行切换到别的站点。数据超过 3 分钟会按时间线标记旧快照，消费数值失效。WidgetKit 控制实际刷新时间，状态切换和清空都可能延迟，不能作为实时告警。

## 签名与安装

CI 导出的 **unsigned.ipa 不含真机签名**。即使包内存在 `Payload/App.app/PlugIns/MonitorWidget.appex`，也不代表设备上可用。**Sideloadly 免费重签可能移除扩展或 App Groups 权限**，导致主程序能启动但组件不出现在列表中，或出现后一直待同步。缺少扩展、共享组不可用或系统版本过低时，主程序保留正常的监控功能；不会把凭据复制到其他位置。

推荐在有相应能力的 Apple 开发团队下，由项目所有者在 Mac 上配置两个 target：

| Target | Bundle Identifier | App Group | 其他要求 |
| --- | --- | --- | --- |
| App | `app.sub2monitor.mobile` | `group.app.sub2monitor.mobile` | iOS 15+ |
| MonitorWidget | `app.sub2monitor.mobile.MonitorWidget` | `group.app.sub2monitor.mobile` | iOS 17+，Data Protection → Complete Protection |

1. 使用 Node 24、Xcode 26。在仓库根目录运行 `npm ci`、`npm test`、`npm run sync`、`npm run check:mobile`、`npm run open:ios`，等待 Swift Package Manager 解析完毕。
2. 在 Apple Developer 注册两个可用的显式 App ID 和同一个 App Group。扩展 ID 须以主程序 ID 加句点开头。在 Xcode「Signing & Capabilities」中为两个 target 选同一 Team，并让各自的描述文件都包含该组，扩展另需完全保护。若使用自有标识符，同步调整工程、两个 `.entitlements`、`Shared/WidgetData.swift` 中的组名及 CI 标识符检查；改应用 ID 另见 [移动端说明](mobile.md)。更换 Team 或标识符可能导致原 Keychain 数据不可访问。
3. 选 **App** scheme 和目标设备运行；分发测试用 Product → Archive 与 TestFlight。不要在仓库内存放私钥或签名材料。若组件缺失，优先核对最终签名产物，而非改变设备安全设置。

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
- 普通更新合并为每分钟最多一次时间线请求。移除站点、隐藏金额或清空快照时可提前请求刷新；空对象 `{}` 用于删除文件。文件保护和视图隐私标记不等于系统已立即清除旧的渲染缓存。
- 在 Apple Silicon Mac 上完成同步后，执行 `BITRISE_DEPLOY_DIR="$PWD/out" bash ci/bitrise-ios.sh`，再执行 `BITRISE_DEPLOY_DIR="$PWD/out" bash ci/bitrise-ipa.sh`。前者测试共享模型并验证模拟器嵌入、启动和仪表盘；后者在打包前、重新解压后各校验一次真机架构、扩展类型和版本。脚本核对源权限配置，不证明真机签名生效。
- 真机验收：在 iPhone 和 iPad 分别添加各尺寸、并列两个不同站点实例；检查浅色/深色、金额开关、锁屏再解锁、数据过期、删除站点和退出后的显示。另确认 15/16 上主程序仍可启动。以上设备体验需要实际安装验证。
