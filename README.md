# DailyNews

一个面向美股收盘日报的多模型通用骨架项目。它把整条流程拆成四层：

- 数据层：市场数据和新闻线索独立采集并标准化
- 模型层：OpenAI、DeepSeek、Gemini、Anthropic 通过统一 adapter 接口接入
- 编排层：先结构化摘要，再生成中文稿件
- 发布层：Notion、飞书、邮件、CMS 解耦接入

## 当前技术栈

- Node.js 20
- TypeScript
- Fastify
- Zod
- Pino
- Vitest

## 目录重点

- `src/domain`：核心领域模型和 provider 接口
- `src/providers/llm`：多模型 adapter
- `src/providers/market`：市场数据 provider
- `src/providers/news`：新闻/搜索 provider
- `src/providers/publish`：发布 adapter
- `src/pipelines`：收盘流程主编排
- `src/services`：fallback、校验、usage tracking

## 已完成的能力

- 多模型统一接口 `LlmProvider`
- OpenAI / DeepSeek / Gemini / Anthropic adapter 骨架
- 收盘摘要与中文文章两阶段 pipeline
- 调度决策函数，按 `America/New_York` 判断是否该运行
- 本地 sample 行情 provider，可脱离实时市场 API 做联调
- Polygon / Massive 第一版真实行情 adapter，使用 grouped daily summary 生成收盘骨架
- Alpha Vantage 第一版真实行情 adapter，使用 ETF proxy 生成收盘骨架
- 免费 RSS 新闻驱动 provider，基于 Nasdaq 官方 RSS feed 抽取同交易日的重要市场/板块新闻
- Alpha Vantage 本地缓存，重复跑同一交易日不会重复消耗行情请求额度
- Polygon / Massive 本地缓存，重复跑同一交易日不会重复消耗行情请求额度
- 本地 Markdown 发布器，可直接落盘验证生成结果
- 发布层接口与 Notion/飞书/邮件/CMS 占位实现

## 还需要继续补的部分

- Polygon / Massive 的 production 级映射
  目前已能基于 grouped daily summary 生成完整收盘骨架，但指数和 VIX 仍是 ETF proxy
- Alpha Vantage 的 production 级映射
  目前已能拉取收盘价、板块 ETF、top gainers/losers/most active，但大盘指数与宽度仍是 proxy/派生值
- 更丰富的新闻源与去重策略
- 持久化存储
- 发布器真实 API 写入
- 运行监控与告警

## 快速开始

1. 安装依赖

```bash
pnpm install
```

2. 配置环境变量

```bash
cp .env.example .env
```

3. 至少配置一个 LLM key

```bash
OPENAI_API_KEY=...
```

4. 启动服务

```bash
pnpm dev
```

5. 触发收盘流水线

默认会使用 `sample` 行情数据，并把 Markdown 写到 `output/reports/`。

```bash
pnpm run:close-report -- 2026-05-06
```

如果你想喂自定义样本 JSON：

```bash
SAMPLE_REPORT_FILE=./fixtures/sample-close-report.json pnpm run:close-report -- 2026-05-06
```

如果要改成 Alpha Vantage：

```bash
MARKET_DATA_PROVIDER=alpha_vantage
ALPHA_VANTAGE_API_KEY=...
ALPHA_VANTAGE_PLAN=free
```

同一交易日的 Alpha Vantage 原始快照会默认缓存到 `output/cache/market-data/`，这样你反复重跑同一天的文案生成，不会重复消耗免费额度。

Alpha 免费模式下会默认关闭 `mag7`，把首次新交易日抓取控制在约 `22` 次请求；如果你后面升级到更高额度，或者愿意手动多抓 7 次，可显式打开：

```bash
ALPHA_VANTAGE_ENABLE_MAG7=true
```

如果要改成 Polygon / Massive：

```bash
MARKET_DATA_PROVIDER=polygon
POLYGON_API_KEY=...
```

Polygon / Massive 的 grouped daily 原始快照也会默认缓存到 `output/cache/market-data/`。

新闻层默认会尝试读取免费的 Nasdaq 官方 RSS feed，不需要额外付费；如果当天没有命中与市场结构高度相关、且发布时间属于同一个美东交易日的新闻，报告里的新闻区块会留空。

## 模型路由设计

默认路由在 `src/app/config.ts`：

- `summary`：优先便宜稳定模型
- `article`：优先更强的成文模型

你后面可以把模型改成：

- `openai:gpt-5.4-mini`
- `deepseek:deepseek-chat`
- `gemini:gemini-2.5-flash`
- `anthropic:claude-3-7-sonnet-latest`

## 下一步建议

1. 继续把 `PolygonMarketDataProvider` 接到真实 endpoint，或者把 Alpha Vantage 的 proxy 版升级成 production 版
2. 继续扩展新闻层，例如在免费 RSS 之外再增加 Tavily 或 OpenAI web search 作为可选增强
3. 再接入一个真实发布目标，Notion 或飞书都可以放在第二阶段
