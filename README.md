<div align="center">

![JiuLi-Plugin](Resources/Readme/banner.svg)

# JiuLi-Plugin

**常用工具，一处就绪。**

为 JiuLi / Yunzai 带来二维码处理、QQ 账号档案、文档渲染与运行管理。

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES_Modules-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
[![GitHub](https://img.shields.io/badge/GitHub-主仓库-181717?style=flat-square&logo=github)](https://github.com/RainFoam0693/JiuLi-Plugin)
[![GitCode](https://img.shields.io/badge/GitCode-国内镜像-EF4058?style=flat-square)](https://gitcode.com/RainFoam0693/JiuLi-Plugin)

[快速开始](#快速开始) · [功能一览](#功能一览) · [指令手册](#指令手册) · [JM 依赖](#jm禁漫功能) · [图片日志](#图片日志) · [问题排查](#问题排查)

</div>

---

## 功能一览

| 日常工具 | 内容呈现 | 运行管理 |
| :--- | :--- | :--- |
| **二维码** — 生成、识别与图片回复解析 | **Markdown** — 将文档渲染为图片 | **图片日志** — 查看运行记录与错误信息 |
| **QQ 档案** — 查询注册时间和公开资料 | **代码高亮** — 查看文件、URL 与指定行段 | **远程命令** — Shell / JavaScript 执行 |
| **系统信息** — 状态查看与系统测试 | **消息表达式** — 单条、多条与转发消息 | **文件管理** — 查看、上传与下载 |

QQ 账号档案支持 **ICQQ** 和提供用户资料接口的 **NapCat / OneBot**。图片日志适配 **[JiuLi](https://github.com/HL-z7/JiuLi)** 的日志目录与浏览器接口。

## 快速开始

### 01 / 准备环境

| 项目 | 要求 |
| :--- | :--- |
| 机器人 | 已正常运行的 JiuLi / Yunzai |
| Node.js | 需满足 sharp 的版本要求，Node 18 需 18.17 及以上，Node 20 需 20.3 及以上，也可使用 Node 21 及以上 |
| 安装工具 | Git 和 pnpm |
| 图片渲染 | 宿主 Puppeteer 服务可用 |

### 02 / 安装插件

[GitHub](https://github.com/RainFoam0693/JiuLi-Plugin) 为主仓库，问题反馈与功能建议统一提交至 [GitHub Issues](https://github.com/RainFoam0693/JiuLi-Plugin/issues)。[GitCode](https://gitcode.com/RainFoam0693/JiuLi-Plugin) 为国内加速镜像，方便国内用户安装和更新。

在**机器人根目录**执行，选择一个来源即可。

**GitHub 主仓库（默认）**

```bash
git clone https://github.com/RainFoam0693/JiuLi-Plugin.git plugins/JiuLi-Plugin
pnpm install
```

<details>
<summary><b>使用 GitCode 国内加速镜像</b></summary>

```bash
git clone https://gitcode.com/RainFoam0693/JiuLi-Plugin.git plugins/JiuLi-Plugin
pnpm install
```

</details>

### 03 / 重启并使用

重启机器人，检查后台的 `JiuLi-Plugin 加载完成` 提示。比如 `17/17 个应用` 表示全部加载成功。如果有模块失败，查看上方对应文件名和错误信息。主人权限沿用宿主设置，插件安装器的配置见下文。

发送 `二维码你好`，即可体验二维码生成。

<details>
<summary><b>运行自动化测试（可选）</b></summary>

安装依赖后，在机器人根目录执行以下命令。测试会使用临时目录、本机 HTTP 服务和临时 Git 仓库，无需登录 QQ 或启动机器人。

```bash
pnpm --dir plugins/JiuLi-Plugin test
```

如果当前目录就是插件仓库，直接运行 `pnpm test`。

</details>

<details>
<summary><b>更新插件 / 从旧目录迁移</b></summary>

在机器人根目录更新：

```bash
git -C plugins/JiuLi-Plugin pull --ff-only
pnpm install
```

更新会沿用安装时选择的仓库来源，完成后重启机器人。GitCode 镜像可能存在同步延迟，需要最新改动时可使用 GitHub。

已有实例请先停止机器人，将插件目录改为 `JiuLi-Plugin`，保留目录中的资源文件，并确认只安装了一份插件。

需要切换下载来源时，选择以下一条命令执行即可。

**切换至 GitHub 主仓库：**

```bash
git -C plugins/JiuLi-Plugin remote set-url origin https://github.com/RainFoam0693/JiuLi-Plugin.git
```

**切换至 GitCode 国内镜像：**

```bash
git -C plugins/JiuLi-Plugin remote set-url origin https://gitcode.com/RainFoam0693/JiuLi-Plugin.git
```

</details>

## 指令手册

以下示例中的“路径”“URL”“命令”和“表达式”请替换为实际内容。

### 日常工具

| 功能 | 指令 | 使用说明 |
| :--- | :--- | :--- |
| 生成二维码 | `二维码你好` | 生成文字对应的二维码 |
| 识别二维码 | `识别二维码` / `解析二维码` | 随指令发图、回复图片，或按提示补发图片；本地解码 |
| QQ 账号档案 | `#QQ注册时间12345678` | 支持 @目标，省略目标时查询自己 |
| 个人名片 | `搜Q12345678` | 需要 QQ 适配器支持名片查询 |
| 群名片 | `搜群12345678` | 使用 ICQQ 以外的适配器时仅主人可用 |
| 系统状态 | `系统信息` / `系统信息图片` | 查看系统信息，依赖宿主工具 |
| 系统测试 | `系统测试` | 仅主人可用，会下载并运行外部测试脚本 |

QQ 档案以协议返回的公开资料为准。只有主人私聊机器人时才会显示好友备注。图片生成失败时会改发文字资料。

### 文档与代码 · 主人权限

| 功能 | 指令 | 使用说明 |
| :--- | :--- | :--- |
| Markdown 渲染 | `md路径或URL` | 将文档输出为图片 |
| 代码高亮 | `sc路径或URL` | 渲染代码内容 |
| 代码行段 | `sc10~30路径或URL` | 查看指定行段 |

Markdown 代码块和源码都使用本地语法高亮。查看大文件时可以发送 `sc10~30 plugins/JiuLi-Plugin/index.js`，查看第 10 行到第 30 行。预览远程文件时仍需下载文件。

### 远程管理 · 主人权限

| 功能 | 文本输出 | 图片输出 |
| :--- | :--- | :--- |
| Shell 命令 | `rc命令` | `rcp命令` |
| JavaScript | `rj代码` | `rjp代码` |
| 单条消息表达式 | `dm表达式` | `dmp表达式` |
| 多条消息表达式 | `mm表达式` | `mmp表达式` |
| 转发消息表达式 | `fm表达式` | `fmp表达式` |

文件操作：`文件查看路径` · `文件上传路径` · `文件下载路径`。

脚本执行：`脚本执行命令`，需要宿主环境提供对应安装脚本。远程命令和文件操作均使用宿主的主人权限。

## JM（禁漫）功能

JM 下载、搜索和排行榜共用一份 QQ 白名单。白名单和开关可在**锅巴 → JiuLi-Plugin → JM 插件**配置；主人可按开关决定是否绕过白名单。默认只有机器人主人可用。

| 组件 | 用途 |
| :--- | :--- |
| Python 3 + `jmcomic` | 下载、搜索与排行榜 |
| `img2pdf` | 将下载图片整理成 PDF |
| `qpdf` | 为 PDF 设置作品 ID 密码 |

插件不会自动安装这些系统依赖。下面选择对应系统安装；所有命令都必须能被 **JiuLi 进程**找到。

<details>
<summary><b>macOS</b></summary>

安装 [Homebrew](https://brew.sh/) 和 Python 3（建议使用 JMComic 上游推荐的 Python 3.14），再执行：

```bash
brew install qpdf
python3 -m venv ~/.venvs/jiuli-jm
source ~/.venvs/jiuli-jm/bin/activate
python -m pip install --upgrade pip
python -m pip install jmcomic img2pdf
```

</details>

<details>
<summary><b>Linux（Debian / Ubuntu）</b></summary>

```bash
sudo apt update
sudo apt install -y python3 python3-venv qpdf
python3 -m venv ~/.venvs/jiuli-jm
source ~/.venvs/jiuli-jm/bin/activate
python -m pip install --upgrade pip
python -m pip install jmcomic img2pdf
```

其他发行版请用系统包管理器安装 `qpdf`，再在 Python 虚拟环境中安装 `jmcomic` 和 `img2pdf`。

</details>

<details>
<summary><b>Windows（PowerShell）</b></summary>

先安装 [Python 3.14](https://www.python.org/downloads/)（保留 Python Launcher），然后运行：

```powershell
py -3 -m venv "$env:USERPROFILE\jiuli-jm"
& "$env:USERPROFILE\jiuli-jm\Scripts\python.exe" -m pip install --upgrade pip
& "$env:USERPROFILE\jiuli-jm\Scripts\python.exe" -m pip install jmcomic img2pdf
```

从 [qpdf 官方 Releases](https://github.com/qpdf/qpdf/releases/latest) 安装适合系统架构的 Windows 版本；普通 64 位 Intel / AMD 电脑选 `msvc64` 安装包。将 qpdf 安装目录加入 `PATH`。

</details>

### 检查依赖

```bash
jmcomic --help
img2pdf --help
qpdf --version
```

用安装 `jmcomic` 的 Python 检查模块：

```bash
python -c "from jmcomic import JmOption; print('jmcomic OK')"
```

如果 JiuLi 由服务、启动器或面板启动，交互式终端里的 `PATH` 可能不会传给机器人。请把虚拟环境的 `bin`（Windows 为 `Scripts`）和 `qpdf` 所在目录加入 **JiuLi 启动进程的 PATH**，然后重启 JiuLi。也可以在 `plugins/JiuLi-Plugin/config/JM.yaml` 指定 `pythonCommand` 和 `jmcomicCommand` 的绝对路径；`img2pdf` 与 `qpdf` 仍需在 PATH 中。

插件首次下载时会生成 `config/JMComic.yml`，下载与 PDF 缓存在 `data/JM/`；这些本地配置和数据均已加入 Git 忽略规则。使用指令：`#jm作品ID`、`#jm搜索关键词`、`#jm排行榜`。生成的 PDF 密码为作品 ID。

安装说明参考 [JMComic 上游文档](https://github.com/hect0x7/JMComic-Crawler-Python#安装教程)、[img2pdf 官方安装说明](https://github.com/josch/img2pdf#installation) 和 [qpdf 官方 Windows 安装包说明](https://github.com/qpdf/qpdf/blob/main/README-what-to-download.md)。

## 插件安装器

插件市场从 [功能插件](https://git.yzai.top/api.php?action=function_plugins)、[游戏插件](https://git.yzai.top/api.php?action=game_plugins)、[文游插件](https://git.yzai.top/api.php?action=word_game_plugins) 三个接口读取索引。完整索引缓存 10 分钟。如果某个分类暂时不可用，会保留该分类上次成功获取的内容，1 分钟后再次查询时重试。全部接口都失败且没有缓存时会给出提示。接口地址位于 [Model/PluginApi.js](Model/PluginApi.js) 的 `PLUGIN_SOURCES`。

查看已安装插件时，只读取当前页的本地资料，最多等待远程索引 1.5 秒。列表、切换分支和卸载操作会跳过受保护的插件、隐藏目录以及 `config`、`logs`、`data`、`temp`、`node_modules`。

下载会先写入独立的临时目录，克隆成功并设置好远端地址后才移入正式目录，再安装依赖。同一个插件正在安装、切换分支或卸载时，请等当前操作结束后再发送下一条管理指令。

| 指令 | 用途 |
| :--- | :--- |
| `#插件列表` / `#插件列表2` | 卡片图片展示全部索引，每页 6 项；官机附安装及翻页回调按钮 |
| `#搜索插件关键词` | 图片卡片展示名称、分类、简介与安装指令；支持名称、作者、备注与别名搜索，最多 30 项，每张 6 项 |
| `#安装插件名称` | 按索引名称、目录名或别名安装 |
| `#安装插件仓库地址,分支名` | 从 HTTPS / SSH 仓库克隆，可省略分支 |
| `#已安装插件` / `#已安装插件2` | 图片展示本地插件，每页 6 项；官机支持按钮翻页 |
| `#插件换分支插件名,分支名` | 保留本地改动检查并切换分支 |
| `#插件强制切换分支插件名,分支名` | 丢弃冲突改动并强制切换分支 |
| `#卸载插件目录名` | 删除指定插件目录，保护核心组件及本插件 |
| `#搜索github仓库关键词` / `#搜索gitcode仓库关键词` | 仅搜索索引中对应平台的条目 |
| `#插件管理器重载配置` / `#插件管理器重置配置` | 重载配置 / 备份后恢复默认配置 |

以上指令仅主人可用。安装器使用 Git 克隆并通过 pnpm 安装依赖，安装后重启生效。配置首次使用时生成于 `plugins/JiuLi-Plugin/config/PluginManager.yaml`，可设置安装目录、超时、依赖源和私库认证。默认不填写令牌，配置文件已加入 Git 忽略规则。

在锅巴面板中打开 **JiuLi-Plugin**，可分别配置 GitHub、GitCode、Gitee 的用户名与个人访问令牌。密钥留空保留原值，开启清除开关后保存可删除；已有密钥不回显。可切换 HTTPS / SSH 克隆方式，默认 HTTPS。保存后下次新安装生效：HTTPS 使用这里的用户名与令牌，SSH 使用机器人运行账号的本机 SSH 密钥；已有仓库的远端地址不变。

锅巴的“扩展页面 → 插件仓库”会置顶显示机器人仓库，名称取自根目录 `package.json` 的 `name` 字段。页面可见时每 3 秒检查一次，只重新读取有变化的仓库。点击刷新可重新检查所有仓库。

仓库面板支持单独切换 `origin` 的 HTTPS / SSH 协议，保留原平台、仓库、分支及本地改动。仅支持 GitHub、GitCode、Gitee 的标准单地址配置，地址中的凭据不会显示在列表中。

## 兑换码消息改写

自动识别“兑换码、奖励、有效期说明”的文字或合并转发结果：QQBot 官机合成一条原生 Markdown，每个码保留独立代码块；野机直发保持原输出。无需新增查询指令，原有 `ww兑换码` 继续使用 XWUID 的数据与过滤逻辑。

## 图片日志

> **为 [JiuLi](https://github.com/HL-z7/JiuLi) 适配。** 读取框架日志并复用已启动的浏览器，其他宿主需适配日志路径与浏览器接口。

**本地高亮** · **行号展示** · **关键词筛选** · **内存发送，无临时图片**

| 想查看什么 | 发送指令 |
| :--- | :--- |
| 当天最近的运行记录 | `#图片日志` |
| 最近 50 行运行日志 | `#运行图片日志50` |
| 最近 50 行错误日志 | `#错误图片日志50` |
| 包含“登录”的最近 50 行记录 | `#图片日志50登录` |
| 包含“超时”的错误信息 | `#错误图片日志超时` |

仅主人可用。默认 **100 行**，上限 **1000 行**。从文件末尾向前查找，找到足够多的匹配记录后停止读取，按原有时间顺序展示。

<details>
<summary><b>日志来源与旧脚本迁移</b></summary>

| 类型 | 读取位置 |
| :--- | :--- |
| 运行日志 | `logs/command.YYYY-MM-DD.log`，按北京时间取当天 |
| 错误日志 | `logs/error.log` |

如仍启用 `plugins/example/图片日志.js`，请停用旧脚本后使用本插件，避免相同指令被重复处理。

</details>

## 问题排查

<details>
<summary><b>插件加载失败，或提示找不到模板</b></summary>

确认插件位于 `plugins/JiuLi-Plugin`，没有重复安装；在机器人根目录执行 `pnpm install` 后重启，结合后台错误日志检查。

</details>

<details>
<summary><b>文档、代码或日志无法生成图片</b></summary>

检查宿主 Puppeteer 服务、浏览器、中文字体与模板资源。图片日志依赖 JiuLi 的浏览器接口，日志文件尚未生成时会提示文件不存在。

</details>

<details>
<summary><b>QQ 档案查询不可用</b></summary>

先确认目标 QQ 号正确。使用 ICQQ 时检查资料接口，使用 NapCat / OneBot 时检查 `get_stranger_info` 是否可用。若只能看到部分资料，请检查适配器实际返回了哪些字段。

</details>

<details>
<summary><b>系统工具、脚本执行或依赖安装失败</b></summary>

系统信息和脚本执行需要宿主提供相关工具；运行 Bash 脚本需要可用的 Bash 环境。Windows 如遇原生依赖编译错误，请按报错安装 Microsoft C++ 生成工具。进程被系统终止时，检查内存与交换空间。

</details>

反馈问题时请附上**使用指令、运行环境、相关日志与复现步骤**，并隐藏账号凭据。

[前往 GitHub 提交问题](https://github.com/RainFoam0693/JiuLi-Plugin/issues)

## 开源许可

本项目采用 [GNU GPL v3.0](LICENSE) 开源许可证。

## 致谢

基于 **TimeRainStarSky** 的插件代码框架进行修改扩增。图片日志改编自 **狐** 的脚本，原作者说明保留在代码中。感谢 [JiuLi](https://github.com/HL-z7/JiuLi) 与相关宿主、开源工具的支持。

---

<div align="center">

**JiuLi-Plugin**

常用工具，一处就绪。

[GitHub 主仓库](https://github.com/RainFoam0693/JiuLi-Plugin) · [GitCode 国内镜像](https://gitcode.com/RainFoam0693/JiuLi-Plugin)

</div>
