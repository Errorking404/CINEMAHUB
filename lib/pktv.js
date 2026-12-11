"use strict";
// Pakistani live TV: news + drama/entertainment/movies/kids/music/sports/religious/documentary.
// Data comes from the "Old Studio TV" source (channels.json + its stream map). Only https .m3u8 URLs whose
// origin is in that project's host allow-list are ever returned or fetched.
const data = require("../data/channels.json");
const { cleanText, safeUrl } = require("./util");

const ORIGINS = new Set(data.hosts);

// Streams use port 8087, which the generic safeUrl() rejects, so validate against the exact origin allow-list here.
function streamUrl(u) {
  try {
    const x = new URL(String(u));
    if (x.protocol !== "https:" || x.username || x.password || !ORIGINS.has(x.origin) || !/\.m3u8$/i.test(x.pathname)) return "";
    return x.href;
  } catch { return ""; }
}

const ALL = data.channels.map((c) => {
  const url = streamUrl(c.url);
  if (!url) return null;
  return { id: cleanText(c.id, 60), title: cleanText(c.title, 60), logo: safeUrl(c.logo), group: c.group === "news" ? "news" : "entertainment", category: cleanText(c.category, 30) || "Other", url };
}).filter((c) => c && c.id && c.title);

const strip = ({ group, ...c }) => c;
module.exports = {
  channels: (group) => ALL.filter((c) => c.group === group).map(strip),
  find: (id) => ALL.find((c) => c.id === id) || null,
  all: () => ALL,
};
