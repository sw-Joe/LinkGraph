import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";
export async function scrape(url: string) {
    const response = await fetch(url, {
        headers: { "user-agent": "LinkGraph/1.0 (+bookmark reader)" },
        signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`HTTP_${response.status}`);
    const html = await response.text(),
        doc = new JSDOM(html, { url }).window.document,
        article = new Readability(doc).parse();
    if (!article) throw new Error("ERR_JAVASCRIPT_REQUIRED");
    return {
        title: article.title || new URL(url).hostname,
        content: article.textContent || "",
    };
}
