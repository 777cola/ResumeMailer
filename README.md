# ResumeMailer · 简历投递助手

<p align="center">
  <a href="https://resumemailer.qijunhao.xyz">
    <img src="https://img.shields.io/badge/Live_Demo-在线演示-1A4B8C?style=for-the-badge" alt="在线演示">
  </a>
  <a href="https://github.com/777cola/ResumeMailer">
    <img src="https://img.shields.io/badge/GitHub-仓库-181717?style=for-the-badge&logo=github" alt="GitHub">
  </a>
</p>

> **Batch email sender for job seekers** — give it a recipient list, a resume and a body template; it does the repetitive rest.
>
> **求职者批量投递助手** — 准备一份收件人名单（表格、截图、聊天记录都行）、一份简历、一段正文，剩下的重复劳动交给它。

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.10+-blue" alt="Python">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License">
  <img src="https://img.shields.io/badge/dependencies-5-lightgrey" alt="Dependencies">
  <img src="https://img.shields.io/badge/PRs-welcome-brightgreen" alt="PRs Welcome">
</p>

---

## 它解决什么问题

投 80 家公司的现实做法是：把简历下载 80 次、复制粘贴 80 遍模板、忘记改公司名 3 次、被 QQ 邮箱限流 1 次。
这个工具把这件事变成：填一张表 → 逐封预览 → 发给自己确认 → 一次发完，并且知道每封的成败。

不是邮件营销工具，没有订阅名单、没有打开率追踪，只做投递这一件事。

## 用不用 AI？

**不接 AI，整条链路也走得完**：配发件邮箱 → 下载 Excel 模板填收件人（或直接粘贴表格）→ 传简历附件 →
写一次正文模板 → 预检 → 先发给自己 → 先发第一封 → 发剩下 / 全部存草稿 → 检查退信与回复 →
投递记录（最近 30 天）→ 导出 Excel。发信、变量替换、退信识别全是本地规则，不经过任何模型，不填 Key 也能用。

**接上 AI 多出来的三件事**：

| 位置 | 多出来的能力 |
|------|--------------|
| 收件人 → AI 输入 | 招聘群截图、岗位 PDF、HR 发来的 Word、学校汇总表 → 自动认出公司 / 邮箱 / 岗位 |
| 正文 → 从简历自动填写 | 读附件里那份简历，把姓名、学校、专业、年级、电话、邮箱填好 |
| 正文 → AI 对话 | 「改短一点」「突出量化经历」，改完点「使用此正文」才生效 |

AI 只负责读材料和写文案。Key 只存在本机 `config.json`（权限 600），改不改正文都由你点。

## 功能

| 功能 | 说明 |
|------|------|
| **两个收件人入口** | **手动**：下载 Excel 模板填好传回来，全程不经过 AI；**AI**：截图、PDF、Word、Excel、聊天记录一起丢进去，自动提取公司/邮箱/岗位 |
| **按邮箱自动合并** | 分批导入不会互相覆盖：新邮箱追加，重复的自动跳过，已有行保持不动 |
| **表格导入** | `.xlsx` / `.csv`，也可直接从 Excel 复制粘贴。列名支持「公司/单位/企业」「邮箱/邮件/email」等别名 |
| **任意列变变量** | 表格里加一列「岗位」，正文和主题就能写 `{岗位}`；一期一岗、一司一主题 |
| **主题也做替换** | `实习申请-{姓名}-{学校}-{岗位}` 按行渲染（很多同类工具只替换正文） |
| **发送前预览** | 服务端渲染，所见即所发；正文/主题/收件人逐封对照 |
| **先发给自己** | 一键把第一封发到自己邮箱，确认排版和附件名 |
| **存草稿 / 直发** | 存草稿可先在网页邮箱里逐封检查再点发送；直发有二次确认 |
| **实时进度 + 停止** | 后台任务 + 轮询，50 封不卡页面，随时中止 |
| **限速与日上限** | 按分钟限速并带随机抖动；QQ 个人邮箱约 50 封/天，到顶自动停并说明原因 |
| **防重复投递** | 批内去重 + 对照历史记录提醒「这家你投过了」，可选择跳过 |
| **附件正确编码** | 中文文件名（`AutumnPants-简历.pdf`）在 Outlook/Foxmail 里不乱码；超 25MB 提前拦下 |
| **失败可重跑** | 网络抖动自动重连重试；修好后重跑并勾选「跳过已投递」即只补发失败项 |
| **退信检测** | 扫收件箱里的 Mailer-Daemon，把死地址标出来，下次发送自动跳过 |
| **回复识别** | 按发件地址 + `In-Reply-To` 匹配，HR 换邮箱回信也能认出来 |
| **简历自动填写** | 配了 AI 后，读一遍简历附件就能把姓名、学校、专业、年级、电话、邮箱填进正文 |
| **发出前的样子可预览** | 「附件」页直接看收件人打开邮箱的样子：主题、正文、附件名与大小 |
| **先发第一封** | 发一封给第一位的「已发送」里核对无误，再发剩下的；已发几封从日志算，重启也不丢 |
| **投递记录（最近 30 天）** | 谁投过、有没有回复、有没有退信，只看最近一个月；可一键导出 Excel |
| **恢复出厂** | 页面右上角「重置」：清空邮箱、Key、个人信息、名单、附件与记录；原数据先备份到 `backup-日期时间` |
| **系统操作记录** | 重置、清空日志这类动作连同备份路径记在「日志 → 系统操作」，不会被重置清掉 |
| **纯本地** | 邮箱授权码、API Key 只写在本机 `~/.resumemailer/`，文件权限 600；不上传任何服务器 |

## 下载安装（推荐给同学）

到 [Releases](https://github.com/777cola/ResumeMailer/releases) 下载对应安装包，**不需要装 Python**：

| 系统 | 文件 | 打开方式 |
|---|---|---|
| macOS（Apple 芯片 M1–M4） | `ResumeMailer-macos-arm64.zip` | 解压 → 把 `ResumeMailer.app` 拖进「应用程序」→ 双击 |
| Windows 10/11 | `ResumeMailer-windows-x64.zip` | 解压 → 双击 `ResumeMailer\ResumeMailer.exe` |

安装包没做代码签名，第一次打开会被拦：

- **macOS**：右键点 `ResumeMailer.app` → 打开 → 再点「打开」；或终端执行 `xattr -dr com.apple.quarantine /Applications/ResumeMailer.app`
- **Windows**：SmartScreen 提示时点「更多信息」→「仍要运行」
- 数据都存在 `~/.resumemailer`（Windows 是 `C:\Users\你\.resumemailer`），关掉窗口不会丢

## 不想敲命令

- **macOS**：双击 `启动.command`
- **Windows**：双击 `启动.bat`

首次会自动创建虚拟环境、装依赖（约 1 分钟），之后双击即用，浏览器自动打开。前提是本机有 Python 3.10+。

## 快速开始

```bash
git clone https://github.com/777cola/ResumeMailer.git
cd ResumeMailer
pip install -r requirements.txt
python main.py          # → http://localhost:8765
```

需要 Python 3.10+，依赖只有 5 个（fastapi / uvicorn / openpyxl / httpx / python-multipart）。

### 0. 三分钟上手（应用内）

打开后进「上手」页，会看到一份会自动打勾的清单（配置邮箱 → 导入收件人 → 附件 → 正文 → 发给自己 → 投递）。
不想填表也能体验：点「载入示例数据」→「试跑一遍」，整个流程会真实渲染主题、正文和附件，但**不会发出任何邮件**。示例用的是 `example.com` 保留域名。

### 1. 邮箱配置

| 邮箱 | 授权码位置 | SMTP / IMAP | 每日参考上限 |
|------|-----------|-------------|------------|
| QQ 邮箱 | 设置 → 账户 → 生成授权码 | smtp.qq.com:465 / imap.qq.com:993 | 约 50 封 |
| 163 / 126 | 设置 → POP3/SMTP/IMAP → 开启并设授权码 | smtp.163.com:465 / imap.163.com:993 | 约 100 封 |
| Gmail | 账号 → 安全性 → 应用专用密码 | smtp.gmail.com:465 / imap.gmail.com:993 | 约 500 封 |
| Outlook | 账户 → 安全 → 应用密码 | smtp.office365.com:587（STARTTLS） | 约 300 封 |

> 授权码不是登录密码。QQ/163 必须先开启 SMTP 服务，否则连不上。

### 2. 收件人（两个入口）

**手动输入**：下载 Excel 模板 → 填表 → 传回来。不经过 AI，快、准、可核对。
模板里除四列核心字段外，多写的列都会成为变量：

| 序号 | 公司名称 | 收件人邮箱 | 邮件主题 | 应聘岗位 | HR |
|------|---------|-----------|---------|---------|-----|
| 1 | 华泰资产 | hr@htasset.com | 实习申请-{姓名}-{应聘岗位} | 量化研究 | 王女士 |

正文里就能写 `尊敬的{HR}：…… 应聘{应聘岗位}`。
一个单元格写多个邮箱（逗号/分号/顿号分隔）会拆成多封**独立**邮件，两位 HR 不会互相看到地址。
分批导入是按邮箱合并的：重复的地址自动跳过，之前导进来的行不会被覆盖。

**AI 输入**：把招聘群截图、岗位 PDF、HR 发来的 Word、学校汇总表一起拖进来，最多 6 个文件，
AI 按 `prompts/recipient_soul.md` 里写死的规则提取（只抄不编、一格多邮箱拆开、非招聘信息丢弃）。
返回的是可编辑表格，识别结果能直接改。

AI 的角色规则不是藏在代码里的字符串，而是三个可以直接改的 Markdown：

| 文件 | 管什么 |
|------|--------|
| `prompts/recipient_soul.md` | 从杂乱材料里提收件人 |
| `prompts/resume_soul.md` | 从简历里读个人信息 |
| `prompts/body_soul.md` | 改写求职邮件正文 |

应用里「AI 按什么规则读你的材料」点开就能看到原文。

### 3. 附件（先传简历）与正文

附件页上传简历（中文文件名不会乱码），勾选要随信发出的文件。
这一页还有「发出的邮件长什么样」：一张真实投递截图（姓名/邮箱已打码），加一份按你当前内容实时生成的预览。

### 4. 正文与主题

正文分两种模式，选一个：

| 模式 | 适合 | 行为 |
|------|------|------|
| **所有邮件同一封**（默认） | 同一段话群发 | 正文原样发出，一个花括号都不替换 |
| **每封不一样** | 一司一岗投递 | 正文里的 `{姓名}` `{公司名}` `{岗位}` 按每个收件人替换 |

填好姓名/学校/专业/年级/电话/邮箱，点「保存个人信息」——正文和主题里的这些变量会**立刻换成你的真实信息**
（提示「替换了 9 处」）。留下的 `{公司名}` `{岗位}` 再手改，或切到「每封不一样」让它们逐封替换。

「所有邮件同一封」模式下，正文下方另有一个「把个人信息写进正文」按钮：不想重存个人信息时用它，
效果一样，还会告诉你还剩几个花括号没换。

打开就是一段写好的正文，直接改几个词就能用：

```
尊敬的招聘负责人：

您好！

我是{姓名}，{学校}{专业}专业{年级}学生（2027年毕业），现申请贵公司的实习岗位。

我具备扎实的金融理论基础，熟练使用Wind、Choice等金融数据终端及Excel数据处理工具，
有良好的英语读写能力和团队协作精神。希望能获得面试机会，进一步沟通我的背景与贵公司岗位的匹配度。

随信附上我的简历，敬请查阅。期待您的回复！

此致
敬礼

{姓名}
{邮箱}
```

- 想全部换成自己的话：全选删掉，直接粘进来即可；改坏了点「恢复默认模板」。
- 点正文下方的变量按钮，会把 `{姓名}` 这类占位符插到光标处。
- 内置变量：`{公司名}` `{姓名}` `{学校}` `{专业}` `{年级}` `{电话}` `{邮箱}` `{技能}`，
  加上表格里自定义的任意列（如 `{岗位}`）。预览会把变量换成第一行的真实内容。
- 配了 AI 就能「从简历自动填写」个人信息，也能在下面让 AI 改写正文；不配也不影响手写。

### 5. 投递之后

进「投递记录」点「检查退信与回复」：只读最近 14 天收件箱（不会把邮件改成已读）；
这张表本身只统计最近 30 天的投递，更早的记录不再显示，导出的 Excel 也只含这 30 天。
把 `Mailer-Daemon` 的退信地址标成死址，把对方回信标成「已回复」。
下次发送时，退信过的地址会**自动跳过**并在结果里写明原因；确实想重试，勾选「忽略退信记录」。

### 6. 发送

1. 点「先发给自己」，去收件箱确认排版、附件名、主题
2. 回发送页看预检：未识别变量、空变量、重复投递、没有附件、超出日上限都会标出来
3. 「全部存草稿」→ 去网页邮箱逐封检查后一起发；或「直接发送」→ 输入「确认发送」

## 常见失败原因

| 现象 | 原因 | 处理 |
|------|------|------|
| `535 Authentication failed` | 用了登录密码，或没开 SMTP 服务 | 生成授权码，确认设置里 SMTP 已开启 |
| `Connection refused` / 超时 | 公司网络/代理挡了 465 端口 | 换网络，或改用 587 + STARTTLS |
| 存草稿全失败 | 邮箱没开 IMAP，或草稿箱名特殊 | 程序会自动探测 Drafts/草稿箱/[Gmail]/Drafts；仍失败就改用直接发送 |
| 后半段全失败 | 触发每日发信上限 | 设「每日上限」，第二天继续；QQ 个人邮箱约 50 封/天 |
| 进了垃圾箱 | 新邮箱、短时间大量同文邮件 | 降速到 10 封/分、正文带姓名和岗位、别用群发式开头 |

## 部署

### 本地（推荐）
`python main.py`，只监听 `127.0.0.1`。邮箱授权码不出本机。

### Docker
```bash
docker build -t resumemailer .
docker run -d -p 8765:8765 -v resumemailer-data:/data -e RESUMEMAILER_TOKEN=换成你的口令 --name resumemailer resumemailer
```

### Render / Fly.io / Railway
仓库自带 `render.yaml`。**公网部署请务必设置 `RESUMEMAILER_TOKEN`**：
不设的话任何人打开网址都能看到你的邮箱配置、附件列表，并用你的实例发信。设置后所有 API 需要口令，页面会提示输入一次并记住。

| 平台 | 持久存储 | 费用 | 休眠 |
|------|---------|------|------|
| Render Free | 1GB | 免费 | 15 分钟无访问 |
| Render Starter | | $7/月 | 不休眠 |
| Docker 自部署 | 卷挂载 | VPS 费用 | 可控 |

## 自己打包

```bash
pip install -r requirements.txt pyinstaller
pyinstaller packaging/resumemailer.spec --noconfirm
# macOS → dist/ResumeMailer.app ；Windows → dist/ResumeMailer/ResumeMailer.exe
```

推一个 `v*` tag 会在 GitHub Actions 上自动构建两个平台（macOS Apple 芯片 / Windows）并挂到 Release：

```bash
git tag v1.0.0 && git push origin v1.0.0
```

## 项目结构

```
resumemailer/
├── main.py                 启动入口
├── server.py               FastAPI 路由（配置 / 解析 / 预览 / 发送 / 日志 / 导出）
├── config.py               配置与日志持久化（~/.resumemailer/）
├── engine/
│   ├── excel_parser.py     Excel/CSV 解析、别名识别、多邮箱拆分、去重
│   ├── render.py           变量渲染（预览与发送共用同一套规则）
│   ├── sender.py           SMTP 直发 / IMAP 存草稿、限速、重试、日上限
│   ├── jobs.py             后台批次与进度
│   ├── file_reader.py      PDF / Word / Excel / 文本 读成文字（AI 输入用）
│   └── ai_filler.py        AI 提取收件人 / 读简历 / 改写正文
├── prompts/                AI 的角色设定（三份 soul.md，可直接改）
├── static/                 前端（原生 JS，无构建步骤）
└── tests/test_selftest.py  离线自检：解析 / 渲染 / MIME / 限速 / 取消
```

自检（不联网、不发信）：
```bash
python tests/test_selftest.py     # 41/41 passed
```

## FAQ

**会泄露我的邮箱授权码吗？**
不会。配置写在 `~/.resumemailer/config.json`（权限 600），只在本地进程使用。仅在你自己配置了 AI Key 并点击 AI 功能时，正文会发给对应 AI 厂商。

**一次能发多少封？**
取决于邮箱服务商，不是程序。表格超过 2000 行会被截断保护；单封附件上限 25MB。

**能当桌面软件装吗？还需要开命令行吗？**
现在是"本地网页应用"：双击启动器后浏览器打开，不碰命令行。要真正免 Python 的安装包，可以用 PyInstaller 打包（需要自己签名，macOS 首次要右键→打开，Windows 常见杀软误报）；对个人使用来说，启动器已经够用。

**能带图片签名 / HTML 排版吗？**
正文会自动生成 HTML 版（保留换行），比纯文本更不容易被判定为垃圾邮件。粘贴完整 HTML 也会原样发送。

**邮件发出去能撤回吗？**
不能。所以有「先发给自己」和「存草稿」两条路。

## License

MIT © [AutumnPants](https://github.com/777cola)
