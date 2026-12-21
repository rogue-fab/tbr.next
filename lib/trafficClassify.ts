// lib/trafficClassify.ts
//
// Pure, edge-safe request classification shared by middleware.ts (Edge runtime)
// and the Node analytics routes. No imports, no I/O, no Node APIs: just string
// tests, so it costs microseconds per request.
//
// IMPORTANT: user-agent strings are self-reported. A request that SAYS it is
// Googlebot is only "UA-claimed Googlebot"; verifying it needs a reverse-DNS
// lookup we deliberately don't do on the hot path. The dashboard labels these
// as claims, and flags obvious fakes (e.g. "Googlebot" from outside the US).

export type BotCategory =
  | "search" // search-engine crawlers (Googlebot, Bingbot, ...)
  | "ai" // AI training / answer-engine crawlers (GPTBot, ClaudeBot, ...)
  | "seo" // SEO / backlink tools (Ahrefs, Semrush, ...)
  | "social" // link-preview fetchers (Slack, Facebook, Discord, ...)
  | "monitor" // uptime monitors and performance tools
  | "headless" // automated real browsers (HeadlessChrome, Puppeteer, ...)
  | "script" // HTTP libraries / scrapers (curl, python-requests, ...)
  | "scanner" // vulnerability / internet-wide scanners
  | "unknown_bot" // says "bot"/"crawler"/"spider" but isn't one we know
  | "empty_ua" // no user-agent at all
  | "human"; // looks like a normal browser (not proof of a human!)

export type UaClass = { category: BotCategory; name: string; suspicious?: string };

// Order matters: first match wins. Patterns are case-insensitive.
const BOT_RULES: [RegExp, BotCategory, string][] = [
  // AI crawlers / AI user agents
  [/GPTBot/i, "ai", "GPTBot (OpenAI)"],
  [/ChatGPT-User/i, "ai", "ChatGPT-User (OpenAI)"],
  [/OAI-SearchBot/i, "ai", "OAI-SearchBot (OpenAI)"],
  [/ClaudeBot/i, "ai", "ClaudeBot (Anthropic)"],
  [/Claude-(User|SearchBot)/i, "ai", "Claude-User/Search (Anthropic)"],
  [/anthropic-ai/i, "ai", "anthropic-ai"],
  [/PerplexityBot/i, "ai", "PerplexityBot"],
  [/Perplexity-User/i, "ai", "Perplexity-User"],
  [/CCBot/i, "ai", "CCBot (Common Crawl)"],
  [/Bytespider/i, "ai", "Bytespider (ByteDance)"],
  [/Amazonbot/i, "ai", "Amazonbot"],
  [/meta-externalagent|meta-externalfetcher|FacebookBot/i, "ai", "Meta AI crawler"],
  [/cohere-ai|cohere-training/i, "ai", "Cohere"],
  [/Diffbot/i, "ai", "Diffbot"],
  [/YouBot/i, "ai", "YouBot"],
  [/MistralAI-User/i, "ai", "MistralAI-User"],
  [/Google-CloudVertexBot|GoogleOther|Google-Extended/i, "ai", "Google AI/other crawler"],
  [/Applebot-Extended/i, "ai", "Applebot-Extended"],
  [/Timpibot|ImagesiftBot|omgili|Kangaroo Bot|PanguBot|Ai2Bot|DuckAssistBot/i, "ai", "Other AI crawler"],
  // Search engines
  [/Googlebot|Google-InspectionTool|Storebot-Google|AdsBot-Google|Mediapartners-Google|APIs-Google/i, "search", "Googlebot"],
  [/bingbot|BingPreview|msnbot|adidxbot/i, "search", "Bingbot"],
  [/DuckDuckBot|DuckDuckGo-Favicons/i, "search", "DuckDuckBot"],
  [/YandexBot|YandexImages|Yandex\//i, "search", "YandexBot"],
  [/Baiduspider/i, "search", "Baiduspider"],
  [/Applebot/i, "search", "Applebot"],
  [/Slurp/i, "search", "Yahoo Slurp"],
  [/PetalBot/i, "search", "PetalBot (Huawei)"],
  [/SeznamBot|Qwantify|Qwantbot|MojeekBot|Sogou|Yeti\/|coccocbot|Exabot/i, "search", "Other search engine"],
  // SEO tools
  [/AhrefsBot|AhrefsSiteAudit/i, "seo", "AhrefsBot"],
  [/SemrushBot|SiteAuditBot|SplitSignalBot/i, "seo", "SemrushBot"],
  [/MJ12bot/i, "seo", "MJ12bot (Majestic)"],
  [/DotBot|rogerbot/i, "seo", "Moz (DotBot/rogerbot)"],
  [/Screaming Frog/i, "seo", "Screaming Frog"],
  [/serpstatbot|BLEXBot|DataForSeoBot|Barkrowler|SEOkicks|linkdexbot|MegaIndex|SEOlyt|SeekportBot|Seekport/i, "seo", "Other SEO tool"],
  // Social / link previews
  [/facebookexternalhit|facebookcatalog/i, "social", "Facebook preview"],
  [/Twitterbot/i, "social", "X/Twitter preview"],
  [/LinkedInBot/i, "social", "LinkedIn preview"],
  [/Slackbot|Slack-ImgProxy/i, "social", "Slack preview"],
  [/Discordbot/i, "social", "Discord preview"],
  [/WhatsApp/i, "social", "WhatsApp preview"],
  [/TelegramBot/i, "social", "Telegram preview"],
  [/Pinterest/i, "social", "Pinterest"],
  [/redditbot/i, "social", "Reddit preview"],
  [/SkypeUriPreview|Iframely|Embedly|vkShare|Mastodon|Bluesky|Cardyb/i, "social", "Other link preview"],
  // Monitors & performance tools
  [/UptimeRobot/i, "monitor", "UptimeRobot"],
  [/Pingdom/i, "monitor", "Pingdom"],
  [/StatusCake|Better ?Uptime|BetterStack|Site24x7|Freshping|HetrixTools|Uptime-Kuma|Checkly|DatadogSynthetics|NewRelicPinger|monitoring/i, "monitor", "Uptime monitor"],
  [/Chrome-Lighthouse|Lighthouse|PageSpeed|GTmetrix|WebPageTest|PTST/i, "monitor", "Lighthouse / speed test"],
  [/vercel-(screenshot|favicon)|Vercelbot/i, "monitor", "Vercel"],
  // Headless / automation
  [/HeadlessChrome/i, "headless", "HeadlessChrome"],
  [/PhantomJS/i, "headless", "PhantomJS"],
  [/Puppeteer|Playwright|Selenium|webdriver|Cypress|electron/i, "headless", "Automation framework"],
  // Scanners (hostile or internet-wide survey)
  [/zgrab|masscan|nmap|nikto|sqlmap|nuclei|wpscan|dirbuster|gobuster|ffuf|feroxbuster|acunetix|netsparker|openvas|Nessus/i, "scanner", "Vulnerability scanner"],
  [/Expanse|CensysInspect|InternetMeasurement|l9explore|l9tcpid|Palo Alto|xpanse|ModatScanner|BitSightBot|Odin|SurdotlyBot|Shodan|LeakIX|NetcraftSurveyAgent/i, "scanner", "Internet-wide scanner"],
  // Scripts / HTTP libraries
  [/^curl\/|\bcurl\//i, "script", "curl"],
  [/Wget/i, "script", "wget"],
  [/python-requests|python-urllib|aiohttp|httpx|Python\//i, "script", "Python script"],
  [/Go-http-client|Go\s?http/i, "script", "Go script"],
  [/node-fetch|axios|undici|got \(|Node\.js/i, "script", "Node.js script"],
  [/okhttp|Java\/|Apache-HttpClient|Jakarta/i, "script", "Java script"],
  [/libwww-perl|Ruby|PHP\/|Guzzle|Scrapy|PostmanRuntime|Insomnia|HTTPie|winhttp|WinHttp|Dalvik/i, "script", "Other HTTP library"],
  // Generic
  [/bot\b|bot\/|crawler|spider|crawl|scraper|fetcher|archive\.org_bot|ia_archiver/i, "unknown_bot", "Unidentified bot"],
];

/** Classify a user-agent string. Cheap enough for every request. */
export function classifyUa(uaRaw: string | null | undefined, country?: string | null): UaClass {
  const ua = (uaRaw ?? "").trim();
  if (!ua) return { category: "empty_ua", name: "(no user-agent)" };
  for (const [re, category, name] of BOT_RULES) {
    if (re.test(ua)) {
      // Real Googlebot/Bingbot crawl overwhelmingly from US networks. A claim
      // coming from elsewhere is very likely an impostor using the name.
      if ((name === "Googlebot" || name === "Bingbot") && country && country !== "US") {
        return { category, name, suspicious: "claims_major_bot_outside_us" };
      }
      return { category, name };
    }
  }
  // Looks like a browser. Flag a few cheap tells of scripted traffic.
  if (!/Mozilla\/5\.0/.test(ua)) return { category: "human", name: "Non-standard browser", suspicious: "non_mozilla" };
  const chrome = /Chrome\/(\d+)/.exec(ua);
  if (chrome && Number(chrome[1]) < 100 && !/Edg|OPR|SamsungBrowser|YaBrowser/i.test(ua)) {
    return { category: "human", name: "Outdated Chrome claim", suspicious: "stale_ua" };
  }
  return { category: "human", name: browserFamily(ua) };
}

export function browserFamily(ua: string): string {
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/SamsungBrowser/.test(ua)) return "Samsung Internet";
  if (/Firefox\/|FxiOS/.test(ua)) return "Firefox";
  if (/CriOS|Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Other";
}

export function osFamily(ua: string): string {
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Windows";
  if (/Mac OS X|Macintosh/.test(ua)) return "macOS";
  if (/CrOS/.test(ua)) return "ChromeOS";
  if (/Linux/.test(ua)) return "Linux";
  return "Other";
}

export function deviceClass(ua: string): "mobile" | "tablet" | "desktop" {
  if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(ua)) return "tablet";
  if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) return "mobile";
  return "desktop";
}

// ---------------------------------------------------------------------------
// Probe / attack detection (path + query string). Returns a short kind label.

const PROBE_RULES: [RegExp, string][] = [
  [/\/wp-(admin|login|content|includes|json)|\/wordpress\b|wlwmanifest/i, "probe_wordpress"],
  [/xmlrpc\.php/i, "probe_xmlrpc"],
  [/\/\.env\b|\.env\.(local|prod|bak|old)|\/\.aws\/|\/\.ssh\/|credentials|secrets?\.(json|ya?ml)|\/config\.(json|ya?ml|php)/i, "probe_secrets"],
  [/\/\.git\b|\/\.svn\b|\/\.hg\b|\/\.DS_Store/i, "probe_vcs"],
  [/phpmyadmin|\/pma\b|adminer|\/mysql\b|\/sqlite/i, "probe_dbadmin"],
  [/\.(php\d?|phtml|asp|aspx|jsp|cgi|pl|sh)(\/|$|\?)/i, "probe_script_ext"],
  [/\/cgi-bin\/|\/HNAP1|\/boaform|\/GponForm|\/setup\.cgi|\/shell\b|\/vendor\/phpunit|\/actuator\b|\/server-status|\/solr\/|\/jenkins|\/manager\/html|\/owa\/|\/autodiscover|\/ecp\/|\/remote\/login|\/\+CSCOE\+/i, "probe_infra"],
  [/\.(sql|bak|old|orig|swp|tar|tgz|gz|zip|7z|rar|db|sqlite3?|log)(\?|$)/i, "probe_backup"],
];

const INJECTION_RULES: [RegExp, string][] = [
  [/union(\s|\+|%20|\/\*.*\*\/)+(all(\s|\+|%20)+)?select|\bor\b(\s|\+|%20)+['"]?\d+['"]?(\s|\+|%20)*=(\s|\+|%20)*['"]?\d|information_schema|sleep\(\s*\d|benchmark\(|waitfor(\s|\+|%20)+delay|pg_sleep|extractvalue\(|updatexml\(|';(\s|\+|%20)*(drop|select|insert|update|delete)\b/i, "sqli"],
  [/<script|%3Cscript|javascript:|onerror\s*=|onload\s*=|<svg[^>]*on\w+=|<img[^>]*on\w+=|alert\(|document\.cookie|%3Csvg/i, "xss"],
  [/\.\.\/|\.\.%2f|%2e%2e%2f|%2e%2e\/|\.\.\\|\/etc\/passwd|win\.ini|boot\.ini/i, "traversal"],
  [/\$\{jndi:|%24%7Bjndi|\$\{\$\{|\{\{.*\}\}|<\?php|%3C%3Fphp|;\s*(wget|curl)\s|\|\s*(sh|bash)\b|`[^`]*`|\$\([^)]*\)/i, "rce_template"],
];

/** Returns an attack/probe kind for this request, or null. */
export function classifyAttack(pathname: string, search: string): string | null {
  for (const [re, kind] of PROBE_RULES) if (re.test(pathname)) return kind;
  if (search && search.length > 1) {
    let q = search;
    try {
      q = decodeURIComponent(search.replace(/\+/g, " "));
    } catch {
      /* keep raw */
    }
    for (const [re, kind] of INJECTION_RULES) if (re.test(q) || re.test(search)) return kind;
    if (search.length > 2000) return "oversized_query";
  }
  for (const [re, kind] of INJECTION_RULES) {
    if (kind !== "rce_template" && re.test(pathname)) return kind;
  }
  return null;
}

/** Human-readable labels for the dashboard. */
export const ATTACK_LABELS: Record<string, string> = {
  probe_wordpress: "WordPress probes (/wp-admin, /wp-login…)",
  probe_xmlrpc: "xmlrpc.php probes",
  probe_secrets: "Secret-file probes (.env, .aws, config)",
  probe_vcs: "Source-control probes (.git, .svn)",
  probe_dbadmin: "Database-admin probes (phpMyAdmin…)",
  probe_script_ext: "Script probes (.php, .asp, .jsp…)",
  probe_infra: "Router / server exploit probes",
  probe_backup: "Backup / dump file probes (.sql, .zip…)",
  sqli: "SQL injection attempts",
  xss: "Cross-site scripting (XSS) attempts",
  traversal: "Path traversal (../, /etc/passwd)",
  rce_template: "Code / template injection (log4j, ${…})",
  oversized_query: "Oversized query strings",
  flood: "Floods (one source, very fast)",
  admin_login_fail: "Failed admin logins",
  admin_probe: "Admin API hits without a session",
  beacon_abuse: "Analytics-beacon abuse",
  bad_beacon: "Malformed analytics beacons",
  fake_bot: "Fake search-bot claims",
  scanner_ua: "Known scanner tools",
};

export const CATEGORY_LABELS: Record<BotCategory, string> = {
  search: "Search engines",
  ai: "AI crawlers",
  seo: "SEO tools",
  social: "Link previews",
  monitor: "Monitors & speed tests",
  headless: "Headless browsers",
  script: "Scripts & scrapers",
  scanner: "Scanners",
  unknown_bot: "Unidentified bots",
  empty_ua: "No user-agent",
  human: "Browsers",
};

/** "Known good" for the dashboard's good-vs-suspicious split. */
export function isKnownGoodCategory(c: BotCategory): boolean {
  return c === "search" || c === "ai" || c === "seo" || c === "social" || c === "monitor";
}
