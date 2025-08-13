const USE_LOCAL_DATA = true; // true = use /data/*.json
const API_BASE = 'https://data.nepse.bot'; // fallback if USE_LOCAL_DATA=false
const AUTO_UPDATE_INTERVAL = 300000; // 5 min

// --- Utility functions ---
async function getJSON(url){
  const r = await fetch(url, {cache:'no-store'});
  if(!r.ok) throw new Error('HTTP '+r.status);
  return r.json();
}

function sma(values, period){
  const out = Array(values.length).fill(null);
  let sum=0, q=[];
  for(let i=0;i<values.length;i++){
    const v = values[i]; q.push(v); sum+=v;
    if(q.length>period){ sum-=q.shift(); }
    if(q.length===period){ out[i]=sum/period; }
  }
  return out;
}

function rsi(closes, period=14){
  const out = Array(closes.length).fill(null);
  let gains=0, losses=0;
  for(let i=1;i<closes.length;i++){
    const change = closes[i]-closes[i-1];
    const gain = Math.max(0, change), loss = Math.max(0, -change);
    if(i<=period){ gains+=gain; losses+=loss; if(i===period){ const rs=(gains/period)/((losses/period)||1e-9); out[i]=100-(100/(1+rs)); } }
    else { gains=(gains*(period-1)+gain)/period; losses=(losses*(period-1)+loss)/period; const rs=gains/(losses||1e-9); out[i]=100-(100/(1+rs)); }
  }
  return out;
}

function latest(arr){ for(let i=arr.length-1;i>=0;i--){ if(arr[i]!=null) return arr[i]; } return null; }

// --- Fetch OHLC ---
async function fetchBars(symbol, limit){
  if(USE_LOCAL_DATA){
    const rows = await getJSON(`./data/${symbol}.json`);
    return rows.slice(-limit);
  } else {
    return await getJSON(`${API_BASE}/history?symbol=${symbol}&limit=${limit}`);
  }
}

// --- Sandbox ---
async function runSandbox(){
  const sym = document.getElementById('symbolSel').value;
  const limit = parseInt(document.getElementById('bars').value,10);
  const f = parseInt(document.getElementById('smaFast').value,10);
  const s = parseInt(document.getElementById('smaSlow').value,10);
  const rp = parseInt(document.getElementById('rsiPeriod').value,10);
  const rb = parseInt(document.getElementById('rsiBuy').value,10);
  const rs = parseInt(document.getElementById('rsiSell').value,10);

  const rows = await fetchBars(sym, limit);
  const closes = rows.map(r=>Number(r.close));
  const sFast = sma(closes, f);
  const sSlow = sma(closes, s);
  const r = rsi(closes, rp);
  const lastClose = closes[closes.length-1];
  const lastFast = latest(sFast);
  const lastSlow = latest(sSlow);
  const lastRsi = latest(r);

  let signal='HOLD';
  if(lastFast!=null && lastSlow!=null && lastRsi!=null){
    if(lastFast>lastSlow && lastRsi>=rb) signal='BUY';
    else if(lastFast<lastSlow && lastRsi<=rs) signal='SELL';
  }
  document.getElementById('sandboxOut').textContent = `${sym}: ${signal} | Close ${lastClose} | SMA${f} ${lastFast?.toFixed(2)} / SMA${s} ${lastSlow?.toFixed(2)} | RSI${rp} ${lastRsi?.toFixed(2)}`;
}

// --- Notifications ---
function notifyUser(title, body){
  if('serviceWorker' in navigator && Notification.permission==='granted'){
    navigator.serviceWorker.controller.postMessage({type:'NOTIFY', title, body});
  }
}

// --- Main render board ---
async function renderBoard(data){
  const updated = document.getElementById('updated');
  updated.textContent = 'Updated: '+ new Date(data.updated_at).toLocaleString();

  const tbody = document.querySelector('#tbl tbody');
  const grid = document.getElementById('grid');
  tbody.innerHTML=''; grid.innerHTML='';

  const selectedSymbols = Array.from(document.querySelectorAll('.notifyChk:checked')).map(i=>i.value);

  data.results.forEach(r=>{
    // Table row
    const row = document.createElement('tr');
    row.className = r.signal || '';
    const kFast = Object.keys(r).find(k=>k.startsWith('sma') && k!=='smaSlow');
    const kSlow = Object.keys(r).filter(k=>k.startsWith('sma')).sort((a,b)=>parseInt(a.slice(3))-parseInt(b.slice(3)))[1] || 'sma30';
    const kRsi = Object.keys(r).find(k=>k.startsWith('rsi')) || 'rsi14';
    row.innerHTML = `
      <td>${r.symbol||''}</td>
      <td>${r.close??''}</td>
      <td>${r[kFast]??''}</td>
      <td>${r[kSlow]??''}</td>
      <td>${r[kRsi]??''}</td>
      <td><strong>${r.signal||''}</strong></td>
      <td>${r.date||''}</td>`;
    tbody.appendChild(row);

    // Mobile card
    const card = document.createElement('div');
    card.className='item';
    card.innerHTML=`
      <div class="row"><strong>${r.symbol}</strong> <span class="tag ${r.signal}">${r.signal}</span></div>
      <div class="row"><span>Close</span><span>${r.close}</span></div>
      <div class="row"><span>SMA</span><span>${r[kFast]} / ${r[kSlow]}</span></div>
      <div class="row"><span>RSI</span><span>${r[kRsi]}</span></div>
      <div class="row"><span>Date</span><span>${r.date}</span></div>`;
    grid.appendChild(card);

    // Notify if BUY/SELL for selected symbols
    if(r.signal==='BUY'||r.signal==='SELL'){
      if(selectedSymbols.length===0 || selectedSymbols.includes(r.symbol)){
        notifyUser(`${r.signal} Alert: ${r.symbol}`, `Close: ${r.close} | SMA${kFast}/${kSlow} | RSI${kRsi} ${r[kRsi]?.toFixed(2)}`);
      }
    }
  });

  // Populate symbol dropdown + notification checkboxes
  const sel = document.getElementById('symbolSel');
  sel.innerHTML='';
  const notifyDiv = document.getElementById('notifySymbols');
  notifyDiv.innerHTML='';
  data.results.forEach(r=>{
    const opt = document.createElement('option'); opt.value=r.symbol; opt.textContent=r.symbol;
    sel.appendChild(opt);

    const chk = document.createElement('input');
    chk.type='checkbox'; chk.value=r.symbol; chk.className='notifyChk'; chk.id='chk'+r.symbol;
    const lbl = document.createElement('label'); lbl.htmlFor='chk'+r.symbol; lbl.textContent=' '+r.symbol+' ';
    notifyDiv.appendChild(chk); notifyDiv.appendChild(lbl);
  });
}

// --- Init ---
(async function init(){
  if('Notification' in window && Notification.permission!=='granted'){
    await Notification.requestPermission();
  }

  const data = await getJSON('./signals.json');
  renderBoard(data);
  document.getElementById('runBtn').addEventListener('click', runSandbox);

  // Auto-update every 5 min
  setInterval(async ()=>{
    const newData = await getJSON('./signals.json');
    renderBoard(newData);
  }, AUTO_UPDATE_INTERVAL);
})();
