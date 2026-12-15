import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const errors = [];
let pageCount = 0;
const stylesheet = readFileSync(path.join(root, "styles.css"));
const stylesheetName = `styles.${createHash("sha256").update(stylesheet).digest("hex").slice(0,16)}.css`;
if (!existsSync(path.join(root, stylesheetName)) || !readFileSync(path.join(root, stylesheetName)).equals(stylesheet)) errors.push("Missing or mismatched versioned stylesheet");
if (!stylesheet.toString().includes("--paper:#ffffff")) errors.push("Expected pure white background");

function walk(directory) {
  for (const entry of readdirSync(directory)) {
    const file = path.join(directory, entry);
    if (statSync(file).isDirectory()) { walk(file); continue; }
    if (!file.endsWith(".html")) continue;
    pageCount += 1;
    const html = readFileSync(file, "utf8");
    if (!file.endsWith(path.join("admin", "index.html")) && !html.includes("<main id=\"content\">")) errors.push(`${file}: missing main content landmark`);
    if (!file.endsWith(path.join("admin", "index.html")) && !html.includes(`href="/${stylesheetName}"`)) errors.push(`${file}: missing versioned stylesheet`);
    if (!html.includes("<title>")) errors.push(`${file}: missing title`);
    for (const match of html.matchAll(/href="(\/[^"]*)"/g)) {
      const href = match[1].split(/[?#]/)[0];
      if (href === "/styles.css") continue;
      const target = path.join(root, href);
      const valid = existsSync(target) && (statSync(target).isFile() || existsSync(path.join(target, "index.html")));
      if (!valid) errors.push(`${file}: broken internal link ${href}`);
    }
  }
}

walk(root);
const frForm = readFileSync(path.join(root,"contribute","index.html"),"utf8");
const enForm = readFileSync(path.join(root,"en","contribute","index.html"),"utf8");
for (const [html,lang,label,help] of [[frForm,"fr","Envoyer la contribution","Aucun compte n’est nécessaire."],[enForm,"en","Send contribution","No account is required."]]) {
  if (!html.includes(`data-language="${lang}"`) || !html.includes(label) || !html.includes(help) || !html.includes("data-challenge") || !html.includes("https://contributions.filmada.org/submit")) errors.push("Invalid contribution form: "+lang);
  const script=html.match(/src="\/(site\.[a-f0-9]{16}\.js)"/);
  if (!script || !existsSync(path.join(root,script[1]))) errors.push("Missing versioned contribution script: "+lang);
}
if (existsSync(path.join(root,"contribution-check"))) errors.push("Temporary contribution test page must not ship");
if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
console.log(`Validated ${pageCount} generated pages and their internal links.`);
