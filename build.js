// Inlines src/ into one self-contained index.html that opens with a double click.
const fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const RANGE = {
  arabic: 'U+0600-06FF,U+0750-077F,U+200C-200E,U+FB50-FDFF,U+FE70-FEFC',
  latin: 'U+0000-00FF,U+2000-200B,U+2010-206F,U+2212,U+2215',
};
let fonts = '';
for (const s of ['arabic', 'latin']) for (const w of [400, 600, 700]) {
  const b64 = fs.readFileSync(path.join(__dirname, 'src/fonts', `${s}-${w}.woff2`)).toString('base64');
  fonts += `@font-face{font-family:"Plex Arabic";font-weight:${w};font-display:swap;src:url(data:font/woff2;base64,${b64}) format("woff2");unicode-range:${RANGE[s]}}\n`;
}
const html = read('template.html')
  .replace('/*STYLE*/', () => fonts + read('style.css'))
  .replace('/*SCRIPT*/', () => read('engine.js') + '\n' + read('sync.js') + '\n' + read('app.js'));
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
console.log(`index.html ${(html.length / 1024).toFixed(0)} KB`);
