# 房源日报抓取

这是一个 Node.js 常驻脚本，用于按固定时间抓取松江公租房具体房源列表，保存每日完整快照，并与本地当前时间之前最近的一份历史快照对比，输出新增房源 Markdown 报告。

## 运行要求

- Node.js `18+`

## 安装与启动

先安装依赖：

```bash
npm install
```

如果项目根目录存在 `.env`，脚本启动时会自动读取其中的环境变量，便于本地调试通知配置。

```bash
npm run once
```

立即执行一次抓取并退出，适合联调。

```bash
npm start
```

启动常驻调度进程。脚本会按以下规则执行：

- 每小时整点执行一次
- 每天 `09:20` 必跑一次
- 每天 `09:40` 必跑一次

```bash
npm run run-now
```

启动常驻调度进程，并在启动时先立即执行一次，之后继续按上述规则执行。

## Docker 快速部署

如果你要部署到已有 Docker 的服务器，推荐用“宿主机 `cron` + 一次性容器”的方式，而不是在容器里长期挂一个 Node 进程。

### 目录约定

- `data/snapshots/`：历史快照
- `data/reports/`：新增房源报告
- `logs/`：运行日志

容器运行时会把这两个目录挂载到宿主机，因此重建镜像不会丢历史数据。

### 准备配置

可以先复制一份环境变量模板：

```bash
cp .env.example .env
```

默认情况下：

- 时区为 `Asia/Shanghai`
- 不发送成功通知
- 发送失败通知
- 不启用代理

### 构建镜像

```bash
docker compose build
```

### 手工执行一次

```bash
docker compose run --rm job
```

执行完成后可检查：

- `data/snapshots/`
- `data/reports/`
- `logs/`

### 宿主机 `cron` 推荐写法

先确认服务器上的 `docker` 和 `docker compose` 可用，再用 `crontab -e` 写入：

```cron
0 * * * * cd /path/to/house && /usr/bin/docker compose run --rm job >> logs/house-docker-cron.log 2>&1
20 9 * * * cd /path/to/house && /usr/bin/docker compose run --rm job >> logs/house-docker-cron.log 2>&1
40 9 * * * cd /path/to/house && /usr/bin/docker compose run --rm job >> logs/house-docker-cron.log 2>&1
```

含义：

- 每小时整点跑一次
- 每天 `09:20` 跑一次
- 每天 `09:40` 跑一次

如果服务器上的 `docker` 不在 `/usr/bin/docker`，可以先执行 `which docker` 查实际路径。

### 查看运行结果

```bash
ls data/reports
ls data/snapshots
tail -n 50 logs/$(date +%F).log
```

如果你不方便进容器排查，优先看宿主机这两个位置：

- `logs/house-docker-cron.log`：`cron` 拉起容器本身的输出
- `logs/YYYY-MM-DD.log`：脚本内部的执行日志

### 通知配置

当前优先支持 Telegram Bot 通知，也保留通用 webhook 作为兜底。

### Telegram 配置

1. 在 Telegram 里通过 `@BotFather` 创建一个机器人，拿到 `bot token`
2. 把机器人拉进你的私聊、群组或频道
3. 获取目标 `chat_id`

如果是私聊或普通群组，最简单的方式是先给机器人发一条消息，然后访问：

```text
https://api.telegram.org/bot<你的BOT_TOKEN>/getUpdates
```

在返回结果里查 `chat.id` 即可。

如果你使用的是 Telegram 论坛群组话题，还可以额外配置 `message_thread_id`，只把消息发到指定话题。

在 `.env` 中可配置：

```bash
TZ=Asia/Shanghai
FETCH_PROXY_URL=
HTTP_PROXY=
HTTPS_PROXY=
ALL_PROXY=
NO_PROXY=
NOTIFY_ON_SUCCESS=false
NOTIFY_ON_FAILURE=true
NOTIFY_TIMEOUT_MS=10000
TELEGRAM_BOT_TOKEN=123456:replace-me
TELEGRAM_CHAT_ID=-1001234567890
TELEGRAM_MESSAGE_THREAD_ID=
NOTIFY_WEBHOOK_URL=
NOTIFY_WEBHOOK_HEADERS={"Authorization":"Bearer replace-me"}
```

推荐至少配置这两个值：

- `TELEGRAM_BOT_TOKEN`：BotFather 生成的机器人 token
- `TELEGRAM_CHAT_ID`：接收消息的聊天 ID

可选值：

- `FETCH_PROXY_URL`：抓取与通知统一使用的代理地址，优先级最高，例如 `http://172.17.0.1:7890`
- `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY`：标准代理环境变量，未配置 `FETCH_PROXY_URL` 时使用
- `NO_PROXY`：不走代理的域名列表，逗号分隔，例如 `localhost,127.0.0.1,.sjgzf.cn`
- `TELEGRAM_MESSAGE_THREAD_ID`：Telegram 话题 ID，仅论坛群组需要
- `NOTIFY_ON_SUCCESS`：是否发送成功通知
- `NOTIFY_ON_FAILURE`：是否发送失败通知
- `NOTIFY_TIMEOUT_MS`：通知请求超时时间

发送逻辑优先级如下：

- 如果配置了 `TELEGRAM_BOT_TOKEN` 和 `TELEGRAM_CHAT_ID`，优先走 Telegram Bot API
- 如果 Telegram 未配置，再尝试 `NOTIFY_WEBHOOK_URL`
- 如果两者都没配，则不发送通知

Telegram 成功或失败通知会发送纯文本摘要，内容包括：

- 执行时间
- 成功时的房源总数、新增数量、快照路径、报告路径
- 失败时的执行阶段与错误信息

如果你仍然想接自定义网关，也可以继续配置 webhook。Webhook 请求为 `POST` JSON，包含：

- `event`：`house.job.succeeded` 或 `house.job.failed`
- `runTime`：执行时间
- `text`：可直接转发的纯文本摘要
- 成功时额外带 `totalRooms`、`newRooms`、`snapshotPath`、`reportPath`
- 失败时额外带 `phase`、`errorMessage`

如果未配置 Telegram 或 webhook，则不会发送通知。

### 代理配置

如果服务器本身无法直连 Telegram，但已经在宿主机上准备好了 HTTP 代理，例如 `mihomo` 的 `7890` 端口，可以在 `.env` 中这样配置：

```bash
FETCH_PROXY_URL=http://172.17.0.1:7890
NO_PROXY=localhost,127.0.0.1,.sjgzf.cn
```

说明：

- `FETCH_PROXY_URL` 会同时作用于房源抓取请求和通知请求
- `NO_PROXY` 可用于让国内站点继续直连，例如 `sjgzf.cn`
- Docker 部署时 `docker-compose.yml` 会自动把这些变量传进容器

## 输出目录

- `data/snapshots/`：每日完整快照，文件名例如 `2026-03-09.json`
- `data/reports/`：新增房源报告，文件名例如 `2026-03-09_10-00-00.md`
- `logs/`：运行日志，文件名例如 `2026-03-09.log`

## 快照内容

每日快照会保存：

- 抓取时间
- 当日日期
- 房源总数
- 全部房源明细列表

当前抓取接口为 `https://www.sjgzf.cn/api/api/PStruct/QueryPRoomLst`，抓取的是具体房间维度的数据，例如小区名、房间号、租金、面积、开始/结束时间等。

## 新增判定规则

- 如果存在当前执行时间之前的本地快照，则选择时间上最近的一份作为对比基准
- 对比时以房源 `Id` 作为唯一标识
- 今天有、基准快照里没有的房源，视为新增房源
- 如果没有更早的本地快照，仍会生成报告，但报告会说明当前没有可对比基准

## 注意事项

- 该方案是“脚本内部常驻调度”，终端关闭、进程退出或电脑休眠时不会自动补跑
- 如果你准备放在服务器运行，更推荐使用 `cron` 调 `npm run once`，而不是长期挂一个 Node 进程
- 如果你准备使用 Docker 部署，更推荐宿主机 `cron` 调 `docker compose run --rm job`
- 接口请求内置了失败重试，遇到临时网络抖动或 `5xx`/`429` 状态时会自动重试

## 服务器 `cron` 示例

如果你要放到 Linux 服务器上，推荐先查看将要安装的 `cron` 配置：

```bash
npm run cron:print
```

确认无误后执行：

```bash
npm run cron:install
```

脚本会自动：

- 创建 `logs/` 目录
- 识别当前机器的 `npm` 路径
- 以当前项目路径生成 `cron` 规则
- 覆盖更新本项目对应的 `crontab` 片段

如果你想手动配置，也可以在 `crontab -e` 里写下面三条：

```cron
0 * * * * cd /path/to/house && /usr/bin/npm run once >> logs/house-cron.log 2>&1
20 9 * * * cd /path/to/house && /usr/bin/npm run once >> logs/house-cron.log 2>&1
40 9 * * * cd /path/to/house && /usr/bin/npm run once >> logs/house-cron.log 2>&1
```

含义：

- 每小时整点跑一次
- 每天 `09:20` 跑一次
- 每天 `09:40` 跑一次

如果服务器上 `npm` 路径不同，可以先执行 `which npm` 查看实际路径。
