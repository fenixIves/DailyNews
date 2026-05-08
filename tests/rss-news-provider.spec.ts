import { describe, expect, it } from "vitest";

import { buildStandardJson } from "../src/pipelines/build-standard-json";
import { SampleMarketDataProvider } from "../src/providers/market/sample.adapter";
import { RssNewsProvider } from "../src/providers/news/rss.adapter";

const marketsXml = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <item>
      <title><![CDATA[S&amp;P 500 climbs as chip stocks rally on AI optimism]]></title>
      <link>https://www.nasdaq.com/articles/sp500-chip-stocks</link>
      <description><![CDATA[Technology and semiconductor shares led gains while Treasury yields eased.]]></description>
      <pubDate>Wed, 06 May 2026 15:45:00 -0400</pubDate>
    </item>
    <item>
      <title><![CDATA[Wall Street steadies as investors parse Fed rate outlook]]></title>
      <link>https://www.nasdaq.com/articles/fed-rate-outlook</link>
      <description><![CDATA[Stocks were mixed as Treasury yields moved lower ahead of the next inflation print.]]></description>
      <pubDate>Wed, 06 May 2026 13:10:00 -0400</pubDate>
    </item>
    <item>
      <title><![CDATA[Yesterday's market recap]]></title>
      <link>https://www.nasdaq.com/articles/yesterday-recap</link>
      <description><![CDATA[This item should be ignored because it is the wrong trade date.]]></description>
      <pubDate>Tue, 05 May 2026 16:10:00 -0400</pubDate>
    </item>
  </channel>
</rss>`;

const stocksXml = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <item>
      <title><![CDATA[Oil slips and energy shares lag the broader market]]></title>
      <link>https://www.nasdaq.com/articles/oil-energy-lag</link>
      <description><![CDATA[Crude prices softened and the energy sector trailed the S&amp;P 500.]]></description>
      <pubDate>Wed, 06 May 2026 14:05:00 -0400</pubDate>
    </item>
    <item>
      <title><![CDATA[NVIDIA stock jumps after AI server demand outlook improves]]></title>
      <link>https://www.nasdaq.com/articles/nvidia-stock-ai-demand</link>
      <description><![CDATA[NVIDIA shares gained after management highlighted stronger AI infrastructure demand.]]></description>
      <pubDate>Wed, 06 May 2026 15:20:00 -0400</pubDate>
    </item>
  </channel>
</rss>`;

const noisyXml = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <item>
      <title><![CDATA[Westrock Coffee (WEST) Q1 2026 Earnings Transcript]]></title>
      <link>https://www.nasdaq.com/articles/westrock-coffee-west-q1-2026-earnings-transcript</link>
      <description><![CDATA[Read the full transcript published late Friday after the quarterly call.]]></description>
      <pubDate>Fri, 08 May 2026 15:34:20 -0400</pubDate>
    </item>
    <item>
      <title><![CDATA[Cotton Bouncing Early on Friday]]></title>
      <link>https://www.nasdaq.com/articles/cotton-bouncing-early-on-friday</link>
      <description><![CDATA[Cotton futures were firmer in quiet trading.]]></description>
      <pubDate>Fri, 08 May 2026 15:59:47 -0400</pubDate>
    </item>
  </channel>
</rss>`;

describe("RssNewsProvider", () => {
  it("filters same-day RSS items and ranks the most market-relevant drivers", async () => {
    const fetchMock: typeof fetch = async (input) => {
      const url = String(input);

      if (url.includes("markets.xml")) {
        return new Response(marketsXml, {
          status: 200,
          headers: { "Content-Type": "application/rss+xml" }
        });
      }

      if (url.includes("stocks.xml")) {
        return new Response(stocksXml, {
          status: 200,
          headers: { "Content-Type": "application/rss+xml" }
        });
      }

      throw new Error(`Unexpected RSS request: ${url}`);
    };

    const report = buildStandardJson(await new SampleMarketDataProvider().getCloseReport("2026-05-06"));
    const provider = new RssNewsProvider(fetchMock, [
      { category: "Markets", source: "Nasdaq RSS", url: "https://example.com/markets.xml" },
      { category: "Stocks", source: "Nasdaq RSS", url: "https://example.com/stocks.xml" }
    ]);

    const drivers = await provider.findDrivers(report);

    expect(drivers).toHaveLength(4);
    const aiDriver = drivers.find((driver) => driver.title.includes("chip stocks rally"));
    const macroDriver = drivers.find((driver) => driver.title.includes("Fed rate outlook"));
    const sectorDriver = drivers.find((driver) => driver.title.includes("energy shares lag"));
    const stockDriver = drivers.find((driver) => driver.title.includes("NVIDIA stock jumps"));

    expect(aiDriver?.publishedAtEt).toBe("2026-05-06 15:45:00 US/Eastern");
    expect(aiDriver?.category).toBe("sector");
    expect(aiDriver?.note).toContain("AI/半导体");
    expect(macroDriver?.category).toBe("macro");
    expect(sectorDriver?.category).toBe("sector");
    expect(stockDriver?.category).toBe("stock");
    expect(stockDriver?.note).toContain("NVDA");
    expect(drivers.every((driver) => driver.publishedAtEt?.startsWith("2026-05-06"))).toBe(true);
    expect(drivers.some((driver) => driver.title.includes("Yesterday"))).toBe(false);
  });

  it("does not misread generic transcript or Friday headlines as AI-related sector news", async () => {
    const fetchMock: typeof fetch = async () =>
      new Response(noisyXml, {
        status: 200,
        headers: { "Content-Type": "application/rss+xml" }
      });

    const report = buildStandardJson(await new SampleMarketDataProvider().getCloseReport("2026-05-08"));
    const provider = new RssNewsProvider(fetchMock, [
      { category: "Technology", source: "Nasdaq RSS", url: "https://example.com/noisy.xml" }
    ]);

    const drivers = await provider.findDrivers(report);

    expect(drivers).toHaveLength(0);
  });
});
