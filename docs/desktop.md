# Sub2Monitor 桌面端

Windows 和 macOS 使用 Electron；两端共用 src/ui 和 src/core。应用本身不包含预设站点，不读取旧监控程序的配置，不需要 SSH、数据库客户端或 Python。给同事发送本机平台对应的构建产物即可；不要随包发送用户数据目录。

## 开发与构建

在项目根目录安装依赖（Node.js 至少 22.12）后执行：

| 命令 | 用途 |
| --- | --- |
| `npm start` | 构建页面并启动桌面程序 |
| `npm run demo` | 使用隔离的临时目录与模拟数据，不读取真实配置 |
| `node --test tests/desktop.test.mjs` | 离线验证 IPC 来源、只读请求和存储失败处理 |
| `npm run dist:win` | 在 Windows 上生成 x64 便携版 |
| `npm run dist:mac` | 在 macOS 上为本机架构构建 DMG |

**冒烟检查**：先执行 `npm run build`，再执行 `npx electron . --smoke-test`，或 `npx electron . --smoke-test --demo`。检查会在独立临时目录中建立隐藏窗口，禁用网络与真实配置存取，等待页面标记准备完成并通过 IPC 查询窗口置顶状态。结果写入启动目录下的 `artifacts/desktop-smoke.json`，成功时退出码为 0。此测试不表示真实 API 已通过联调，也不代替目标系统上的签名和分发测试。

## 操作和数据

- 正常客户端只允许一个实例。最小化与关闭按钮隐藏到托盘；从托盘打开或退出。系统休眠时不会强行唤醒设备轮询。
- 仅允许 HTTPS，固定的只读运维、报表与告警路径；认证使用登录、二次验证、续期和身份确认。监控不修改服务器数据。
- Windows 使用 %APPDATA%\Sub2Monitor，macOS 使用 ~/Library/Application Support/Sub2Monitor。站点配置与受限 Key 存入 sites.v1.bin，勾选记住登录的授权独立存入 session-*.v1.bin；通过 Electron [safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) 加密。系统安全存储不可用时不退回明文。不要把这些文件随程序分发。
- 渲染页面加载本地资源，开启沙箱与上下文隔离。已保存的 Key 不返回给页面；首次填写和更换时，新值会经过输入框和本机 IPC。错误消息仅转发受控提示。切换站点域名须重新填写对应 Key。
- 默认关闭 Chromium 硬件加速；不改变其他软件的监控设置。新版与旧版可执行文件名称不同，不应假设旧版排除规则自动适用。
- 正式分发前请在目标环境测试网络、操作系统凭据存取、托盘和窗口行为，并完成对应平台的代码签名或公证。

可选记住登录由 Electron safeStorage 保护，按站点 ID 和 HTTPS 来源严格隔离；未勾选则退出程序后重新登录。退出登录清除本机授权。tools/check-persist.cjs 可在隔离环境以虚构数据验证本机加密、轮换和退出。


## 可选的本机诊断

普通启动、演示模式和便携包都不记录诊断快照。开发者显式运行源码版并传入 --compare-local 时，客户端可在 30 分钟内记录最多三个站点的五分钟聚合值，站点名替换为本次运行的临时编号。文件保存在本机 artifacts/，仍属于运营数据，不要发布或附在公开 Issue 中。
