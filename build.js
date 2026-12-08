/* 构建脚本：src.html + vendor/glass-figure.js + figure_sheet.webp → 自包含 index.html */
const fs = require("fs");
const path = require("path");
const dir = __dirname;

let html = fs.readFileSync(path.join(dir, "src.html"), "utf8");
let gf = fs.readFileSync(path.join(dir, "vendor/glass-figure.js"), "utf8");
const webp = fs.readFileSync(path.join(dir, "figure_sheet.webp"));

/* 图集内嵌：DEF_SRC 指向外部文件 → base64 data URI（保留外链失败回退内嵌的机制） */
const b64 = webp.toString("base64");
if (!gf.includes('var DEF_SRC = "./figure_sheet.webp";')) throw new Error("DEF_SRC pattern not found in glass-figure.js");
gf = gf.replace('var DEF_SRC = "./figure_sheet.webp";',
  'var DEF_SRC = "data:image/webp;base64,__WEBP_B64__";');

if (gf.includes("</script")) throw new Error("component code contains </script>");

const runtime = "<script>\n" + gf + "\n</script>";
html = html.split("<!--GF_RUNTIME-->").join(runtime);
html = html.split("__WEBP_B64__").join(b64);

if (html.includes("<!--GF_RUNTIME-->") || html.includes("__WEBP_B64__")) throw new Error("token not replaced");
fs.writeFileSync(path.join(dir, "index.html"), html);
console.log("built index.html:", (html.length / 1024).toFixed(1), "KB");
