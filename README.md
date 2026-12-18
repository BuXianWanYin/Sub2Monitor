<p align="center"><img src="assets/icon.png" width="80" alt="Sub2Monitor"></p>
<h1 align="center">Sub2Monitor</h1>
<p align="center">把多个 Sub2API 站点的并发、费用和上游告警，放进同一个监控窗口。</p>
<p align="center">
  <a href="https://github.com/BuXianWanYin/Sub2Monitor/releases/latest">下载 Windows 便携版</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#指标与告警">指标说明</a> ·
  <a href="#从源码构建">从源码构建</a>
</p>

**v1.0.0 · 首个正式版**　直接通过 HTTPS 读取 [Sub2API](https://github.com/Wei-Shaw/sub2api) 的管理接口。客户端不需要 SSH 私钥、数据库权限、Python 或额外的采集服务。首次启动没有预置站点，可先点击「查看演示」。

<table>
  <tr><th>桌面端 · 告警展开</th><th>手机布局 · 告警收起</th></tr>
  <tr>
    <td align="center" valign="top"><img src="docs/images/desktop.png" alt="桌面监控：站点卡片、趋势和告警记录" width="360"></td>
    <td align="center" valign="top"><img src="docs/images/mobile.png" alt="手机布局：汇总和三张站点卡片" width="315"></td>
  </tr>
</table>

两张图均由内置演示生成，站点、账号与数值为虚构示例。手机图为浏览器尺寸预览。

## 快速开始

1. **下载。** 从 [Releases](https://github.com/BuXianWanYin/Sub2Monitor/releases) 下载 `Sub2Monitor-1.0.0-win-x64.exe` 和同名 `.sha256` 文件。Windows x64 直接运行，无需安装。此版未做 Windows 代码签名。
2. **添加站点。** 点击右上角 **＋**，填写自定义名称和 HTTPS 根地址，例如 `https://monitor.example.org`。不要填写登录页地址、查询参数或带有凭据的 URL。
3. **选择认证方式。** 建议每个使用者使用自己的受限管理 Key；也可用管理员邮箱和密码登录，站点要求两步验证时再输入六位动态码。登录后点「测试连接」，确认可用后点「保存站点」。
4. **调整监控。** 选择站点颜色、刷新间隔（10 / 15 / 30 / 60 秒）和单号并发。打开「站点管理」可排序、编辑、暂停和恢复。暂停会隐藏卡片并移出汇总，临时掉线则保留卡片。

<details>
<summary>在 PowerShell 中核对下载文件的 SHA-256</summary>

在两个下载文件所在的目录执行：

```powershell
$file = 'Sub2Monitor-1.0.0-win-x64.exe'
$expected = ((Get-Content "$file.sha256" -Raw).Trim() -split '\s+')[0]
if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $expected) {
    throw 'SHA-256 不匹配，请勿运行'
}
'校验通过'
```

</details>

## 认证与隐私

| 功能 | 建议权限 |
| --- | --- |
| 并发、可用账号、运维概览 | `ops.read` |
| 今日和累计消费、Token、RPM、TPM | `dashboard.read` |
| 查看上游错误明细和报错账号名 | `ops.errors.read`，仅在确实需要时授权 |

受限管理 Key 以 `adm_sc_` 开头，不是调用模型的普通 Key。服务端版本需支持对应权限并启用运维监控。**客户端只发起固定的监控查询，不代表管理员账号本身只有只读权限。** 请在服务端核实授权范围，不要给同事分发管理员密码或个人配置文件。

- 桌面端使用系统加密存储保存站点和密钥。勾选「在此设备记住登录」后，授权按站点与 HTTPS 来源隔离。应用不保存管理员密码、2FA 种子或一次性验证码。
- 支持续期的站点可以恢复登录。授权被撤销、过期或站点要求额外验证时，需要重新登录。「退出登录」清除本机授权，不等于撤销其他设备。
- 告警及通知可能显示上游账号名称，复制时会写入系统剪贴板。共享屏幕前可关闭弹窗和隐藏消费。不要把真实告警、配置、凭据或运营数据发到公开 Issue。
- 只给同事发送正式版程序及校验文件。每台设备独立配置，不会随程序同步账号。

## 指标与告警

| 指标 | 计算方式 |
| --- | --- |
| 用户并发、可用账号 | 站点实时监控接口的当前值；可用数按账号计，不叠加有重叠的分组 |
| 最低账号数 | 每站单独向上取整后求和。默认每号 20 并发，400 并发需 20 个，401 需 21 个。仅用于监控和告警，不修改调度 |
| RPM / TPM、消费、今日 Token | 原生仪表盘统计；消费使用实际扣费字段。站点时区或缓存更新时间不同，可能造成短时差异 |
| SLA / TTFT | 最近 5 分钟。TTFT 为平均首字时间；没有有效样本时显示「—」 |
| CPU / RAM | 站点提供的系统快照，不一定是整机实时值，可在站点详情查看采样时间 |
| 429 / 529 | 运维概览中的上游计数，跟随 5、15、30、60 分钟趋势范围 |
| 趋势图 | 本次运行期间采集的最近一小时并发，不补造缺失数据 |

**为什么告警条数与顶部数字不同？** 顶部是时间窗口内的统计，列表则展示最近一小时的上游记录。每站每轮最多获取最新 50 条，跨站去重后最多展示 150 条；高峰期并非完整审计日志。没有逐条明细时，界面以「统计快照」标明，不推测账号名。

- 点击卡片的 **429** 或 **529** 筛选本站记录。长名称可点开查看，复制时保留完整后缀。
- 拖动告警区的分隔条调整高度，双击恢复。桌面弹窗可合并同站、同码、同账号的重复提醒，超过三行可滚动；首次同步不重放历史错误。
- 「设置 → 弹窗通知」可关闭或调整同站同类型的提醒间隔。开启弹窗时，桌面端即便折叠列表或收起到托盘，也会继续尝试获取明细。明细刷新间隔至少 30 秒。
- 关窗通常收起到托盘；需要完全退出时使用托盘菜单或「设置 → 退出程序」。手机端目前只做前台监控，没有锁屏推送。

## 更新与兼容

「设置 → 检查更新」只在点击时查询 GitHub 的最新正式 Release，不会自动安装。关闭旧版后，在**同一台电脑、同一系统用户**下打开新版即可继续使用兼容的配置，无需复制配置目录。请勿在升级前删除应用数据。

## 从源码构建

使用 Node.js 22.12 或更高版本（推荐 24）和 npm。在仓库根目录运行：

```bash
npm ci
npm test
npm run demo
```

| 目标 | 命令 | 说明 |
| --- | --- | --- |
| 桌面开发 | `npm start` | 正常启动，使用本机配置 |
| 浏览器演示 | `npm run web:demo` | 仅在本机展示模拟数据，不连接站点 |
| Windows x64 | `npm run dist:win` | 在 Windows 构建便携 EXE，输出至 `release/` |
| macOS | `npm run dist:mac` | 在 Mac 构建 DMG，发布签名与公证另行配置 |
| Android / iOS | `npm run sync` → `npm run check:mobile` | 同步并校验原生工程，再用 `npm run open:android` 或 `npm run open:ios` 打开 |

本次正式发布提供 **Windows x64** 成品。macOS、Android 和 iOS 提供源码工程，不代表已经签名或完成真机验收。仓库的[手动构建工作流](.github/workflows/build.yml)只生成测试产物，不会自动发布。

[桌面端开发说明](docs/desktop.md) · [移动端构建说明](docs/mobile.md) · [上游权限目录](https://github.com/Wei-Shaw/sub2api/blob/main/backend/internal/pkg/adminaccess/catalog.go)
