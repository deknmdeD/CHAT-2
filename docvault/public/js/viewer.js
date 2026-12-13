/* DocVault — модуль просмотра файлов.
   Парсеры и отрисовка перенесены из исходного Universal Viewer без изменения логики;
   адаптация: каждый просмотрщик живёт в собственном окне (rec.ui), а не в единственной области. */

// pdf.js UMD-сборка экспортируется как window['pdfjs-dist/build/pdf'] — нормализуем имя.
const pdfjsLib = window.pdfjsLib || window['pdfjs-dist/build/pdf'] || null;
if (pdfjsLib) window.pdfjsLib = pdfjsLib;
try {
  if (pdfjsLib && pdfjsLib.GlobalWorkerOptions) pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
} catch (_) {}

const TYPES = {
  doc:  { label:'DOC',  badge:'W',   color:'var(--c-docx)', tint:'var(--c-docx-tint)' },
  docx: { label:'DOCX', badge:'W',   color:'var(--c-docx)', tint:'var(--c-docx-tint)' },
  xlsx: { label:'XLSX', badge:'X',   color:'var(--c-xlsx)', tint:'var(--c-xlsx-tint)' },
  xls:  { label:'XLS',  badge:'X',   color:'var(--c-xlsx)', tint:'var(--c-xlsx-tint)' },
  csv:  { label:'CSV',  badge:'#',   color:'var(--c-csv)',  tint:'var(--c-csv-tint)'  },
  pptx: { label:'PPTX', badge:'P',   color:'var(--c-pptx)', tint:'var(--c-pptx-tint)' },
  pdf:  { label:'PDF',  badge:'PDF', color:'var(--c-pdf)',  tint:'var(--c-pdf-tint)'  },
  txt:  { label:'TXT',  badge:'TXT', color:'var(--c-txt)',  tint:'var(--c-txt-tint)'  },
  md:   { label:'MD',   badge:'MD',  color:'var(--c-txt)',  tint:'var(--c-txt-tint)'  },

  jpg:  { label:'JPG',  badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  jpeg: { label:'JPEG', badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  png:  { label:'PNG',  badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  gif:  { label:'GIF',  badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  webp: { label:'WEBP', badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  svg:  { label:'SVG',  badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  bmp:  { label:'BMP',  badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  ico:  { label:'ICO',  badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  avif: { label:'AVIF', badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  heic: { label:'HEIC', badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  tif:  { label:'TIFF', badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },
  tiff: { label:'TIFF', badge:'IMG', color:'var(--c-img)',  tint:'var(--c-img-tint)', cat:'image' },

  mp4:  { label:'MP4',  badge:'VID', color:'var(--c-video)', tint:'var(--c-video-tint)', cat:'video' },
  webm: { label:'WEBM', badge:'VID', color:'var(--c-video)', tint:'var(--c-video-tint)', cat:'video' },
  ogv:  { label:'OGV',  badge:'VID', color:'var(--c-video)', tint:'var(--c-video-tint)', cat:'video' },
  mov:  { label:'MOV',  badge:'VID', color:'var(--c-video)', tint:'var(--c-video-tint)', cat:'video' },
  m4v:  { label:'M4V',  badge:'VID', color:'var(--c-video)', tint:'var(--c-video-tint)', cat:'video' },
  mkv:  { label:'MKV',  badge:'VID', color:'var(--c-video)', tint:'var(--c-video-tint)', cat:'video' },
  avi:  { label:'AVI',  badge:'VID', color:'var(--c-video)', tint:'var(--c-video-tint)', cat:'video' },

  mp3:  { label:'MP3',  badge:'AUD', color:'var(--c-audio)', tint:'var(--c-audio-tint)', cat:'audio' },
  wav:  { label:'WAV',  badge:'AUD', color:'var(--c-audio)', tint:'var(--c-audio-tint)', cat:'audio' },
  ogg:  { label:'OGG',  badge:'AUD', color:'var(--c-audio)', tint:'var(--c-audio-tint)', cat:'audio' },
  oga:  { label:'OGA',  badge:'AUD', color:'var(--c-audio)', tint:'var(--c-audio-tint)', cat:'audio' },
  m4a:  { label:'M4A',  badge:'AUD', color:'var(--c-audio)', tint:'var(--c-audio-tint)', cat:'audio' },
  flac: { label:'FLAC', badge:'AUD', color:'var(--c-audio)', tint:'var(--c-audio-tint)', cat:'audio' },
  aac:  { label:'AAC',  badge:'AUD', color:'var(--c-audio)', tint:'var(--c-audio-tint)', cat:'audio' },
  weba: { label:'WEBA', badge:'AUD', color:'var(--c-audio)', tint:'var(--c-audio-tint)', cat:'audio' },
  opus: { label:'OPUS', badge:'AUD', color:'var(--c-audio)', tint:'var(--c-audio-tint)', cat:'audio' },
};
const FAN_ORDER = ['docx','xlsx','jpg','mp4','pdf'];
const MEDIA_EXTS = new Set(Object.keys(TYPES).filter(k => TYPES[k].cat));
function catOf(ext){ return (TYPES[ext] && TYPES[ext].cat) || 'doc'; }


/* ---------- helpers ---------- */
function fmtSize(bytes){
  if(bytes < 1024) return bytes + ' Б';
  if(bytes < 1024*1024) return (bytes/1024).toFixed(0) + ' КБ';
  return (bytes/1024/1024).toFixed(1) + ' МБ';
}
function extOf(name){
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? m[1].toLowerCase() : '';
}
function escapeHtml(s){
  return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
// Декодирует текстовый файл как UTF-8; если результат выглядит битым
// (много replacement-символов) — пробует кириллическую Windows-1251,
// частую кодировку старых русскоязычных CSV/TXT-файлов.
function decodeText(buf){
  const utf8 = new TextDecoder('utf-8', {fatal:false}).decode(buf);
  const bad = (utf8.match(/\uFFFD/g) || []).length;
  if(bad === 0) return utf8;
  try{
    const win1251 = new TextDecoder('windows-1251').decode(buf);
    const badWin = (win1251.match(/\uFFFD/g) || []).length;
    return badWin < bad ? win1251 : utf8;
  }catch(e){ return utf8; }
}
// Определяет разделитель CSV по первым строкам файла, а не считает,
// что это всегда запятая (частый случай — «;» в русской локали Excel).
function detectCsvDelimiter(text){
  const sample = text.split(/\r\n|\n/).slice(0,5).join('\n');
  const candidates = [',',';','\t'];
  let best = ',', bestCount = -1;
  candidates.forEach(c=>{
    const count = sample.split(c).length - 1;
    if(count > bestCount){ bestCount = count; best = c; }
  });
  return best;
}
function debounce(fn, ms){
  let t;
  return function(...args){
    clearTimeout(t);
    t = setTimeout(()=>fn.apply(this,args), ms);
  };
}


async function parseFile(f, rec){
  // A parser must never leave the UI in "processing" forever.
  const finish = ()=>{
    rec.status='ready'; rec.error=null;
    if(typeof rec.afterParse==='function'){ try{ rec.afterParse(); }catch(_){} }
    try { renderViewer(rec); }
    catch(e){ rec.status='error'; rec.error=(e&&e.message)||String(e); rec.ui.viewport.innerHTML=`<div class="state-msg err"><div class="m1">Ошибка отображения</div><div class="m2">${escapeHtml(rec.error)}</div></div>`; }
  };
  const fail = (e)=>{
    rec.status='error';
    rec.error=(e&&e.message)?e.message:String(e||'Неизвестная ошибка');
    console.error('Universal Viewer:', rec.name, e);
    renderViewer(rec);
  };
  const timeout = (ms)=>new Promise((_,reject)=>setTimeout(()=>reject(new Error(`Обработка прервана по тайм-ауту (${Math.round(ms/1000)} с). Файл слишком большой, повреждён или формат не поддерживается.`)),ms));
  const run = async()=>{
    if(!f || typeof f.arrayBuffer!=='function') throw new Error('Браузер не передал файл просмотрщику.');
    // Avoid catastrophic freezes on pathological files. 150 MB is deliberately generous.
    if(f.size > 150*1024*1024) throw new Error('Файл слишком большой для офлайн-просмотра в браузере (лимит 150 МБ).');

    if(rec.ext==='doc'){
      rec.html=await parseLegacyDoc(await f.arrayBuffer());
    } else if(rec.ext==='docx'){
      // Не используем Mammoth для открытия DOCX: на некоторых браузерах
      // его обработка встроенных объектов/картинок может оставлять Promise
      // незавершённым. Для просмотра используем прямое чтение document.xml.
      rec.html=await parseDocxDirect(await f.arrayBuffer());
    } else if(rec.ext==='xlsx' || rec.ext==='xls'){
      if(!window.XLSX) throw new Error('Модуль Excel не загрузился.');
      const wb=window.XLSX.read(await f.arrayBuffer(),{type:'array',cellStyles:false,cellFormula:false,cellHTML:false});
      rec.sheets=wb.SheetNames.map(name=>({name,html:window.XLSX.utils.sheet_to_html(wb.Sheets[name],{editable:false})}));
      rec.sheet=0;
    } else if(rec.ext==='csv'){
      if(!window.XLSX) throw new Error('Модуль CSV/Excel не загрузился.');
      const text=decodeText(await f.arrayBuffer());
      const wb=window.XLSX.read(text,{type:'string',FS:detectCsvDelimiter(text),cellStyles:false});
      const name=wb.SheetNames[0];
      rec.sheets=[{name:rec.name,html:window.XLSX.utils.sheet_to_html(wb.Sheets[name],{editable:false})}];
      rec.sheet=0;
    } else if(rec.ext==='pdf'){
      if(!pdfjsLib || typeof pdfjsLib.getDocument!=='function') throw new Error('PDF.js не загрузился. Перезапустите страницу.');
      const pdf=await pdfjsLib.getDocument({data:await f.arrayBuffer(),disableAutoFetch:false,isEvalSupported:false}).promise;
      rec.pdf=pdf; rec.pages=pdf.numPages; rec.page=Math.min(Math.max(rec.page||1,1),rec.pages);
    } else if(rec.ext==='pptx'){
      const entries=await readZipEntries(await f.arrayBuffer());
      const slideFiles=Object.keys(entries).filter(p=>/^ppt\/slides\/slide\d+\.xml$/.test(p))
        .sort((a,b)=>parseInt(a.match(/slide(\d+)\.xml/)[1])-parseInt(b.match(/slide(\d+)\.xml/)[1]));
      if(!slideFiles.length) throw new Error('В презентации не найдены слайды.');
      const xmlStrings=[];
      for(const name of slideFiles) xmlStrings.push(await entries[name].text());
      rec.slides=xmlStrings.map(parseSlideXml); rec.slide=0;
    } else if(rec.ext==='txt') rec.text=decodeText(await f.arrayBuffer());
    else if(rec.ext==='md') rec.md=decodeText(await f.arrayBuffer());
    else if(rec.ext==='html' || rec.ext==='htm'){
      const raw=decodeText(await f.arrayBuffer());
      const parsed=new DOMParser().parseFromString(raw,'text/html');
      parsed.querySelectorAll('script,iframe,object,embed,form,link[rel=\"import\"]').forEach(n=>n.remove());
      parsed.querySelectorAll('*').forEach(el=>{ Array.from(el.attributes).forEach(a=>{ if(/^on/i.test(a.name) || /^(javascript:|data:text\/html)/i.test(a.value)) el.removeAttribute(a.name); }); });
      rec.html=parsed.body ? parsed.body.innerHTML : escapeHtml(raw);
    }
    else if(catOf(rec.ext)==='image'){
      rec.mediaUrl=URL.createObjectURL(f);
      await new Promise((resolve,reject)=>{const img=new Image(); img.onload=()=>{rec.imgW=img.naturalWidth;rec.imgH=img.naturalHeight;resolve();};img.onerror=()=>reject(new Error('Не удалось декодировать изображение.'));img.src=rec.mediaUrl;});
    } else if(catOf(rec.ext)==='video' || catOf(rec.ext)==='audio') rec.mediaUrl=URL.createObjectURL(f);
    else throw new Error(`Формат .${rec.ext} пока не поддерживается.`);
  };
  try{
    await Promise.race([run(),timeout(30000)]);
    finish();
  }catch(e){ fail(e); }
}

/* ---------- DOCX direct reader: no external network, no Mammoth ---------- */
async function parseDocxDirect(buf){
  if(!window.JSZip || typeof window.JSZip.loadAsync!=='function'){
    throw new Error('Встроенный ZIP-модуль не загрузился. Обновите страницу и повторите.');
  }
  const zip=await window.JSZip.loadAsync(buf,{checkCRC32:false,createFolders:false});
  const docEntry=zip.file('word/document.xml');
  if(!docEntry) throw new Error('DOCX повреждён: отсутствует word/document.xml.');
  const xml=await docEntry.async('string');
  const dom=new DOMParser().parseFromString(xml,'application/xml');
  if(dom.querySelector('parsererror')) throw new Error('DOCX содержит повреждённый XML.');
  const body=dom.getElementsByTagName('w:body')[0];
  if(!body) throw new Error('DOCX: не найдено тело документа.');

  const esc=v=>escapeHtml(v||'');
  const attr=(el,name)=>el && el.getAttribute(name);
  const tag=(el,n)=>el.getElementsByTagName(n);
  const children=Array.from(body.children || body.childNodes).filter(n=>n.nodeType===1);
  let html='';

  for(const node of children){
    const name=node.localName || node.nodeName.split(':').pop();
    if(name==='p'){
      const pPr=node.getElementsByTagName('w:pPr')[0];
      const style=pPr && pPr.getElementsByTagName('w:pStyle')[0];
      const styleVal=style && (attr(style,'w:val')||attr(style,'val')||'');
      const heading=/^Heading([1-6])$/i.exec(styleVal);
      const runs=Array.from(node.getElementsByTagName('w:r'));
      let line='';
      for(const run of runs){
        let text=Array.from(run.getElementsByTagName('w:t')).map(x=>x.textContent||'').join('');
        if(!text){
          const tabs=run.getElementsByTagName('w:tab').length;
          if(tabs) text='\t'.repeat(tabs);
          const br=run.getElementsByTagName('w:br').length;
          if(br) text += '<br>';
        }
        if(!text) continue;
        const rp=run.getElementsByTagName('w:rPr')[0];
        const bold=!!(rp && rp.getElementsByTagName('w:b').length);
        const italic=!!(rp && rp.getElementsByTagName('w:i').length);
        const underline=!!(rp && rp.getElementsByTagName('w:u').length);
        let part=esc(text).replace(/\t/g,'&emsp;');
        if(bold) part='<strong>'+part+'</strong>';
        if(italic) part='<em>'+part+'</em>';
        if(underline) part='<u>'+part+'</u>';
        line+=part;
      }
      if(!line) line='&nbsp;';
      if(heading) html+=`<h${heading[1]}>${line}</h${heading[1]}>`;
      else html+=`<p>${line}</p>`;
    } else if(name==='tbl'){
      const rows=Array.from(node.getElementsByTagName('w:tr'));
      html+='<table><tbody>';
      rows.forEach(row=>{
        html+='<tr>';
        Array.from(row.getElementsByTagName('w:tc')).forEach(cell=>{
          const texts=Array.from(cell.getElementsByTagName('w:t')).map(x=>esc(x.textContent||'')).join('');
          html+='<td>'+texts+'</td>';
        });
        html+='</tr>';
      });
      html+='</tbody></table>';
    }
  }
  return html || '<p>Документ пуст.</p>';
}

/* ---------- legacy .DOC (best-effort offline text extraction) ---------- */
function parseLegacyDoc(buf){
  return new Promise((resolve,reject)=>{
    try{
      const u8 = new Uint8Array(buf);
      // Some .doc files are actually HTML/RTF saved with a .doc extension.
      const head = new TextDecoder('windows-1252').decode(u8.slice(0,4096));
      if(/^\s*(?:<(!doctype|html)|\{\\rtf)/i.test(head)){
        const text = decodeText(buf);
        if(/^\s*</.test(text)){
          const doc = new DOMParser().parseFromString(text, 'text/html');
          resolve(`<div class="legacy-doc">${doc.body ? doc.body.innerHTML : escapeHtml(text)}</div>`);
        }else{
          resolve(`<div class="legacy-doc"><pre>${escapeHtml(text)}</pre></div>`);
        }
        return;
      }
      if(u8[0]!==0xD0 || u8[1]!==0xCF || u8[2]!==0x11 || u8[3]!==0xE0){
        throw new Error('Файл .DOC не распознан как старый Word 97–2003. Для полноценного просмотра бинарного DOC нужен конвертер.');
      }
      // Compact OLE/Word extractor: finds readable UTF-16LE runs and ANSI text.
      // It intentionally avoids corrupting the original file and is used as a
      // fallback when the document contains no unsupported encrypted/protected data.
      let parts=[];
      for(let i=0;i<u8.length-1;i++){
        if(u8[i]===0 && u8[i+1]===0) continue;
        if(u8[i]>=0x20 && u8[i]<=0x7e && u8[i+1]===0){
          let j=i, out='';
          while(j+1<u8.length && u8[j]>=0x20 && u8[j]<=0x7e && u8[j+1]===0){
            out += String.fromCharCode(u8[j]); j+=2;
          }
          if(out.length>=3) parts.push(out);
          i=j-1;
        }
      }
      // ANSI fragments are only accepted when surrounded by likely prose.
      const ansi = new TextDecoder('windows-1251').decode(u8);
      const ansiLines = ansi.split(/[\r\n]+/).map(x=>x.replace(/[^\x20-\x7E\u0400-\u04FF\u00A0-\u00FF\t]/g,' ').replace(/\s+/g,' ').trim()).filter(x=>x.length>=4);
      parts = parts.concat(ansiLines.slice(0,400));
      const unique=[];
      const seen=new Set();
      parts.forEach(x=>{ if(!seen.has(x)){ seen.add(x); unique.push(x); }});
      if(!unique.length) throw new Error('Не удалось извлечь текст из бинарного DOC. Файл может быть защищён, повреждён или содержать только сложное форматирование.');
      resolve(`<div class="legacy-doc">${unique.map(x=>`<p>${escapeHtml(x)}</p>`).join('')}</div>`);
    }catch(e){ reject(e); }
  });
}

/* ---------- minimal ZIP reader for PPTX (no external dependency) ---------- */
async function readZipEntries(buf){
  const bytes = new Uint8Array(buf);
  const dv = new DataView(buf);
  const u16=(o)=>dv.getUint16(o,true), u32=(o)=>dv.getUint32(o,true);
  const sig=0x06054b50;
  let eocd=-1;
  const start=Math.max(0,bytes.length-65557);
  for(let i=bytes.length-22;i>=start;i--){ if(u32(i)===sig){ eocd=i; break; } }
  if(eocd<0) throw new Error('Файл PPTX имеет повреждённую ZIP-структуру.');
  const count=u16(eocd+10), cdSize=u32(eocd+12), cdOffset=u32(eocd+16);
  if(cdOffset+cdSize>bytes.length) throw new Error('Повреждённый PPTX: каталог ZIP выходит за пределы файла.');
  const out=Object.create(null);
  let p=cdOffset;
  for(let n=0;n<count;n++){
    if(u32(p)!==0x02014b50) throw new Error('Повреждённый PPTX: неверная запись ZIP.');
    const method=u16(p+10), csize=u32(p+20), usize=u32(p+24), nameLen=u16(p+28), extraLen=u16(p+30), commentLen=u16(p+32), localOffset=u32(p+42);
    const name=new TextDecoder().decode(bytes.subarray(p+46,p+46+nameLen));
    p += 46+nameLen+extraLen+commentLen;
    if(!name || name.endsWith('/')) continue;
    if(u32(localOffset)!==0x04034b50) throw new Error('Повреждённый PPTX: неверный local header.');
    const ln=u16(localOffset+26), le=u16(localOffset+28), dataStart=localOffset+30+ln+le;
    if(dataStart+csize>bytes.length) throw new Error('Повреждённый PPTX: данные выходят за пределы файла.');
    const compressed=bytes.slice(dataStart,dataStart+csize);
    let promise;
    if(method===0) promise=Promise.resolve(compressed);
    else if(method===8 && typeof DecompressionStream==='function'){
      promise=new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer().then(x=>new Uint8Array(x));
    } else throw new Error('PPTX использует ZIP-сжатие, которое этот браузер не поддерживает.');
    out[name]={bytes:promise, text:async()=>new TextDecoder('utf-8').decode(await promise)};
  }
  return out;
}

function parseSlideXml(xml){
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const shapes = Array.from(doc.getElementsByTagName('p:sp'));
  const paragraphs = [];
  const source = shapes.length ? shapes : [doc];
  source.forEach(shape=>{
    const phNode = shape.querySelector && shape.querySelector('p\\:ph, ph');
    const phType = (phNode && phNode.getAttribute) ? (phNode.getAttribute('type') || '') : '';
    const isTitleShape = /title|ctrTitle/i.test(phType);
    const ps = Array.from(shape.getElementsByTagName('a:p'));
    ps.forEach((p, pi)=>{
      const runs = Array.from(p.getElementsByTagName('a:t')).map(t=>t.textContent).join('');
      if(runs.trim().length){
        // Заголовком помечаем только первый абзац title-фигуры,
        // а не все её абзацы (иначе многострочный заголовок целиком
        // «съедал» и следующий текст тела слайда).
        paragraphs.push({ text: runs, title: isTitleShape && pi===0 });
      }
    });
  });
  let title = '';
  const body = [];
  const titleIdx = paragraphs.findIndex(p=>p.title);
  paragraphs.forEach((p,i)=>{
    if(i === titleIdx || (titleIdx===-1 && i===0)) title = p.text;
    else body.push(p.text);
  });
  return { title, body };
}


function zoomControl(rec, onchange){
  const wrap = document.createElement('div');
  wrap.className = 'tb-zoom';
  wrap.setAttribute('role','group');
  wrap.setAttribute('aria-label','Масштаб документа');

  const makeBtn = (text, title, action) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tb-btn tb-zoom-btn';
    btn.textContent = text;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.dataset.zoomAction = action;
    return btn;
  };

  const minus = makeBtn('−', 'Уменьшить', 'minus');
  const plus  = makeBtn('+', 'Увеличить', 'plus');
  const reset = makeBtn('100%', 'Сбросить масштаб', 'reset');
  reset.classList.remove('tb-zoom-btn');
  reset.classList.add('tb-zoom-reset');

  const label = document.createElement('span');
  label.className = 'tb-zoom-value';
  label.textContent = '100%';
  label.setAttribute('aria-hidden','true');

  function applyZoom(next){
    const value = Number(next);
    if(!Number.isFinite(value)) return;
    rec.zoom = Math.max(0.5, Math.min(3, Math.round(value * 20) / 20));
    label.textContent = Math.round(rec.zoom * 100) + '%';
    minus.disabled = rec.zoom <= 0.5;
    plus.disabled = rec.zoom >= 3;
    try { onchange(); } catch(err) { console.error('Universal Viewer zoom update:', err); }
  }

  // Handle the action at the viewer control itself. This prevents the
  // parent page from treating the zoom buttons as its own controls/forms.
  const handleZoomEvent = (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('.tb-zoom-btn, .tb-zoom-reset') : null;
    if(!btn || !wrap.contains(btn)) return;
    e.preventDefault();
    e.stopPropagation();
    if(e.type === 'pointerdown' || e.type === 'mousedown' || e.type === 'touchstart') return;
    const action = btn.dataset.zoomAction;
    if(action === 'minus') applyZoom((rec.zoom || 1) - 0.05);
    else if(action === 'plus') applyZoom((rec.zoom || 1) + 0.05);
    else if(action === 'reset') applyZoom(1);
  };
  ['pointerdown','mousedown','touchstart','click'].forEach(type=>{
    wrap.addEventListener(type, handleZoomEvent, true);
  });

  wrap.append(minus, label, plus, reset);
  applyZoom(rec.zoom || 1);
  return wrap;
}

function installZoomWheel(rec, target){
  if(!target) return;
  target.addEventListener('wheel', (e)=>{
    if(!e.ctrlKey) return;
    e.preventDefault();
    e.stopPropagation();
    rec.zoom = Math.max(0.5, Math.min(3, +(rec.zoom || 1) + (e.deltaY < 0 ? 0.05 : -0.05)));
    rec.zoom = Math.round(rec.zoom * 20) / 20;
    renderViewer(rec);
  }, {passive:false});
}

// Protect viewer zoom controls from host-page form/default handlers without
// stopping the event: the control itself performs the zoom and stops bubbling.
// This prevents native form submission even when the viewer is embedded in a form.
(function installZoomDefaultGuard(){
  const guard = (e)=>{
    const target = e.target;
    if(target && target.closest && target.closest('.tb-zoom')) e.preventDefault();
  };
  document.addEventListener('click', guard, true);
  document.addEventListener('pointerdown', guard, true);
  document.addEventListener('mousedown', guard, true);
  document.addEventListener('touchstart', guard, true);
})();

function renderDocx(rec){
  rec.ui.viewport.innerHTML = `<div class="docx-stage"><div class="paper" style="--zoom:${rec.zoom}">${rec.html || '<p style="color:#B5B1A6">Документ пуст.</p>'}</div></div>`;
  const stage = rec.ui.viewport.querySelector('.docx-stage');
  const paper = stage && stage.querySelector('.paper');
  if(!paper) return;

  rec.ui.controls.appendChild(zoomControl(rec, ()=>{
    paper.style.setProperty('--zoom', rec.zoom);
    if(stage) stage.scrollLeft = 0;
  }));
  addReflowedDocPosition(rec, paper);
  installZoomWheel(rec, stage);
  addDocumentEditing(rec, paper);
}

function addDocumentEditing(rec, paper){
  const edit=document.createElement('button'); edit.type='button'; edit.className='tb-print'; edit.textContent='Редактировать';
  edit.addEventListener('click',()=>{
    const active=paper.getAttribute('contenteditable')==='true';
    paper.setAttribute('contenteditable', active?'false':'true');
    paper.classList.toggle('doc-editing',!active);
    edit.textContent=active?'Редактировать':'Завершить правку';
  });
  const foot=document.createElement('button'); foot.type='button'; foot.className='tb-print'; foot.textContent='Сноска к выделению';
  foot.addEventListener('click',()=>{
    const sel=window.getSelection();
    if(!sel || !sel.rangeCount || !String(sel).trim()){ alert('Сначала выделите слово или фрагмент текста.'); return; }
    const note=prompt('Текст сноски:'); if(!note) return;
    const mark=document.createElement('sup'); mark.className='dv-footnote-mark';
    const number=paper.querySelectorAll('.dv-footnote-mark').length+1; mark.textContent='['+number+']';
    try{ sel.getRangeAt(0).collapse(false); sel.getRangeAt(0).insertNode(mark); }catch(_){ alert('Не удалось поставить сноску в этом месте.'); return; }
    let notes=paper.querySelector('.dv-footnotes'); if(!notes){ notes=document.createElement('section'); notes.className='dv-footnotes'; notes.innerHTML='<hr><h3>Сноски</h3><ol></ol>'; paper.appendChild(notes); }
    const li=document.createElement('li'); li.textContent=note; notes.querySelector('ol').appendChild(li);
  });
  const save=document.createElement('button'); save.type='button'; save.className='tb-print'; save.textContent='Сохранить HTML';
  save.addEventListener('click',()=>downloadViewerHtml(rec,paper.innerHTML));
  rec.ui.controls.append(edit,foot,save);
}
function downloadViewerHtml(rec,html){
  const doc='<!doctype html><html lang="ru"><meta charset="utf-8"><title>'+escapeHtml(rec.name)+'</title><style>body{font:16px/1.6 Arial,sans-serif;max-width:900px;margin:40px auto;padding:0 24px}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #aaa;padding:6px}img{max-width:100%}</style><body>'+html+'</body></html>';
  const url=URL.createObjectURL(new Blob([doc],{type:'text/html;charset=utf-8'}));
  const a=document.createElement('a'); a.href=url; a.download=(rec.name.replace(/\.[^.]+$/,'')||'document')+'.html'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1500);
}

function addReflowedDocPosition(rec, root){
  const wrap=document.createElement('span');
  wrap.className='tb-pagejump';
  wrap.title='Переход по найденным разделам';
  wrap.innerHTML='<span>позиция</span>';
  const input=document.createElement('input');
  input.type='number'; input.min='1'; input.value='1'; input.title='Номер блока';
  input.addEventListener('change',()=>{
    const blocks=root.querySelectorAll('p,h1,h2,h3,h4,h5,h6,table');
    const n=Math.max(1,Math.min(blocks.length,parseInt(input.value,10)||1));
    input.value=n;
    blocks[n-1]?.scrollIntoView({behavior:'smooth',block:'start'});
  });
  wrap.appendChild(input);
  rec.ui.controls.appendChild(wrap);
}

function makeSearchControl(rec){
  const box=rec.ui.search;
  const input=rec.ui.searchInput;
  if(!box || !input) return;
  box.hidden=false;
  input.value=rec.searchTerm||'';
  input.oninput=debounce(()=>{
    rec.searchTerm=input.value.trim();
    clearSearchMarks(rec);
    if(rec.searchTerm) searchCurrentDocument(rec, rec.searchTerm);
  },120);
  input.onkeydown=e=>{
    if(e.key==='Enter'){ e.preventDefault(); searchCurrentDocument(rec,input.value.trim(),true); }
  };
}
function clearSearchMarks(rec){
  rec.ui.viewport.querySelectorAll('.search-hit').forEach(el=>el.classList.remove('search-hit'));
}
async function searchCurrentDocument(rec, term, next=false){
  term=String(term||'').trim().toLowerCase();
  if(!term) return;
  if(rec.ext==='pdf' && rec.pdf){
    const start=next ? rec.page : 1;
    for(let pass=0;pass<2;pass++){
      const from=pass===0?start:1, to=pass===0?rec.pages:start-1;
      for(let page=from;page<=to;page++){
        if(page-from>300) return;
        const p=await rec.pdf.getPage(page);
        const tc=await p.getTextContent();
        const text=tc.items.map(x=>x.str||'').join(' ').toLowerCase();
        if(text.includes(term)){
          rec.page=page; renderViewer(rec); return;
        }
      }
    }
    return;
  }
  const nodes=Array.from(rec.ui.viewport.querySelectorAll('p,h1,h2,h3,h4,h5,h6,td,th,pre,li,.s-title,.s-body'));
  const found=nodes.find(n=>n.textContent.toLowerCase().includes(term));
  if(found){
    found.classList.add('search-hit');
    found.scrollIntoView({behavior:'smooth',block:'center'});
  }
}
function hideSearchControl(rec){
  const box=rec.ui.search;
  const input=rec.ui.searchInput;
  if(!box || !input) return;
  box.hidden=true;
  input.value='';
  input.oninput=null;
  input.onkeydown=null;
}

function renderTxt(rec){
  rec.ui.viewport.innerHTML = `<div class="text-paper" style="--zoom:${rec.zoom}"><pre>${escapeHtml(rec.text || '')}</pre></div>`;
  rec.ui.controls.appendChild(zoomControl(rec, ()=>{
    rec.ui.viewport.querySelector('.text-paper').style.setProperty('--zoom', rec.zoom);
  }));
}

function renderMd(rec){
  rec.ui.viewport.innerHTML = `<div class="text-paper"><div class="md-render" style="--zoom:${rec.zoom}">${mdToHtml(rec.md || '')}</div></div>`;
  rec.ui.controls.appendChild(zoomControl(rec, ()=>{
    rec.ui.viewport.querySelector('.md-render').style.setProperty('--zoom', rec.zoom);
  }));
}

function mdToHtml(src){
  const lines = src.replace(/\r\n/g,'\n').split('\n');
  let html = ''; let inCode=false; let listOpen=false;
  const inlines = (s)=> escapeHtml(s)
    .replace(/`([^`]+)`/g,'<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g,'<em>$1</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g,(m, text, url)=>{
      // Разрешаем только безопасные схемы ссылок — иначе markdown-файл
      // мог бы вставить javascript:-ссылку, которая выполнится по клику.
      const safe = /^(https?:|mailto:|#|\.{0,2}\/)/i.test(url.trim()) ? url.trim() : '#';
      return `<a href="${safe}" target="_blank" rel="noopener">${text}</a>`;
    });
  lines.forEach(line=>{
    if(/^```/.test(line)){
      if(!inCode){ html+='<pre><code>'; inCode=true; }
      else{ html+='</code></pre>'; inCode=false; }
      return;
    }
    if(inCode){ html += escapeHtml(line)+'\n'; return; }
    let m;
    if(m = /^(#{1,3})\s+(.*)/.exec(line)){
      if(listOpen){ html+='</ul>'; listOpen=false; }
      const lvl = m[1].length;
      html += `<h${lvl}>${inlines(m[2])}</h${lvl}>`;
    } else if(m = /^[-*]\s+(.*)/.exec(line)){
      if(!listOpen){ html+='<ul>'; listOpen=true; }
      html += `<li>${inlines(m[1])}</li>`;
    } else if(/^\s*>\s?(.*)/.test(line)){
      if(listOpen){ html+='</ul>'; listOpen=false; }
      html += `<blockquote>${inlines(line.replace(/^\s*>\s?/,''))}</blockquote>`;
    } else if(line.trim()===''){
      if(listOpen){ html+='</ul>'; listOpen=false; }
    } else {
      if(listOpen){ html+='</ul>'; listOpen=false; }
      html += `<p>${inlines(line)}</p>`;
    }
  });
  if(listOpen) html+='</ul>';
  return html;
}

function renderSheet(rec){
  const wrap = document.createElement('div');
  if(rec.sheets.length > 1){
    const tabs = document.createElement('div');
    tabs.className = 'sheet-tabs';
    rec.sheets.forEach((s,i)=>{
      const tab = document.createElement('div');
      tab.className = 'sheet-tab' + (i===rec.sheet ? ' active' : '');
      tab.textContent = s.name;
      tab.addEventListener('click', ()=>{ rec.sheet = i; renderViewer(rec); });
      tabs.appendChild(tab);
    });
    wrap.appendChild(tabs);
  }
  const sheetWrap = document.createElement('div');
  sheetWrap.className = 'sheet-wrap';
  sheetWrap.style.setProperty('--zoom', rec.zoom);
  sheetWrap.innerHTML = rec.sheets[rec.sheet] ? rec.sheets[rec.sheet].html : '<p>Нет данных.</p>';
  wrap.appendChild(sheetWrap);
  rec.ui.viewport.innerHTML = '';
  rec.ui.viewport.appendChild(wrap);
  if(rec.sheets.length > 1){
    const jump=document.createElement('span');
    jump.className='tb-pagejump';
    jump.innerHTML='<span>лист</span>';
    const input=document.createElement('input');
    input.type='number'; input.min='1'; input.max=String(rec.sheets.length); input.value=String(rec.sheet+1);
    input.addEventListener('change',()=>{
      rec.sheet=Math.max(0,Math.min(rec.sheets.length-1,(parseInt(input.value,10)||1)-1));
      renderViewer(rec);
    });
    jump.appendChild(input);
    rec.ui.controls.appendChild(jump);
  }
  rec.ui.controls.appendChild(zoomControl(rec, ()=>{ sheetWrap.style.setProperty('--zoom', rec.zoom); }));
}

function renderPdf(rec){
  rec.ui.viewport.innerHTML = `<div class="pdf-stage"><canvas class="pdf-canvas"></canvas></div>`;
  const canvas = rec.ui.viewport.querySelector('.pdf-canvas');
  const ctx = canvas.getContext('2d');
  const stage = rec.ui.viewport.querySelector('.pdf-stage');
  let renderTask = null;   // текущая задача рендера pdf.js
  let renderSeq = 0;       // защита от применения устаревшего (обогнанного) результата

  async function draw(){
    const mySeq = ++renderSeq;
    // Cancel the previous canvas render first and wait for pdf.js to release
    // the canvas. Starting a new render immediately after cancel() can throw
    // "Cannot use the same canvas during multiple render() operations".
    if(renderTask){
      const oldTask = renderTask;
      renderTask = null;
      try { oldTask.cancel(); } catch(_) {}
      try { await oldTask.promise; } catch(_) {}
    }
    if(mySeq !== renderSeq) return;

    try {
      const page = await rec.pdf.getPage(rec.page);
      if(mySeq !== renderSeq) return;

      const isNarrow = window.matchMedia('(max-width: 900px)').matches;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const qualityBoost = isNarrow ? 1.35 : 1.15;
      const availableWidth = Math.max(1, stage ? stage.clientWidth : rec.ui.viewport.clientWidth);
      const pageWidthAtScale1 = page.getViewport({scale:1}).width;
      const fitScale = availableWidth / pageWidthAtScale1;
      const desktopBaseScale = 1.35;
      const scale = isNarrow ? fitScale * rec.zoom : desktopBaseScale * rec.zoom;
      const viewport = page.getViewport({scale});

      if(stage && rec.zoom <= 1) stage.scrollLeft = 0;
      if(rec.zoom <= 1) rec.ui.viewport.scrollLeft = 0;

      const renderDpr = Math.min(dpr * qualityBoost, 4);
      canvas.width = Math.max(1, Math.floor(viewport.width * renderDpr));
      canvas.height = Math.max(1, Math.floor(viewport.height * renderDpr));
      canvas.style.width = viewport.width + 'px';
      canvas.style.height = viewport.height + 'px';
      const transform = renderDpr !== 1 ? [renderDpr,0,0,renderDpr,0,0] : null;

      if(mySeq !== renderSeq) return;
      renderTask = page.render({canvasContext:ctx, viewport, transform});
      try {
        await renderTask.promise;
      } catch(err){
        if(err && err.name !== 'RenderingCancelledException'){
          console.error('Ошибка рендера PDF:', err);
        }
      } finally {
        renderTask = null;
      }
    } catch(err){
      if(mySeq !== renderSeq) return;
      console.error('Ошибка отображения PDF:', err);
      const msg = err && err.message ? err.message : String(err || 'Неизвестная ошибка');
      const stageEl = rec.ui.viewport.querySelector('.pdf-stage');
      if(stageEl && !stageEl.querySelector('.pdf-render-error')){
        stageEl.insertAdjacentHTML('beforeend',
          `<div class="state-msg err pdf-render-error"><div class="m1">Ошибка отображения PDF</div><div class="m2">${escapeHtml(msg)}</div></div>`
        );
      }
    }
  }
  draw();

  const prev = document.createElement('button');
  prev.type='button';
  prev.className='tb-btn'; prev.textContent='‹';
  prev.disabled = rec.page<=1;
  prev.addEventListener('click', ()=>{ rec.page--; renderViewer(rec); });

  const jump = document.createElement('span');
  jump.className='tb-pagejump';
  jump.innerHTML='<span>стр.</span>';
  const pageInput=document.createElement('input');
  pageInput.type='number'; pageInput.min='1'; pageInput.max=String(rec.pages); pageInput.value=String(rec.page);
  pageInput.setAttribute('aria-label','Номер страницы');
  pageInput.addEventListener('change',()=>{
    const n=Math.max(1,Math.min(rec.pages,parseInt(pageInput.value,10)||1));
    rec.page=n; renderViewer(rec);
  });
  jump.appendChild(pageInput);
  const info = document.createElement('span');
  info.className='tb-pageinfo';
  info.textContent = `/ ${rec.pages}`;

  const next = document.createElement('button');
  next.type='button';
  next.className='tb-btn'; next.textContent='›';
  next.disabled = rec.page>=rec.pages;
  next.addEventListener('click', ()=>{ rec.page++; renderViewer(rec); });

  rec.ui.controls.appendChild(prev);
  rec.ui.controls.appendChild(jump);
  rec.ui.controls.appendChild(info);
  rec.ui.controls.appendChild(next);
  rec.ui.controls.appendChild(zoomControl(rec, debounce(draw, 80)));
  const noteBtn=document.createElement('button'); noteBtn.type='button'; noteBtn.className='tb-print'; noteBtn.textContent='Добавить сноску';
  noteBtn.addEventListener('click',()=>{ const note=prompt('Сноска для страницы '+rec.page+':'); if(!note) return; rec.pdfNotes=rec.pdfNotes||[]; rec.pdfNotes.push({page:rec.page,text:note}); let box=rec.ui.viewport.querySelector('.pdf-notes'); if(!box){box=document.createElement('aside');box.className='pdf-notes';rec.ui.viewport.appendChild(box);} box.innerHTML='<b>Сноски к PDF</b><ol>'+rec.pdfNotes.map(n=>'<li>Стр. '+n.page+': '+escapeHtml(n.text)+'</li>').join('')+'</ol>'; });
  const exportBtn=document.createElement('button'); exportBtn.type='button'; exportBtn.className='tb-print'; exportBtn.textContent='Экспорт сносок HTML';
  exportBtn.addEventListener('click',()=>downloadViewerHtml(rec,'<h1>'+escapeHtml(rec.name)+'</h1><p>Сноски к PDF</p><ol>'+(rec.pdfNotes||[]).map(n=>'<li>Страница '+n.page+': '+escapeHtml(n.text)+'</li>').join('')+'</ol>'));
  rec.ui.controls.append(noteBtn,exportBtn);
  installZoomWheel(rec, stage);
}

function renderPptx(rec){
  const wrap = document.createElement('div');
  wrap.className = 'ppt-wrap';

  const slide = rec.slides[rec.slide] || {title:'', body:[]};
  const stage = document.createElement('div');
  stage.className = 'ppt-slide';
  stage.style.setProperty('--zoom', rec.zoom);
  const bodyHtml = slide.body.length
    ? slide.body.map(t=>`<p>${escapeHtml(t)}</p>`).join('')
    : (slide.title ? '' : '<span class="s-empty">Слайд без текстового содержимого</span>');
  stage.innerHTML = `
    ${slide.title ? `<div class="s-title">${escapeHtml(slide.title)}</div>` : ''}
    <div class="s-body">${bodyHtml}</div>
  `;
  wrap.appendChild(stage);

  const note = document.createElement('div');
  note.className = 'ppt-note';
  note.textContent = 'Упрощённый просмотр: показан только текст слайда, без изображений и исходного оформления.';
  wrap.appendChild(note);

  if(rec.slides.length > 1){
    const strip = document.createElement('div');
    strip.className = 'ppt-strip';
    rec.slides.forEach((s,i)=>{
      const th = document.createElement('div');
      th.className = 'ppt-thumb' + (i===rec.slide ? ' active' : '');
      th.textContent = i+1;
      th.addEventListener('click', ()=>{ rec.slide=i; renderViewer(rec); });
      strip.appendChild(th);
    });
    wrap.appendChild(strip);
  }

  rec.ui.viewport.innerHTML = '';
  rec.ui.viewport.appendChild(wrap);

  const prev = document.createElement('button');
  prev.type='button';
  prev.className='tb-btn'; prev.textContent='‹';
  prev.disabled = rec.slide<=0;
  prev.addEventListener('click', ()=>{ rec.slide--; renderViewer(rec); });

  const jump = document.createElement('span');
  jump.className='tb-pagejump';
  jump.innerHTML='<span>слайд</span>';
  const slideInput=document.createElement('input');
  slideInput.type='number'; slideInput.min='1'; slideInput.max=String(rec.slides.length); slideInput.value=String(rec.slide+1);
  slideInput.addEventListener('change',()=>{
    const n=Math.max(1,Math.min(rec.slides.length,parseInt(slideInput.value,10)||1));
    rec.slide=n-1; renderViewer(rec);
  });
  jump.appendChild(slideInput);
  const info = document.createElement('span');
  info.className='tb-pageinfo';
  info.textContent = `/ ${rec.slides.length}`;

  const next = document.createElement('button');
  next.type='button';
  next.className='tb-btn'; next.textContent='›';
  next.disabled = rec.slide>=rec.slides.length-1;
  next.addEventListener('click', ()=>{ rec.slide++; renderViewer(rec); });

  rec.ui.controls.appendChild(prev);
  rec.ui.controls.appendChild(jump);
  rec.ui.controls.appendChild(info);
  rec.ui.controls.appendChild(next);
  rec.ui.controls.appendChild(zoomControl(rec, ()=>{
    rec.ui.viewport.querySelector('.ppt-slide').style.setProperty('--zoom', rec.zoom);
  }));
  installZoomWheel(rec, wrap);
  const edit=document.createElement('button'); edit.type='button'; edit.className='tb-print'; edit.textContent='Редактировать текст';
  edit.addEventListener('click',()=>{ stage.contentEditable=stage.contentEditable!=='true'?'true':'false'; stage.classList.toggle('doc-editing',stage.contentEditable==='true'); });
  const save=document.createElement('button'); save.type='button'; save.className='tb-print'; save.textContent='Сохранить HTML';
  save.addEventListener('click',()=>downloadViewerHtml(rec,stage.outerHTML));
  rec.ui.controls.append(edit,save);
}

function renderImage(rec){
  const stage = document.createElement('div');
  stage.className = 'img-stage';
  stage.style.setProperty('--zoom', rec.zoom);
  const img = document.createElement('img');
  img.src = rec.mediaUrl;
  img.alt = rec.name;
  img.addEventListener('click', ()=>{
    rec.zoom = rec.zoom > 1 ? 1 : 2;
    stage.style.setProperty('--zoom', rec.zoom);
    stage.classList.toggle('zoomed', rec.zoom > 1);
  });
  stage.appendChild(img);
  rec.ui.viewport.innerHTML = '';
  rec.ui.viewport.appendChild(stage);

  rec.ui.controls.appendChild(zoomControl(rec, ()=>{
    stage.style.setProperty('--zoom', rec.zoom);
    stage.classList.toggle('zoomed', rec.zoom > 1);
  }));
  installZoomWheel(rec, stage);

  if(rec.imgW && rec.imgH){
    const info = document.createElement('span');
    info.className = 'tb-pageinfo';
    info.textContent = `${rec.imgW}×${rec.imgH}`;
    rec.ui.controls.appendChild(info);
  }
}

function renderVideo(rec){
  const stage = document.createElement('div');
  stage.className = 'video-stage';
  const video = document.createElement('video');
  video.src = rec.mediaUrl;
  video.controls = true;
  video.setAttribute('playsinline','');
  video.autoplay = false;
  stage.appendChild(video);
  rec.ui.viewport.innerHTML = '';
  rec.ui.viewport.appendChild(stage);
}

function audioStateKey(rec){
  return `uv-audio:${rec.name}:${rec.size}:${rec.ext}`;
}
function saveAudioPosition(rec){
  if(!rec.audioEl) return;
  try{ localStorage.setItem(audioStateKey(rec), String(rec.audioEl.currentTime||0)); }catch(e){}
}
function renderAudio(rec){
  const stage = document.createElement('div');
  stage.className = 'audio-stage';
  const card = document.createElement('div');
  card.className = 'audio-card';
  card.innerHTML = `
    <div class="audio-art"><span>&#9835;</span></div>
    <div class="a-name">${escapeHtml(rec.name)}</div>
    <div class="a-sub">${TYPES[rec.ext].label} · ${fmtSize(rec.size)}</div>
  `;
  const audio = rec.audioEl || document.createElement('audio');
  rec.audioEl = audio;
  audio.controls = true;
  audio.preload = 'metadata';
  if(audio.dataset.sourceUrl !== rec.mediaUrl){
    audio.src = rec.mediaUrl;
    audio.dataset.sourceUrl = rec.mediaUrl;
  }
  audio.setAttribute('playsinline','');
  audio.onloadedmetadata = ()=>{
    try{
      const saved=parseFloat(localStorage.getItem(audioStateKey(rec))||'0');
      if(saved>0 && saved<audio.duration-1) audio.currentTime=saved;
    }catch(e){}
    updateMediaSession(rec);
  };
  audio.ontimeupdate = debounce(()=>saveAudioPosition(rec), 700);
  audio.onpause = ()=>{ saveAudioPosition(rec); updateMediaSession(rec); };
  audio.onplay = ()=>{
    files.forEach(other=>{ if(other!==rec && other.audioEl && !other.audioEl.paused) other.audioEl.pause(); });
    updateMediaSession(rec);
  };
  card.appendChild(audio);
  stage.appendChild(card);
  rec.ui.viewport.innerHTML = '';
  rec.ui.viewport.appendChild(stage);
}
function updateMediaSession(rec){
  if(!('mediaSession' in navigator) || !rec.audioEl) return;
  try{
    navigator.mediaSession.metadata = new MediaMetadata({
      title: rec.name,
      artist: 'Universal Viewer',
      album: TYPES[rec.ext]?.label || 'Audio'
    });
    navigator.mediaSession.setActionHandler('play', ()=>rec.audioEl.play());
    navigator.mediaSession.setActionHandler('pause', ()=>rec.audioEl.pause());
    navigator.mediaSession.setActionHandler('seekbackward', ()=>{rec.audioEl.currentTime=Math.max(0,rec.audioEl.currentTime-10);});
    navigator.mediaSession.setActionHandler('seekforward', ()=>{rec.audioEl.currentTime=Math.min(rec.audioEl.duration||Infinity,rec.audioEl.currentTime+10);});
  }catch(e){}
}

function fullscreenControl(rec){
  const btn = document.createElement('button');
  btn.type='button';
  btn.className = 'tb-btn tb-fullscreen';
  btn.title = 'Полноэкранный режим';
  btn.textContent = '⛶';
  btn.addEventListener('click', ()=>{
    if(!document.fullscreenElement){
      (rec.ui.viewport.requestFullscreen || rec.ui.viewport.webkitRequestFullscreen || function(){}).call(rec.ui.viewport);
    } else {
      (document.exitFullscreen || document.webkitExitFullscreen || function(){}).call(document);
    }
  });
  return btn;
}



/* ---------- окно просмотрщика: каркас, отрисовка, печать, закрытие ---------- */
const files = [];   // реестр открытых просмотрщиков (нужен для взаимной паузы аудио)

function createViewerRec(item){
  return {
    id: item.id, name: item.n, ext: item.x, size: item.s,
    status: 'loading', error: null, progress: 0,
    zoom: 1, page: 1, pages: 0, sheet: 0, sheets: [], slide: 0, slides: [],
    searchTerm: '', audioEl: null, ui: null
  };
}

function mountViewer(rec, host){
  host.classList.add('vw');
  host.innerHTML = `
    <div class="vw-toolbar">
      <div class="tb-title"><span class="tb-badge">—</span><span class="tb-name">—</span></div>
      <div class="tb-spacer"></div>
      <div class="tb-search" hidden><input type="search" inputmode="search" autocomplete="off" placeholder="Поиск в документе"></div>
      <div class="tb-controls"></div>
      <button type="button" class="tb-print">Печать</button>
    </div>
    <div class="viewport"></div>`;
  const q = s => host.querySelector(s);
  rec.ui = {
    root: host, toolbar: q('.vw-toolbar'), badge: q('.tb-badge'), name: q('.tb-name'),
    search: q('.tb-search'), searchInput: q('.tb-search input'),
    controls: q('.tb-controls'), print: q('.tb-print'), viewport: q('.viewport')
  };
  rec.ui.toolbar.addEventListener('submit', e=>e.preventDefault());
  rec.ui.print.addEventListener('click', ()=>printViewer(rec));
  files.push(rec);
  renderViewer(rec);
}

function renderViewer(rec){
  if(!rec.ui) return;
  const t = TYPES[rec.ext] || {label:rec.ext.toUpperCase(), color:'var(--c-txt)', tint:'var(--c-txt-tint)'};
  rec.ui.badge.textContent = t.label;
  rec.ui.badge.style.setProperty('--accent', t.color);
  rec.ui.badge.style.color = t.color;
  rec.ui.badge.style.background = t.tint;
  rec.ui.name.textContent = rec.name;
  rec.ui.controls.innerHTML = '';
  hideSearchControl(rec);

  if(rec.status === 'loading'){
    const pct = Math.round((rec.progress||0)*100);
    rec.ui.viewport.innerHTML = `<div class="state-msg"><div class="spinner"></div><div class="m1">${rec.stage || 'Обработка файла…'}</div><div class="m2">${escapeHtml(rec.name)}${pct?' · '+pct+'%':''}</div></div>`;
    return;
  }
  if(rec.status === 'error'){
    rec.ui.viewport.innerHTML = `<div class="state-msg err"><div class="m1">Не удалось открыть файл</div><div class="m2">${escapeHtml(rec.error || 'Неизвестная ошибка')}</div></div>`;
    return;
  }

  if(rec.ext === 'doc' || rec.ext === 'docx' || rec.ext === 'html' || rec.ext === 'htm') renderDocx(rec);
  else if(rec.ext === 'xlsx' || rec.ext === 'xls' || rec.ext === 'csv') renderSheet(rec);
  else if(rec.ext === 'pdf') renderPdf(rec);
  else if(rec.ext === 'pptx') renderPptx(rec);
  else if(rec.ext === 'txt') renderTxt(rec);
  else if(rec.ext === 'md') renderMd(rec);
  else if(catOf(rec.ext) === 'image') renderImage(rec);
  else if(catOf(rec.ext) === 'video') renderVideo(rec);
  else if(catOf(rec.ext) === 'audio') renderAudio(rec);

  if(MEDIA_EXTS.has(rec.ext)) rec.ui.controls.appendChild(fullscreenControl(rec));
  if(!MEDIA_EXTS.has(rec.ext)) makeSearchControl(rec);
  if(typeof rec.onRender === 'function') rec.onRender();
}

/* Печать: содержимое окна копируется в служебный контейнер, остальной интерфейс скрывается стилем @media print. */
function printViewer(rec){
  if(!rec.ui || rec.status !== 'ready') return;
  const old = document.getElementById('printRoot');
  if(old) old.remove();
  const root = document.createElement('div');
  root.id = 'printRoot'; root.className = 'vw';
  const clone = rec.ui.viewport.cloneNode(true);
  const srcCanvases = rec.ui.viewport.querySelectorAll('canvas');
  clone.querySelectorAll('canvas').forEach((c,i)=>{
    try{
      const img = new Image();
      img.src = srcCanvases[i].toDataURL('image/png');
      img.style.maxWidth = '100%';
      c.replaceWith(img);
    }catch(_){}
  });
  root.appendChild(clone);
  document.body.appendChild(root);
  document.body.classList.add('printing');
  const done = ()=>{ document.body.classList.remove('printing'); root.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(()=>window.print(), 60);
}

function destroyViewer(rec){
  if(rec.audioEl){ saveAudioPosition(rec); rec.audioEl.pause(); rec.audioEl.removeAttribute('src'); rec.audioEl.load(); }
  if(rec.mediaUrl) URL.revokeObjectURL(rec.mediaUrl);
  if(rec.pdf && typeof rec.pdf.destroy === 'function') rec.pdf.destroy();
  const i = files.indexOf(rec);
  if(i >= 0) files.splice(i,1);
}

/* Состояние просмотра, которое переносится между устройствами. */
function viewerState(rec){
  return { zoom: rec.zoom, page: rec.page, sheet: rec.sheet, slide: rec.slide, searchTerm: rec.searchTerm };
}
function applyViewerState(rec, st){
  if(!st) return;
  rec.afterParse = ()=>{
    if(typeof st.zoom === 'number') rec.zoom = Math.max(0.5, Math.min(3, st.zoom));
    if(rec.ext === 'pdf' && st.page) rec.page = Math.max(1, Math.min(rec.pages||1, st.page));
    if((rec.ext==='xlsx'||rec.ext==='xls') && typeof st.sheet === 'number') rec.sheet = Math.max(0, Math.min(rec.sheets.length-1, st.sheet));
    if(rec.ext === 'pptx' && typeof st.slide === 'number') rec.slide = Math.max(0, Math.min(rec.slides.length-1, st.slide));
    if(st.searchTerm) rec.searchTerm = st.searchTerm;
  };
}
