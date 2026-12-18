# Sub2Monitor · Apple 手动构建

这个目录提供构建配置，不是安装包。配套分支 `build/mobile-1.3.14`，基线 `10d3f45b2d6a46d617f6c15907241b6e87b0d4aa`。项目根目录保留 `bitrise.yml`、`ci/bitrise-mac.sh`、`ci/bitrise-ios.sh`、`ci/bitrise-ipa.sh` 和本说明。不要覆盖缺少移动端脚本的旧版 main。

| Run Build 选择 | 执行顺序 | 应用产物 |
| --- | --- | --- |
| `ios` | 同步前端 → 移动端检查 → 模拟器启动测试 → 真机 Release 构建 | `Sub2Monitor-1.3.14-ios-arm64-unsigned.ipa` |
| `mac` | 构建 DMG → 挂载、检查签名和架构 → 空白与演示两次启动测试 | `Sub2Monitor-1.3.14-mac-arm64.dmg`（默认 Apple Silicon） |
| `apple` | 共用一台 Mac，先 macOS 再 iOS | 上述两组，独立记录结果 |

## iOS：模拟器只测试，IPA 单独构建

1. `ci/bitrise-ios.sh` 在临时 iPhone 模拟器中安装并启动 Debug 应用，检查进程和首页截图，结束时删除临时模拟器。保留诊断用的截图和测试结果，不生成或上传模拟器 ZIP。
2. 测试通过后，`ci/bitrise-ipa.sh` 用 `iphoneos`、Release、arm64 从源码重新构建，关闭代码签名。它不复用模拟器的 App.app。IPA 内的应用路径为 `Payload/App.app`。
3. 在构建详情下载并解压一次 `Sub2Monitor-1.3.14-ios-arm64-unsigned.zip`，得到 IPA 和 `iOS-SHA256SUMS` 到同一目录，在 macOS 执行 `shasum -a 256 -c iOS-SHA256SUMS`；Windows 可用 `Get-FileHash .\Sub2Monitor-1.3.14-ios-arm64-unsigned.ipa -Algorithm SHA256` 对照。校验应在签名前进行。

   外层 ZIP 仅用于传输真机包。Bitrise [上传步骤 v3.0.0](https://github.com/bitrise-steplib/steps-deploy-to-bitrise-io/blob/3.0.0/uploaders/ipauploader.go#L14-L17) 会把直接上传的 IPA 当成已签名应用并尝试读取描述文件。外层 ZIP 中只有未签名 IPA 和校验文件，不包含模拟器应用。
4. **未签名 IPA 不能直接点开安装。** 在自己电脑上用个人 Apple 账户为自己的设备签名安装，云端不需要 Apple 密码或签名证书。项目最低为 iOS 15，iOS 16 及以上开发签名应用通常需启用开发者模式。免费个人签名通常 7 天到期，需续签。更新时保持签名团队和实际 Bundle ID 一致，避免无法访问旧版钥匙串数据。

模拟器测试不能证明签名和真机运行正常。首次安装后需在 iPhone 上实测启动、保存站点、退出后重新打开、HTTPS 刷新和告警显示。

## 将来启用 Bitrise

1. 从上述基线新建分支，加入这五个文件。在决定启用后再通过 GitHub App 仅连接 Sub2Monitor，以 HTTPS 克隆，在该分支根目录读取 YAML。不要提交本机站点数据、密钥或发布目录。
2. 选择配备 iOS Simulator 的 Apple Silicon Mac。配置使用 `osx-xcode-latest-stable`、`g2.mac.medium` 和 Node.js 24。运行前检查工作区套餐及可用额度。保留手动运行，不添加推送、PR 或定时触发。
3. 在 Run Build 选择分支和工作流。所有模式共用锁定依赖安装和项目测试。联跑时 macOS 脚本失败仍尝试 iOS；若任一端失败，整次构建标记失败，另一端已通过的产物仍可保留。只有截图不代表打包成功。
4. 在构建详情查看私有产物。macOS 另有两份 JSON 和 `mac-arm64-SHA256SUMS`，通过 `shasum -a 256 -c mac-arm64-SHA256SUMS` 核验。DMG 使用临时签名，未做 Developer ID 公证。已安装 Rosetta 的 Mac 可在 `mac` 工作流设置 `MAC_ARCH=x64`。

本配置不构建 Windows，不发布到 GitHub Releases，不创建公开下载页。
