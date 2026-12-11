// Build: copy src -> dist, minify CSS, obfuscate JS.
const fs = require("fs"), path = require("path");
let JSO = null;
try { JSO = require("javascript-obfuscator"); } catch { console.warn("javascript-obfuscator not installed: copying JS unobfuscated (run npm i, then npm run build)"); }
const src = path.join(__dirname, "src"), out = path.join(__dirname, "dist");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(src)) {
  let data = fs.readFileSync(path.join(src, f));
  if (f.endsWith(".js") && JSO) {
    // Light obfuscation on purpose: control-flow flattening + dead code made the bundle several times bigger
    // and noticeably slower to parse/run (esp. on phones). Names + strings are still scrambled.
    data = JSO.obfuscate(data.toString(), {
      compact: true, simplify: true, identifierNamesGenerator: "mangled", renameGlobals: false, target: "browser",
      controlFlowFlattening: false, deadCodeInjection: false, splitStrings: false, transformObjectKeys: false,
      stringArray: true, stringArrayEncoding: [], stringArrayThreshold: 0.75, stringArrayRotate: true, stringArrayShuffle: true, stringArrayWrappersCount: 1,
    }).getObfuscatedCode();
  } else if (f.endsWith(".css")) {
    data = data.toString().replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*([{}:;,>])\s*/g, "$1").replace(/;}/g, "}").trim();
  } else if (f.endsWith(".html")) {
    data = data.toString().replace(/>\s+</g, "><").trim();
  }
  fs.writeFileSync(path.join(out, f), data);
}
// Self-hosted HLS player for live TV (CSP only allows our own scripts). Safari/iOS play HLS natively without it.
const hls = path.join(__dirname, "node_modules", "hls.js", "dist", "hls.min.js");
if (fs.existsSync(hls)) fs.copyFileSync(hls, path.join(out, "hls.min.js"));
else console.warn("hls.js not installed: live TV only works in browsers with native HLS (run npm i)");
console.log("built ->", out);
