/* Opens an Excel (.xlsx) or CSV file inside the browser. Nothing is uploaded and no outside code is loaded.
   Gives back every visible sheet as rows of cells. What the columns mean is decided in columns.js. */
(function(root, make){ if(typeof module === 'object' && module.exports) module.exports = make(); else root.WYC_SHEET = make(); })(this, function(){
'use strict';
const wrong = (say) => Object.assign(new Error(say), { say });

function csv(text){
  text = text.replace(/^\uFEFF/, '');
  const top = text.split(/\r\n|\r|\n/).find((l) => l.trim()) || '', mark = [',', ';', '\t'].sort((a, b) => top.split(b).length - top.split(a).length)[0];
  const rows = [[]]; let cell = '', quoted = false;
  for(let i = 0; i < text.length; i++){
    const c = text[i];
    if(quoted){ if(c !== '"') cell += c; else if(text[i + 1] === '"'){ cell += '"'; i++; } else quoted = false; }
    else if(c === '"' && !cell.trim()){ quoted = true; cell = ''; }
    else if(c === mark){ rows.at(-1).push(cell); cell = ''; }
    else if(c === '\n' || c === '\r'){ if(c === '\r' && text[i + 1] === '\n') i++; rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else cell += c;
  }
  if(quoted) throw wrong('This file has an unfinished quote mark, so it can’t be read safely.');
  rows.at(-1).push(cell); return rows;
}

// An .xlsx file is a zip of small XML files.
async function unzip(buf){
  const v = new DataView(buf), bytes = new Uint8Array(buf), files = {}; let end = buf.byteLength - 22;
  while(end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if(end < 0) throw wrong('This Excel file could not be opened. Open it in Excel and save it again as .xlsx.');
  let at = v.getUint32(end + 16, true);
  for(let n = v.getUint16(end + 10, true); n--;){
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + v.getUint16(at + 28, true))), head = v.getUint32(at + 42, true), from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true);
    files[name] = { packed: v.getUint16(at + 10, true) === 8, data: bytes.subarray(from, from + v.getUint32(at + 20, true)) };
    at += 46 + v.getUint16(at + 28, true) + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return async (name) => { const f = files[name]; return !f ? null : f.packed ? new Response(new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : new TextDecoder().decode(f.data); };
}
async function xlsx(buf){
  const open = await unzip(buf), xml = async (name) => { const t = await open(name); return t && new DOMParser().parseFromString(t, 'application/xml'); };
  const all = (node, tag) => [...node.getElementsByTagNameNS('*', tag)], words = (node) => all(node, 't').filter((t) => t.parentNode.localName !== 'rPh').map((t) => t.textContent).join('');
  const book = await xml('xl/workbook.xml'), links = await xml('xl/_rels/workbook.xml.rels'); if(!book || !links) throw wrong('This is not an Excel spreadsheet.');
  const shared = await xml('xl/sharedStrings.xml'), text = shared ? all(shared, 'si').map(words) : [];
  const path = Object.fromEntries(all(links, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')])), pr = all(book, 'workbookPr')[0], sheets = [];
  for(const s of all(book, 'sheet')){
    if((s.getAttribute('state') || 'visible') !== 'visible') continue;
    const to = path[[...s.attributes].find((a) => a.localName === 'id' && a.prefix).value], page = await xml(to.startsWith('/') ? to.slice(1) : 'xl/' + to), rows = []; if(!page) continue;
    all(page, 'row').forEach((r) => {
      const row = rows[(+r.getAttribute('r') || rows.length + 1) - 1] = [];
      all(r, 'c').forEach((c) => {
        const col = ((c.getAttribute('r') || '').match(/^[A-Z]+/) || [''])[0], i = col ? [...col].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1 : row.length, t = c.getAttribute('t'), v = all(c, 'v')[0], raw = v ? v.textContent : '';
        row[i] = t === 's' ? text[+raw] : t === 'inlineStr' ? words(c) : !t || t === 'n' ? (raw === '' ? '' : +raw) : raw;
      });
    });
    sheets.push({ name: s.getAttribute('name'), rows: Array.from(rows, (r) => Array.from(r || [], (x) => x === undefined ? '' : x)) });
  }
  return { sheets, from1904: !!pr && /^(1|true)$/.test(pr.getAttribute('date1904') || '') };
}

async function read(file){
  if(file.size > 20 * 1024 * 1024) throw wrong('This file is too big. The limit is 20 MB.');
  const buf = await file.arrayBuffer(), sign = [...new Uint8Array(buf.slice(0, 2))].join();
  if(sign === '80,75') return xlsx(buf);
  if(sign === '208,207') throw wrong('This is an old .xls file, or it has a password. Save it as .xlsx without a password.');
  if(!/\.csv$/i.test(file.name)) throw wrong('Use an Excel (.xlsx) or CSV file.');
  let text; try{ text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }catch(e){ text = new TextDecoder('windows-1252').decode(buf); }
  return { sheets: [{ name: file.name, rows: csv(text) }], from1904: false };
}
return { read, csv };
});
