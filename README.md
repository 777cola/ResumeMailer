# ResumeMailer · 简历投递助手

<p align="center">
  <a href="https://resumemailer.qijunhao.xyz">
    <img src="https://img.shields.io/badge/Website-项目主页-1A4B8C?style=for-the-badge" alt="项目主页">
  </a>
  <a href="https://github.com/777cola/ResumeMailer/releases/latest">
    <img src="https://img.shields.io/badge/Release-v2.7.0-E86C00?style=for-the-badge" alt="下载最新版">
  </a>
  <a href="https://github.com/777cola/ResumeMailer">
    <img src="https://img.shields.io/badge/GitHub-仓库-181717?style=for-the-badge&logo=github" alt="GitHub">
  </a>
</p>

> **Batch email sender for job seekers**: give it a recipient list, a resume, and a body template; it handles the repetitive rest locally.
>
> **求职者批量投递助手**：准备一份收件人名单（表格、截图、聊天记录都可以）、一份简历、一段正文，剩下的重复劳动交给它在本机完成。

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.10+-blue" alt="Python">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License">
  <img src="https://img.shields.io/badge/dependencies-6-lightgrey" alt="Dependencies">
  <img src="https://img.shields.io/badge/tests-55%2F55-brightgreen" alt="Tests">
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
| **发送前预览与翻页** | 服务端渲染，所见即所发，支持上一封/下一封翻页浏览与「只看有问题」筛选 |
| **先发给自己与先发第 1 封** | 一键先发自己测试排版和附件名，再通过独立确认框发第 1 封给首位收件人，确认无误再发剩下的 |
| **存草稿 / 直发** | 存草稿不占用今日 SMTP 发信上限，可先去网页邮箱逐封复核，直发配有输入二次确认 |
| **实时进度 + 即时落盘** | 后台任务加轮询，每发完一封立即原子写入日志，中途停止或重启也不会重复投递 |
| **限速与日上限** | 按分钟限速并带随机抖动，QQ 个人邮箱约 50 封/天，到顶自动停并说明原因 |
| **防重复投递** | 批内去重并对照历史记录提醒，支持后端全量「跳过已投递」而不截断名单 |
| **附件正确编码** | 中文文件名（`林川-2027实习简历.pdf`）在 Outlook/Foxmail 里不乱码，超 25 MB 提前拦下 |
| **失败可重跑** | 网络抖动自动重连重试，修好后重跑并勾选「跳过已投递」只补发失败项 |
| **退信检测与回复分类** | 批量只读拉取邮件头，标出死地址并自动跳过，自动区分「真人回复」与「系统自动回执」 |
| **场景正文预设** | 内置通用实习、技术研发、金融商科、校招全职 4 套跨专业模板，默认按行替换变量 |
| **简历自动填写** | 配了 AI 后读一遍简历附件就能把姓名、学校、专业、年级、电话、邮箱填好（本地 Ollama 免 Key） |
| **投递记录与双表导出** | 统计最近 30 天已投递、已回复、自动回执、退信，一键导出「按公司汇总 + 发送明细」两张表 |
| **恢复出厂与留痕** | 页面右上角「重置」先备份原数据到 `backup-日期时间`，重置与清空日志记入「系统操作」不丢失 |
| **纯本地与跨站防护** | 授权码、API Key 仅存在本机 `~/.resumemailer/`（权限 600），默认监听 `127.0.0.1` 并校验同源 Origin |

## 下载安装（推荐给同学）

到 [Releases](https://github.com/777cola/ResumeMailer/releases) 下载对应安装包，**不需要装 Python**：

| 系统 | 文件 | 打开方式 |
|---|---|---|
| macOS（Apple 芯片 M 系列） | `ResumeMailer-macos-arm64.zip` | 解压 → 把 `ResumeMailer.app` 拖进「应用程序」→ 双击 |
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

需要 Python 3.10+，依赖只有 6 个（`fastapi` / `uvicorn` / `openpyxl` / `httpx` / `python-multipart` / `pypdf`）。

### 0. 三分钟上手（应用内）

打开后进「上手」页，会看到一份会自动打勾的清单（配置邮箱 → 导入收件人 → 附件 → 正文 → 发给自己 → 投递）。
不想填表也能体验：点「载入示例数据」→「试跑一遍」，整个流程会真实渲染主题、正文和附件，但**不会发出任何邮件**。示例用的是 `example.com` 保留域名。

### 1. 邮箱配置与常见参数速查

| 邮箱 | 授权码位置 | SMTP / IMAP | 每日参考上限 |
|------|-----------|-------------|------------|
| QQ 邮箱 | 设置 → 账户 → 开启 SMTP/IMAP → 生成授权码 | smtp.qq.com:465 / imap.qq.com:993 | 约 50 封 |
| 163 / 126 | 设置 → POP3/SMTP/IMAP → 开启并设授权码 | smtp.163.com:465 / imap.163.com:993 | 约 100 封 |
| 腾讯企业邮 / 多数高校邮箱 | 邮箱设置 → 客户端设置 → 开启并生成客户端专用密码 | smtp.exmail.qq.com:465 / imap.exmail.qq.com:993 | 约 200 封 |
| 阿里企业邮 | 设置 → 账户安全 → 三方客户端安全密码 | smtp.qiye.aliyun.com:465 / imap.qiye.aliyun.com:993 | 约 200 封 |
| Outlook / 微软系高校邮箱 | 账户 → 安全 → 应用密码 | smtp.office365.com:587（STARTTLS）/ outlook.office365.com:993 | 约 300 封 |
| Gmail | 账号 → 安全性 → 应用专用密码 | smtp.gmail.com:465 / imap.gmail.com:993 | 约 500 封 |

> 授权码不是登录密码。测试连接会分别返回 SMTP 与 IMAP 状态，只直发不存草稿时 IMAP 未开启不影响正常发送。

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

正文分两种模式，默认是「每封不一样」：

| 模式 | 适合 | 行为 |
|------|------|------|
| **每封不一样**（默认） | 一司一岗投递 | 正文和主题里的 `{姓名}` `{公司名}` `{岗位}` 按每个收件人替换 |
| **所有邮件同一封** | 同一段话群发 | 正文原样发出，花括号不替换，主题仍按行替换 |

编辑框上方内置 4 套跨专业场景模板（通用实习、技术研发、金融商科、校招全职），点击即可切换。在「每封不一样」模式下，填好姓名、学校、专业、年级、电话、邮箱点「保存个人信息」，模板里的变量保持动态绑定，以后改电话或年级会自动生效。切到「所有邮件同一封」模式时，点「保存个人信息」或「把个人信息写进正文」会把本人信息直接写入纯文本。

内置默认模板（通用实习）：

```
尊敬的招聘负责人：

您好！

我是{姓名}，{学校}{专业}专业{年级}学生，现申请贵公司{公司名}的{岗位}。

在校期间我系统学习了专业课程，具备扎实的数据整理、文档撰写与团队协作能力，能够快速上手并稳定产出。希望能获得面试机会，进一步交流我的背景与岗位的匹配度。

随信附上我的简历，敬请查阅。期待您的回复！

此致
敬礼

{姓名}
电话：{电话}
邮箱：{邮箱}
```

- 想全部换成自己的话，全选删掉直接粘进来即可，改坏了点「恢复默认模板」。
- 点正文下方的变量按钮，会把 `{姓名}` 这类占位符插到光标处。
- 内置变量：`{公司名}` `{姓名}` `{学校}` `{专业}` `{年级}` `{电话}` `{邮箱}` `{技能}`，加上表格里自定义的任意列（如 `{岗位}` `{HR}`）。
- 配了 AI 可「从简历自动填写」个人信息，下方对话按 `prompts/body_soul.md` 改写正文（本地 Ollama 免填 Key）。

### 5. 投递之后

进「日志」页点「检查退信与回复」，程序通过 IMAP 批量只读拉取最近 14 天邮件头（不把邮件改成已读）。系统会自动区分「真人回复」与「系统自动回执」（`Auto-Submitted` / 自动回复主题），把 `Mailer-Daemon` 退信标成死地址并在下次发送时自动跳过。导出 Excel 包含两张表：「投递汇总（最近30天）」和「发送明细（最近30天）」。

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
| Render Free | 不支持（重启清空 `/data`） | 免费 | 15 分钟无访问 |
| Render Starter | 支持 1GB Disk | $7/月 | 不休眠 |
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
python tests/test_selftest.py     # 55/55 passed
```

## FAQ

**会泄露我的邮箱授权码吗？**
不会。配置写在 `~/.resumemailer/config.json`（权限 600），服务默认仅监听 `127.0.0.1` 并拒绝跨站 Origin 请求。仅在你自己配置了 AI 并主动点击 AI 功能时，对应材料才会发给所选模型服务商，本地 Ollama 无需任何外网请求。

**一次能发多少封？**
取决于邮箱服务商，不是程序。表格超过 2000 行会被截断保护，单封附件上限 25 MB。

**能当桌面软件直接安装吗？还需要装 Python 吗？**
可以直接到 [Releases](https://github.com/777cola/ResumeMailer/releases/latest) 下载打包好的 macOS（Apple 芯片）或 Windows 64 位安装包，解压双击即可使用，不需要装 Python。如果你习惯跑源码，也可以双击仓库里的 `启动.command` 或 `启动.bat`。

**能带图片签名 / HTML 排版吗？**
正文会自动生成 HTML 版（保留换行），比纯文本更不容易被判定为垃圾邮件。粘贴完整 HTML 也会原样发送。

**邮件发出去能撤回吗？**
不能。所以有「先发给自己」和「存草稿」两条路。

## License

MIT © [AutumnPants](https://github.com/777cola)
