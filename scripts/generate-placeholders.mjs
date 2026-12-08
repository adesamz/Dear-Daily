// Generates art-directed SVG placeholder illustrations (clearly NOT product photography).
// Replace them with real photography via Admin → Media. Run: node scripts/generate-placeholders.mjs
import { writeFileSync, mkdirSync } from "node:fs";

const out = new URL("../public/placeholders/", import.meta.url);
mkdirSync(out, { recursive: true });

const flavours = {
  vanilla: { bg: "#FFF3DF", fill: "#F6E7C8", swirl: "#E9CF9E", fruit: null, accent: "#C9A46A" },
  strawberry: { bg: "#FBE5E7", fill: "#F7D4DA", swirl: "#E07A93", fruit: "strawberry", accent: "#C65678" },
  blueberry: { bg: "#ECE9F6", fill: "#DCD8EE", swirl: "#6F6AA8", fruit: "blueberry", accent: "#4B467F" },
  natural: { bg: "#F3F0E8", fill: "#FBF8F2", swirl: "#E6DFD2", fruit: null, accent: "#8E8371" },
  mango: { bg: "#FFF0D2", fill: "#FBE2B0", swirl: "#F2B84B", fruit: "mango", accent: "#C98A12" },
  coconut: { bg: "#EFF3E4", fill: "#F7F4EC", swirl: "#DCE8BE", fruit: "coconut", accent: "#547A59" },
};

const strawberry = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="M0 -26 C22 -26 30 -6 22 14 C14 32 -14 32 -22 14 C-30 -6 -22 -26 0 -26Z" fill="#D8324F"/>
  <g fill="#FCE6A6">${[[-10,-8],[6,-12],[12,4],[-4,6],[-14,10],[4,18],[0,-2]].map(([a,b])=>`<ellipse cx="${a}" cy="${b}" rx="1.6" ry="2.4"/>`).join("")}</g>
  <path d="M-14 -24 L-4 -30 L0 -38 L4 -30 L14 -24 L4 -24 L0 -18 L-4 -24Z" fill="#4E8A3E"/></g>`;
const blueberry = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><circle r="15" fill="#3E4A8C"/><circle r="15" fill="url(#bb)"/>
  <path d="M-4 -12 L0 -6 L4 -12 L2 -4 L-2 -4Z" fill="#26305E"/></g>`;
const mango = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s}) rotate(-20)"><path d="M0 -30 C26 -30 34 4 18 22 C6 34 -22 30 -24 8 C-26 -14 -18 -30 0 -30Z" fill="#F4A62A"/>
  <path d="M-8 -22 C4 -26 14 -18 16 -8" stroke="#FFD27A" stroke-width="5" fill="none" stroke-linecap="round"/></g>`;
const coconut = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><circle r="28" fill="#7A5236"/><circle r="21" fill="#FBF7EF"/></g>`;
const fruitFns = { strawberry, blueberry, mango, coconut };

let clipN = 0;
function jar({ fill, swirl }, cx = 300, cy = 330, w = 220, h = 270) {
  const x = cx - w / 2, y = cy - h / 2;
  const clip = `jarclip${clipN++}`;
  return `
  <ellipse cx="${cx}" cy="${y + h + 14}" rx="${w * 0.62}" ry="16" fill="#43283D" opacity=".10"/>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="34" fill="#ffffff" opacity=".55"/>
  <clipPath id="${clip}"><rect x="${x + 10}" y="${y + 40}" width="${w - 20}" height="${h - 50}" rx="26"/></clipPath>
  <g clip-path="url(#${clip})">
    <rect x="${x}" y="${y + 70}" width="${w}" height="${h}" fill="${fill}"/>
    <path d="M${x} ${y + 120} C ${x + 60} ${y + 90}, ${x + 120} ${y + 150}, ${x + w} ${y + 110} L ${x + w} ${y + 150} C ${x + 140} ${y + 190}, ${x + 70} ${y + 140}, ${x} ${y + 170}Z" fill="${swirl}" opacity=".85"/>
    <path d="M${x} ${y + 210} C ${x + 80} ${y + 180}, ${x + 150} ${y + 240}, ${x + w} ${y + 200} L ${x + w} ${y + 230} C ${x + 130} ${y + 260}, ${x + 70} ${y + 220}, ${x} ${y + 250}Z" fill="${swirl}" opacity=".55"/>
    <path d="M${x} ${y + 72} C ${x + 50} ${y + 56}, ${x + 110} ${y + 86}, ${x + w} ${y + 66} L ${x + w} ${y + 90} L ${x} ${y + 90}Z" fill="#fff" opacity=".9"/>
  </g>
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="34" fill="none" stroke="#43283D" stroke-opacity=".18" stroke-width="3"/>
  <rect x="${x + 18}" y="${y + 52}" width="14" height="${h - 90}" rx="7" fill="#fff" opacity=".55"/>
  <rect x="${x - 8}" y="${y - 30}" width="${w + 16}" height="42" rx="14" fill="#43283D"/>
  <rect x="${x + 22}" y="${y - 22}" width="${w - 44}" height="6" rx="3" fill="#fff" opacity=".18"/>`;
}

const defs = `<defs><radialGradient id="bb" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#9AA6E0" stop-opacity=".7"/><stop offset=".5" stop-color="#3E4A8C" stop-opacity="0"/></radialGradient></defs>`;
const label = (text, w = 600, y = 580) => `<text x="${w / 2}" y="${y}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="13" letter-spacing="2" fill="#43283D" opacity=".45">${text}</text>`;

for (const [name, f] of Object.entries(flavours)) {
  const fruits = f.fruit ? [fruitFns[f.fruit](470, 470, 1.4), fruitFns[f.fruit](140, 500, 1.0), fruitFns[f.fruit](500, 140, 0.8)].join("") : "";
  writeFileSync(new URL(`jar-${name}.svg`, out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" role="img" aria-label="Illustrated ${name} yoghurt jar (placeholder artwork)">${defs}
  <rect width="600" height="600" fill="${f.bg}"/><circle cx="300" cy="300" r="230" fill="#fff" opacity=".45"/>${jar(f)}${fruits}${label("PLACEHOLDER ARTWORK")}</svg>`);
}

const category = (name, colors, inner) => writeFileSync(new URL(`category-${name}.svg`, out),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 750" role="img" aria-label="${name} category (placeholder artwork)">${defs}<rect width="600" height="750" fill="${colors}"/>${inner}${label("PLACEHOLDER ARTWORK").replace('y="580"', 'y="728"')}</svg>`);
category("yoghurt", "#FBE5E7", `<g transform="translate(0 70)">${jar(flavours.strawberry, 300, 330)}${strawberry(470, 500, 1.5)}${strawberry(130, 520, 1.1)}</g>`);
category("greek", "#DCE8BE", `<g transform="translate(0 70)">${jar(flavours.natural, 300, 330, 240, 240)}${blueberry(150, 520, 1.3)}${blueberry(190, 545, 1)}</g>`);
category("bundles", "#EFE3EC", `<g transform="translate(-60 120) scale(.75)">${jar(flavours.mango, 300, 330)}</g><g transform="translate(150 120) scale(.75)">${jar(flavours.blueberry, 300, 330)}</g><g transform="translate(40 250) scale(.8)">${jar(flavours.strawberry, 300, 330)}</g>`);

const bundle = (name, list, bg) => writeFileSync(new URL(`bundle-${name}.svg`, out),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" role="img" aria-label="${name} bundle (placeholder artwork)">${defs}<rect width="600" height="600" fill="${bg}"/>
  ${list.map((fl, i) => `<g transform="translate(${-190 + i * 190} ${60}) scale(.62) translate(${190} ${150})">${jar(flavours[fl])}</g>`).join("")}${label("PLACEHOLDER ARTWORK")}</svg>`);
bundle("discovery", ["strawberry", "vanilla", "blueberry"], "#F6EEE3");
bundle("family", ["natural", "mango", "coconut"], "#E9F0DA");

writeFileSync(new URL("hero-parfait.svg", out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1000" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustrated yoghurt parfait with strawberries (placeholder artwork)">${defs}
  <rect width="900" height="1000" fill="#EAD9CF"/><rect y="560" width="900" height="440" fill="#C8A27E"/><rect y="560" width="900" height="14" fill="#B38A63"/>
  <path d="M0 0 H900 V420 C700 470 520 360 300 440 C160 490 60 450 0 470Z" fill="#F4E9E2"/>
  <g transform="translate(450 620) scale(1.55) translate(-300 -330)">${jar({ fill: "#FBF6EF", swirl: "#E07A93" }, 300, 330, 240, 300)}</g>
  <g transform="translate(450 330)">${strawberry(-40, 0, 2.2)}${strawberry(60, 20, 1.8)}</g>
  ${strawberry(720, 760, 2.4)}${strawberry(800, 840, 2)}${strawberry(180, 860, 1.8)}${blueberry(250, 820, 1.6)}${blueberry(290, 850, 1.3)}
  <text x="32" y="968" font-family="Helvetica, Arial, sans-serif" font-size="16" letter-spacing="2.5" fill="#43283D" opacity=".45">PLACEHOLDER ARTWORK — REPLACE WITH PHOTOGRAPHY</text></svg>`);

writeFileSync(new URL("story.svg", out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 900" role="img" aria-label="Brand story illustration (placeholder artwork)">${defs}
  <rect width="800" height="900" fill="#547A59"/><circle cx="400" cy="420" r="300" fill="#DCE8BE" opacity=".25"/>
  <g transform="translate(100 90)">${jar(flavours.coconut, 300, 330, 230, 280)}</g>${coconut(620, 700, 1.6)}${mango(180, 720, 1.6)}
  <text x="32" y="868" font-family="Helvetica, Arial, sans-serif" font-size="15" letter-spacing="2.5" fill="#fff" opacity=".6">PLACEHOLDER ARTWORK</text></svg>`);

writeFileSync(new URL("og-default.svg", out), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#FFF9F1"/>
  <text x="80" y="300" font-family="Georgia, serif" font-size="110" fill="#43283D">Dear and Daily</text>
  <text x="84" y="380" font-family="Georgia, serif" font-style="italic" font-size="44" fill="#C65678">a little joy in every spoonful</text>
  <g transform="translate(860 80) scale(.8)">${jar(flavours.strawberry)}</g></svg>`);
console.log("placeholders written");
