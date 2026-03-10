import fetch from "node-fetch";
import { ProxyAgent } from "proxy-agent";

const agentCache = new Map();

function readFirstEnv(names) {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) {
      return value;
    }
  }

  return "";
}

function getNoProxyRules() {
  const raw = readFirstEnv(["NO_PROXY", "no_proxy"]);
  if (!raw) {
    return [];
  }

  return raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function shouldBypassProxy(targetUrl) {
  const rules = getNoProxyRules();
  if (rules.length === 0) {
    return false;
  }

  const hostname = targetUrl.hostname.toLowerCase();
  const hostWithPort = `${hostname}:${targetUrl.port || (targetUrl.protocol === "https:" ? "443" : "80")}`;

  return rules.some((rule) => {
    if (rule === "*") {
      return true;
    }

    if (rule.includes(":")) {
      return rule === hostWithPort;
    }

    const normalizedRule = rule.startsWith(".") ? rule.slice(1) : rule;
    return hostname === normalizedRule || hostname.endsWith(`.${normalizedRule}`);
  });
}

function getProxyUrl(targetUrl) {
  if (shouldBypassProxy(targetUrl)) {
    return "";
  }

  const fetchProxyUrl = readFirstEnv(["FETCH_PROXY_URL"]);
  if (fetchProxyUrl) {
    return fetchProxyUrl;
  }

  if (targetUrl.protocol === "https:") {
    return readFirstEnv(["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"]);
  }

  if (targetUrl.protocol === "http:") {
    return readFirstEnv(["HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"]);
  }

  return readFirstEnv(["ALL_PROXY", "all_proxy"]);
}

function getAgent(proxyUrl) {
  if (!agentCache.has(proxyUrl)) {
    agentCache.set(proxyUrl, new ProxyAgent(proxyUrl));
  }

  return agentCache.get(proxyUrl);
}

export async function fetchWithProxy(url, options = {}) {
  const targetUrl = url instanceof URL ? url : new URL(String(url));
  const proxyUrl = getProxyUrl(targetUrl);

  if (!proxyUrl || options.agent) {
    return fetch(url, options);
  }

  return fetch(url, {
    ...options,
    agent: getAgent(proxyUrl)
  });
}
