# Sub2Monitor 移动端

有关桌面小组件，见 [Android](android-widget.md) 和 [iPhone / iPad](ios-widget.md) 各自的配置与限制。

共用 `src/ui` 界面及 `src/core/service.mjs` 的聚合逻辑。原生包装由 Capacitor 8 提供，应用 ID 为 `app.sub2monitor.mobile`。已存在 Android Gradle 工程和 iOS Swift Package Manager 工程，不要重复执行 `cap add`。

## 版本与兼容性

使用最新源码运行 build 与 sync 后，须用 check:mobile 比较原生内嵌资源。勿把旧版 public 目录直接打包。固定的分组用量汇总 GET 的原生连接与读取超时均为 30 秒，其他请求仍为 8.5 秒。慢请求由多轮实时采样共享。iOS 模拟器构建不包含实机签名；用于实体 iPhone 仍需签名和对应分发方式。

## 本地开发与发布

在仓库根目录使用 Node.js 22.12+（建议 24）：

```sh
npm ci
node --test tools/mobile-test.mjs
npm run build
npx cap sync
node tools/mobile-check.mjs
```

Web 代码更新后重新 build 和 sync；仅有 `dist` 不是手机安装包。两个平台都请先用测试站和独立的只读密钥在真机验证。

- **Android**：使用 JDK 21、Android SDK Platform 36、Android Studio。执行 `npx cap open android`，选择已连接设备。或在 `android` 目录执行 `./gradlew :app:assembleDebug`（Windows 用 `.\gradlew.bat :app:assembleDebug`）。调试 APK 在 `android/app/build/outputs/apk/debug/`。正式分发应生成签名版 APK/AAB；不要提交签名材料。设备测试：`./gradlew :app:connectedDebugAndroidTest`。
- **iPhone / iPad**：在安装 Xcode 的 Mac 上执行 `npx cap sync ios`、`npx cap open ios`，等待 Swift Package 依赖解析完成。为 App target 配置签名团队、唯一 Bundle Identifier 和设备，运行后通过 Archive 分发。团队内测试建议用 TestFlight。
- 如果改动应用 ID，请同步 Capacitor、Android namespace、包名、测试断言及 Xcode Bundle Identifier。

## 运行约定

1. `src/mobile/bridge.mjs` 只在 iOS / Android 执行。缺少原生插件直接报错，绝不退回网页明文存储。
2. iOS 使用 Keychain（仅本机解锁态可访问、不启用同步），Android 使用 Keystore 支持的加密存储。Android 应用禁用备份及明文流量；两端均禁用 WebView 调试和桥接日志。
3. 通过固定路径的 CapacitorHttp 访问运维、报表及最新上游错误列表，不跟随重定向。认证包括手动登录、2FA、官方续期和身份确认。
4. 当前为前台监控。切入后台、锁屏、系统省电时不承诺定期刷新或告警；若需持续告警，应另行部署服务器侧检测并通过 APNs / FCM 发送脱敏通知。
5. 使用模拟接口验证登录失败、重定向和网络超时都不会产生明文凭据日志。更换设备时重新配置受限 Key。若需收回访问权，请在服务端撤销该设备的 Key。

## 测试边界

`tools/mobile-test.mjs` 使用模拟原生插件和真实共享服务，不会发网络请求、写真机密钥或验证其硬件实现。`cap sync` 仅负责原生工程依赖和 Web 资源同步，不等于 Gradle / Xcode 编译、签名或真机验收。

在信任的设备上选择记住登录后，本机凭据存储按站点隔离服务端授权。未勾选则结束应用后重新登录。不保存密码、验证码或 2FA 种子。仍需真机测试。

### Android 正式包发布

使用标签对应源码执行 `npm ci`、`npm run sync` 和 `npm run check:mobile`，然后在 Android 工程执行 `./gradlew :app:testReleaseUnitTest :app:assembleRelease`。在可信构建机用原发布证书签名，更新版本对应的 `ci/android-release.sha256`。创建版本标签前，将**仅含已签名 app-release.apk** 的临时分支推到 `release/android-v版本号`。标签工作流会核验 SHA-256、签名指纹、版本、非调试标志、资源和界面脚本。验证失败时不会发布调试版代替。下载复核后可清理临时分支；若需重跑该标签构建，应恢复相同的已签名文件。密钥和密码不得进入 Git 或构建产物。
