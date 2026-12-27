// Marketplace shell: data loading, sticky ribbon, side panel, hash router, home KPIs.
(function(){
  "use strict";

  /* ---------- Config ---------- */
  // Always-on ribbon (three items, as in the sketch).
  var RIBBON = [
    {src:"market", key:"usdinr", label:"USD/INR", unit:"₹", dec:2},
    {src:"market", key:"gold24", label:"Gold", unit:"₹", dec:0, per:"10 g"},
    {src:"market", key:"silver", label:"Silver", unit:"₹", dec:0, per:"kg"}
  ];
  // Home page KPI cards (3 x 2). `to` is the section a card opens.
  var HOME_KPIS = [
    {src:"market", key:"sensex",    label:"SENSEX",       unit:"₹", dec:0, to:"market"},
    {src:"market", key:"nifty50",   label:"NIFTY 50",     unit:"₹", dec:0, to:"market"},
    {src:"market", key:"banknifty", label:"BANK NIFTY",   unit:"₹", dec:0, to:"market"},
    {src:"market", key:"brent",     label:"Brent crude",  unit:"$", dec:2, per:"per barrel", to:"market"},
    {src:"market", key:"repo",      label:"RBI repo rate", suffix:"%", dec:2, to:"loans"},
    {src:"crypto", key:"BTC",       label:"Bitcoin",      unit:"₹", dec:0, to:"crypto"}
  ];
  // Every section page has the same layout: 4 key KPIs (2 x 2) + a news column.
  var SECTIONS = {
    market:{title:"Market", kpis:[
      {src:"market", key:"sensex",    label:"SENSEX",      unit:"₹", dec:0},
      {src:"market", key:"nifty50",   label:"NIFTY 50",    unit:"₹", dec:0},
      {src:"market", key:"banknifty", label:"BANK NIFTY",  unit:"₹", dec:0},
      {src:"market", key:"brent",     label:"Brent crude", unit:"$", dec:2, per:"per barrel"}
    ]},
    metals:{title:"Metals", kpis:[
      {src:"market", key:"gold24", label:"Gold 24K", unit:"₹", dec:0, per:"per 10 g"},
      {src:"market", key:"silver", label:"Silver",   unit:"₹", dec:0, per:"per kg"},
      {src:"market", key:"copper", label:"Copper", unit:"₹", dec:2, per:"per kg", hint:"Global futures converted at USD/INR; Indian (MCX) prices differ"},
      {src:"market", key:"aluminium", label:"Aluminium", unit:"₹", dec:2, per:"per kg", hint:"Global futures converted at USD/INR; Indian (MCX) prices differ"}
    ]},
    funds:{title:"Mutual funds", kpis:[
      {src:"funds", key:"Nifty 50 index", label:"Nifty 50 index fund", unit:"₹", dec:2},
      {src:"funds", key:"Large cap",      label:"Large cap",           unit:"₹", dec:2},
      {src:"funds", key:"Flexi cap",      label:"Flexi cap",           unit:"₹", dec:2},
      {src:"funds", key:"Mid cap",        label:"Mid cap",             unit:"₹", dec:2}
    ]},
    loans:{title:"Loans", kpis:[
      {src:"loans", key:"Home loan",     label:"Home loan"},
      {src:"loans", key:"Personal loan", label:"Personal loan"},
      {src:"loans", key:"Car loan",      label:"Car loan"},
      {src:"market", key:"repo", label:"RBI repo rate", suffix:"%", dec:2}
    ]},
    crypto:{title:"Crypto", kpis:[
      {src:"crypto", key:"BTC", label:"Bitcoin",  unit:"₹", dec:0},
      {src:"crypto", key:"ETH", label:"Ethereum", unit:"₹", dec:0},
      {src:"crypto", key:"SOL", label:"Solana",   unit:"₹", dec:0},
      {src:"crypto", key:"XRP", label:"XRP",      unit:"₹", dec:2}
    ]}
  };
  var FILES = {market:"data/market.json", loans:"data/loans.json", funds:"data/funds.json", crypto:"data/crypto.json", news:"data/news.json"};
  var OPTIONAL = {loans:1, news:1}; // 404 is fine until they exist
  var POLL_MS = 5*60*1000;

  /* ---------- Helpers ---------- */
  function $(id){ return document.getElementById(id); }
  function el(tag, cls, text){
    var e = document.createElement(tag);
    if(cls) e.className = cls;
    if(text != null) e.textContent = text;
    return e;
  }
  function num(v){ return (typeof v === "number" && isFinite(v)) ? v : null; }
  function fmt(v, dec){
    var d = dec == null ? (Math.abs(v) >= 1000 ? 0 : 2) : dec;
    try { return new Intl.NumberFormat("en-IN",{minimumFractionDigits:d,maximumFractionDigits:d}).format(v); }
    catch(e){ return String(v.toFixed(d)); }
  }
  function lsGet(k){ try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch(e){ return null; } }
  function lsSet(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} }
  function ago(iso){
    var t = Date.parse(iso); if(!t) return "";
    var m = Math.max(0, Math.round((Date.now()-t)/60000));
    if(m < 1) return "just now";
    if(m < 60) return m + " min ago";
    var h = Math.round(m/60);
    return h < 48 ? h + " h ago" : Math.round(h/24) + " days ago";
  }

  /* ---------- Data store ---------- */
  var store = {market:null, loans:null, funds:null, crypto:null, news:null};
  Object.keys(store).forEach(function(k){ store[k] = lsGet("mp:" + k); });
  var busy = false, lastFetched = null, loadErrors = [];

  // Normalise a KPI definition to {value, change, changePct, stale, note} or null.
  function lookup(def){
    var d = store[def.src]; if(!d) return null;
    if(def.src === "market"){
      var it = (d.items || []).filter(function(x){ return x && x.key === def.key; })[0];
      return it || null;
    }
    if(def.src === "crypto"){
      var c = (d.coins || []).filter(function(x){ return x && x.symbol === def.key; })[0];
      return c ? {value:c.priceInr, change:null, changePct:c.changePct24h, note:"24h"} : null;
    }
    if(def.src === "funds"){
      var f = (d.funds || []).filter(function(x){ return x && x.category === def.key; })[0];
      if(!f) return null;
      var bits = [];
      if(num(f.ret1y) != null) bits.push("1Y " + (f.ret1y > 0 ? "+" : "") + f.ret1y.toFixed(2) + "%");
      if(num(f.ret3y) != null) bits.push("3Y CAGR " + (f.ret3y > 0 ? "+" : "") + f.ret3y.toFixed(2) + "%");
      return {value:f.nav, change:null, changePct:f.change1d, stale:f.stale, sub:bits.join(" · "), hint:f.fund};
    }
    if(def.src === "loans"){
      var l = (d.loans || []).filter(function(x){ return x && x.type === def.key; })[0];
      if(!l || num(l.low) == null) return null;
      var txt = num(l.high) != null ? l.low.toFixed(2) + "% – " + l.high.toFixed(2) + "%" : "from " + l.low.toFixed(2) + "%";
      return {text:txt, stale:l.stale, hint:"Indicative range across major lenders"};
    }
    return null;
  }
  function derived(def){
    if(def.key === "gsratio"){
      var g = lookup({src:"market", key:"gold24"}), s = lookup({src:"market", key:"silver"});
      if(g && s && num(g.value) && num(s.value)) return {value:(g.value/10)/(s.value/1000), stale:g.stale || s.stale, hint:def.hint};
    }
    return null;
  }
  function get(def){ return def.src === "derived" ? derived(def) : lookup(def); }
  function changeText(d, def){
    var ch = num(d.change), pc = num(d.changePct);
    if(ch == null && pc == null) return null;
    var dir = (ch || pc || 0) > 0 ? "up" : (ch || pc || 0) < 0 ? "down" : "flat";
    var arrow = dir === "up" ? "▲ " : dir === "down" ? "▼ " : "– ";
    var t = arrow + (ch != null ? (ch > 0 ? "+" : "") + fmt(ch, def.dec == null ? 2 : Math.max(def.dec, 2)) : "") +
            (pc != null ? (ch != null ? " (" : "") + (pc > 0 ? "+" : "") + pc.toFixed(2) + "%" + (ch != null ? ")" : "") : "");
    return {text:t, dir:dir};
  }
  function valueText(v, def){ return v == null ? "—" : (def.unit || "") + fmt(v, def.dec) + (def.suffix || ""); }

  // One KPI card, used on the home grid (tag "a", links to a section) and section pages (tag "div").
  function kpiEl(def, tag){
    var d = get(def) || {};
    var c = el(tag, "kpi" + (d.stale ? " stale" : ""));
    if(tag === "a") c.href = "#/" + def.to;
    c.appendChild(el("div", "name", def.label + (def.per ? " · " + def.per : "")));
    c.appendChild(el("div", "val", d.text ? d.text : valueText(num(d.value), def)));
    var ch = changeText(d, def);
    if(ch) c.appendChild(el("div", "chg " + ch.dir, ch.text + (d.note === "24h" ? " (24h)" : (d.src === "funds" || def.src === "funds" ? " (1d)" : ""))));
    if(d.sub) c.appendChild(el("div", "sub", d.sub));
    if(!d.text && d.value == null && def.src === "loans") c.appendChild(el("div", "sub", "Not available yet"));
    var hint = d.hint || def.hint;
    if(hint && tag !== "a") c.appendChild(el("div", "hint", hint));
    if(d.stale) c.appendChild(el("div", "note", "Last good value (latest fetch failed)"));
    return c;
  }

  /* ---------- Ribbon ---------- */
  function renderRibbon(){
    var box = $("ribbon"); box.textContent = "";
    RIBBON.forEach(function(def){
      var d = lookup(def) || {};
      var chip = el("div", "rchip" + (d.stale ? " stale" : ""));
      chip.appendChild(el("b", null, def.label + (def.per ? " /" + def.per : "")));
      chip.appendChild(el("span", "v", valueText(num(d.value), def)));
      var c = changeText(d, def);
      if(c){
        var pc = num(d.changePct);
        chip.appendChild(el("span", "c " + c.dir, pc != null ? (c.dir === "up" ? "▲ +" : c.dir === "down" ? "▼ " : "– ") + pc.toFixed(2) + "%" : c.text));
      }
      box.appendChild(chip);
    });
  }

  /* ---------- Header stamp ---------- */
  function renderStamp(){
    var m = store.market, s = "Loading…";
    if(m){
      s = (m.marketStatus ? m.marketStatus + " · " : "") + (m.asOf || "");
      if(m.fetchedAt) s += " · refreshed " + ago(m.fetchedAt);
    }
    $("stamp").textContent = s;
    $("stamp").title = s;
  }

  /* ---------- Pages ---------- */
  var pages = {};
  pages.home = function(main){
    main.appendChild(el("h1", "page", "Overview"));
    main.appendChild(el("p", "lead", "Key Indian market indicators. Select a card or use the menu for details."));
    if(loadErrors.length) main.insertBefore(el("div", "msg", "Couldn’t load " + loadErrors.join(", ") + ". Showing the last saved values where available."), main.firstChild);
    var grid = el("div", "kpis");
    HOME_KPIS.forEach(function(def){ grid.appendChild(kpiEl(def, "a")); });
    main.appendChild(grid);
    main.appendChild(el("div", "foot", "Figures are collected automatically from public sources and can lag the exchanges. Not a trading feed and not financial advice. Cards with a dashed border show the last good value because the latest fetch failed."));
  };

  // Section pages: 4 KPIs (2 x 2) on the left, news on the right.
  function newsEl(key){
    var box = el("aside", "news");
    box.setAttribute("aria-label", SECTIONS[key].title + " news");
    box.appendChild(el("h2", null, "News"));
    var items = store.news && store.news.sections && store.news.sections[key];
    if(!items || !items.length){
      box.appendChild(el("div", "news-empty", store.news ? "No headlines right now." : "News isn’t available yet."));
      return box;
    }
    var ul = el("ul");
    items.slice(0, 8).forEach(function(n){
      if(!n || !/^https:\/\//i.test(n.link)) return;
      var li = el("li");
      var a = el("a");
      a.href = n.link; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.appendChild(el("span", "arr", "→"));
      var txt = el("span", "txt");
      txt.appendChild(el("span", "hl", n.title));
      txt.appendChild(el("span", "meta", (n.source ? n.source + " · " : "") + ago(n.published)));
      a.appendChild(txt);
      li.appendChild(a); ul.appendChild(li);
    });
    box.appendChild(ul);
    return box;
  }

  Object.keys(SECTIONS).forEach(function(k){
    pages[k] = function(main){
      main.appendChild(el("h1", "page", SECTIONS[k].title));
      if(loadErrors.length) main.appendChild(el("div", "msg", "Couldn’t load " + loadErrors.join(", ") + ". Showing the last saved values where available."));
      var wrap = el("div", "sec");
      var grid = el("div", "kpis2");
      SECTIONS[k].kpis.forEach(function(def){ grid.appendChild(kpiEl(def, "div")); });
      wrap.appendChild(grid);
      wrap.appendChild(newsEl(k));
      main.appendChild(wrap);
    };
  });

  /* ---------- Router ---------- */
  function route(){
    var r = (location.hash.replace(/^#\/?/, "") || "").split("/")[0];
    if(r && !SECTIONS[r]) r = "";
    var main = $("main"); main.textContent = "";
    // Section pages fit the viewport; only the news list scrolls.
    main.classList.toggle("fit", !!r);
    document.body.classList.toggle("fit", !!r);
    (pages[r || "home"])(main);
    Array.prototype.forEach.call(document.querySelectorAll(".side a"), function(a){
      var on = a.getAttribute("data-route") === r;
      a.classList.toggle("active", on);
      if(on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    document.title = (r ? SECTIONS[r].title + " · " : "") + "Marketplace";
    if(isMobile()) setSide(false);
    window.scrollTo(0, 0);
  }
  function renderAll(){ renderStamp(); renderRibbon(); route(); }

  /* ---------- Side panel ---------- */
  function isMobile(){ return window.matchMedia("(max-width:760px)").matches; }
  function setSide(open){
    document.body.classList.toggle("side-closed", !open);
    $("menu").setAttribute("aria-expanded", String(open));
    $("scrim").hidden = !(open && isMobile());
  }
  $("menu").addEventListener("click", function(){ setSide(document.body.classList.contains("side-closed")); });
  $("scrim").addEventListener("click", function(){ setSide(false); });
  document.addEventListener("keydown", function(e){ if(e.key === "Escape" && isMobile()) setSide(false); });
  window.addEventListener("hashchange", route);

  /* ---------- Loading ---------- */
  function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  async function load(manual){
    if(busy) return;
    busy = true; $("reload").disabled = true;
    var t0 = Date.now();
    if(manual === true) $("loader").hidden = false;
    var bad = [];
    await Promise.all(Object.keys(FILES).map(async function(k){
      try {
        var r = await fetch(FILES[k] + "?t=" + Date.now(), {cache:"no-store"});
        if(r.status === 404 && OPTIONAL[k]) return; // not generated yet
        if(!r.ok) throw new Error("HTTP " + r.status);
        store[k] = await r.json(); lsSet("mp:" + k, store[k]);
      } catch(e){ bad.push(k); }
    }));
    loadErrors = bad;
    lastFetched = Date.now();
    renderAll();
    if(manual === true){
      var left = 1100 - (Date.now() - t0); // keep the loader up long enough to register
      if(left > 0) await sleep(left);
      $("loader").hidden = true;
    }
    $("reload").disabled = false; busy = false;
  }

  $("reload").addEventListener("click", function(){ load(true); });
  setSide(!isMobile());
  renderAll();
  load();
  setInterval(function(){ if(!document.hidden) load(); }, POLL_MS);
  document.addEventListener("visibilitychange", function(){
    if(!document.hidden && lastFetched && Date.now() - lastFetched > POLL_MS) load();
  });
})();
