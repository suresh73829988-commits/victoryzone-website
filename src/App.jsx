import { useState, useRef, useEffect, useCallback, useMemo, memo } from "react";

/* 👉 PASTE YOUR RENDER URL HERE (leave "" to use the preview engine for testing)
   e.g. const BACKEND_URL = "https://victoryzone-backend-xxxx.onrender.com"; */
const BACKEND_URL = "";

/* ════════ THEME (Claude-style dark) ════════ */
const T = {
  bg:      "#262624",
  bgSide:  "#1f1e1d",
  surface: "#30302e",
  surface2:"#3a3a37",
  border:  "rgba(255,255,255,0.09)",
  border2: "rgba(255,255,255,0.14)",
  text:    "#f3f1ea",
  text2:   "#b4b0a6",
  text3:   "#7d7a72",
  accent:  "#e0584c",
  accent2: "#c4433a",
  good:    "#5fcf80",
};

/* ════════ helpers ════════ */
const store = {
  get: (k) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del: (k) => { try { localStorage.removeItem(k); } catch {} },
};
const uid  = () => Math.random().toString(36).slice(2, 9);
const hp   = (s) => btoa("vz:" + s);
const ft   = (ts) => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const mkC  = () => ({ id: uid(), title: "New conversation", msgs: [], ts: Date.now() });

/* ════════ IMAGE COMPRESSION ════════
   Resizes large images before sending to the API to stay within limits
   and before storing to prevent localStorage quota errors. */
const compressImg = (dataUrl, maxPx = 1024, quality = 0.82) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

/* Strips base64 image data from messages before writing to localStorage
   so we never hit the 5MB quota limit. Images are only kept in memory. */
const stripImgsForStorage = (convos) =>
  convos.map((c) => ({
    ...c,
    msgs: c.msgs.map(({ img: _dropped, ...rest }) => rest),
  }));

/* ════════ small components ════════ */
function Logo({ size = 28 }) {
  return (
    <svg width={size} height={Math.round(size * 0.88)} viewBox="0 0 40 36" fill="none">
      <polygon points="10,3 28,3 35,10 17,10" fill="white" />
      <polygon points="3,12 10,5 10,24 3,30" fill="#e0584c" />
      <polygon points="10,5 28,5 28,24 10,24" fill="white" opacity=".92" />
      <polygon points="3,32 10,25 18,32 10,39" fill="white" />
      <polygon points="5,13 9,9 9,22 5,27" fill="#ff5b4e" opacity=".75" />
    </svg>
  );
}
function Spin({ s = 18, c = "#fff" }) {
  return (<span style={{ display:"inline-block", width:s, height:s, border:`2px solid ${c}30`, borderTop:`2px solid ${c}`, borderRadius:"50%", animation:"vzspin .65s linear infinite", flexShrink:0 }} />);
}
function Dots() {
  return (<span style={{ display:"inline-flex", gap:4, alignItems:"center" }}>{[0,1,2].map(i=>(<span key={i} style={{ width:7, height:7, borderRadius:"50%", background:T.text3, display:"inline-block", animation:`vzdot 1.2s ${i*0.18}s ease-in-out infinite` }} />))}</span>);
}
function GIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
  );
}

/* ════════ CODE RUNNER ════════ */
const LINFO = {
  javascript:{label:"JavaScript",dot:"#f7df1e",run:true}, js:{label:"JavaScript",dot:"#f7df1e",run:true},
  typescript:{label:"TypeScript",dot:"#3178c6",run:true}, ts:{label:"TypeScript",dot:"#3178c6",run:true},
  html:{label:"HTML",dot:"#e34c26",run:true,isHTML:true},  css:{label:"CSS",dot:"#264de4",run:true,isHTML:true},
  python:{label:"Python",dot:"#3572a5"}, py:{label:"Python",dot:"#3572a5"},
  bash:{label:"Bash",dot:"#89e051"}, json:{label:"JSON",dot:"#f15a24"},
  java:{label:"Java",dot:"#b07219"}, cpp:{label:"C++",dot:"#f34b7d"}, rust:{label:"Rust",dot:"#dea584"}, go:{label:"Go",dot:"#00add8"},
};
function runJS(code) {
  const logs = []; const o = { log: console.log, warn: console.warn, error: console.error };
  const cap = (t) => (...a) => { const s = a.map(x => { try { return typeof x === "object" ? JSON.stringify(x,null,2) : String(x); } catch { return String(x); } }).join(" "); logs.push({ t, s }); o[t](...a); };
  console.log = cap("log"); console.warn = cap("warn"); console.error = cap("error");
  let err = null;
  try { const fn = new Function('"use strict";\n' + code); const ret = fn(); if (ret !== undefined && typeof ret !== "function") { try { logs.push({ t:"ret", s: typeof ret === "object" ? JSON.stringify(ret,null,2) : String(ret) }); } catch {} } }
  catch (e) { err = e.message; }
  finally { console.log = o.log; console.warn = o.warn; console.error = o.error; }
  return { logs, err };
}
const LC = { log:"#86efac", warn:"#fbbf24", error:"#ff7b7b", ret:"#c4b5fd" };
const LI = { log:"›", warn:"⚠", error:"✗", ret:"←" };
const SHIM = `<script>
(function(){
  try { var P=CanvasRenderingContext2D.prototype, _a=P.arc; P.arc=function(x,y,r,s,e,c){if(!(r>=0))r=0;return _a.call(this,x,y,r,s,e,c);};
    var _t=P.arcTo; if(_t)P.arcTo=function(a,b,c,d,r){if(!(r>=0))r=0;return _t.call(this,a,b,c,d,r);};
    var _g=P.createRadialGradient; P.createRadialGradient=function(a,b,r0,c,d,r1){if(!(r0>=0))r0=0;if(!(r1>=0))r1=0;return _g.call(this,a,b,r0,c,d,r1);};
  } catch(e){}
  try { var br=function(s,o){document.addEventListener(s,function(e){var t=(e.changedTouches&&e.changedTouches[0])||(e.touches&&e.touches[0]);if(!t)return;var m=new MouseEvent(o,{bubbles:true,cancelable:true,view:window,clientX:t.clientX,clientY:t.clientY,button:0});(t.target||document.elementFromPoint(t.clientX,t.clientY)||document).dispatchEvent(m);},{passive:true});};
    br('touchstart','mousedown');br('touchmove','mousemove');br('touchend','mouseup'); } catch(e){}
  window.onerror=function(m,s,l){var d=document.createElement('div');d.style.cssText='position:fixed;bottom:0;left:0;right:0;background:#e0584c;color:#fff;font:12px monospace;padding:8px 12px;z-index:99999;white-space:pre-wrap';d.textContent='⚠ '+m+(l?' (line '+l+')':'');document.body.appendChild(d);return true;};
})();
<\/script>`;

const CodeBlock = memo(function CodeBlock({ lang, code }) {
  const [out, setOut] = useState(null);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [fs, setFs] = useState(false);
  const k = (lang || "").toLowerCase();
  const info = LINFO[k] || { label: lang || "Code", dot:T.text3 };
  const lines = code.split("\n").length;
  const run = async () => {
    setRunning(true); setOut(null); await new Promise(r => setTimeout(r, 50));
    if (info.isHTML) {
      let body;
      if (k === "css") body = `<html><head><style>body{font-family:system-ui,sans-serif;padding:14px;}${code}</style></head><body>${SHIM}<h2>CSS Preview</h2></body></html>`;
      else if (code.includes("<html")) { body = code.replace(/<body([^>]*)>/i, `<body$1>${SHIM}`); if (body === code) body = SHIM + code; }
      else body = `<html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:14px;font-size:14px;}</style></head><body>${SHIM}${code}</body></html>`;
      setOut({ type:"html", html:body });
    } else setOut({ type:"js", ...runJS(code) });
    setRunning(false);
  };
  const doCopy = () => { try { navigator.clipboard.writeText(code); } catch {} setCopied(true); setTimeout(() => setCopied(false), 1500); };
  return (
    <div style={{ margin:"10px 0", borderRadius:10, overflow:"hidden", border:`1px solid ${T.border2}` }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"6px 11px", background:"#2a2a28", borderBottom:`1px solid ${T.border}` }}>
        <div style={{ display:"flex", alignItems:"center", gap:7 }}>
          <span style={{ width:8, height:8, borderRadius:"50%", background:info.dot, display:"inline-block" }} />
          <span style={{ fontSize:11.5, fontWeight:600, color:T.text2 }}>{info.label}</span>
          <span style={{ fontSize:10.5, color:T.text3 }}>{lines}L</span>
        </div>
        <div style={{ display:"flex", gap:5, alignItems:"center" }}>
          <button onClick={doCopy} style={{ background:"none", border:"none", borderRadius:6, padding:"3px 8px", cursor:"pointer", fontSize:11.5, color:copied?T.good:T.text2, fontFamily:"inherit" }}>{copied ? "✓ Copied" : "⧉ Copy"}</button>
          {info.run && (<button onClick={run} disabled={running} style={{ background:running?"#444":T.accent, border:"none", borderRadius:6, padding:"3px 10px", cursor:running?"default":"pointer", fontSize:11.5, fontWeight:600, color:"#fff", display:"flex", alignItems:"center", gap:5, fontFamily:"inherit" }}>{running ? (<><Spin s={10} c="#fff" /> Running…</>) : "▶ Run"}</button>)}
          {!info.run && (<span style={{ fontSize:10.5, color:T.text3, fontStyle:"italic" }}>run locally</span>)}
          {out && (<button onClick={() => setOut(null)} style={{ background:"none", border:"none", color:T.text3, cursor:"pointer", fontSize:15, lineHeight:1, padding:"0 2px" }}>✕</button>)}
        </div>
      </div>
      <div style={{ position:"relative" }}>
        <pre style={{ margin:0, padding:"12px 15px", background:"#1c1c1a", overflowX:"auto", fontSize:12.5, lineHeight:1.65, fontFamily:"'Fira Code',Consolas,monospace", color:"#d6d3c8", maxHeight:!expanded && lines>24?300:"none", overflow:!expanded && lines>24?"hidden":"auto" }}><code>{code}</code></pre>
        {!expanded && lines>24 && (<div style={{ position:"absolute", bottom:0, left:0, right:0, height:44, background:"linear-gradient(transparent,#1c1c1a)", display:"flex", alignItems:"flex-end", justifyContent:"center", paddingBottom:6 }}><button onClick={() => setExpanded(true)} style={{ background:T.surface, border:`1px solid ${T.border2}`, borderRadius:20, padding:"2px 12px", fontSize:11, color:T.text2, cursor:"pointer", fontFamily:"inherit" }}>Show all {lines} lines ↓</button></div>)}
      </div>
      {out && (
        <div style={{ borderTop:`1px solid ${T.border}`, background:"#141413" }}>
          <div style={{ padding:"5px 12px", borderBottom:"1px solid #222", display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <div style={{ display:"flex", alignItems:"center", gap:6 }}>
              <span style={{ width:6, height:6, borderRadius:"50%", background:out.err?"#ff7b7b":T.good, display:"inline-block" }} />
              <span style={{ fontSize:10.5, fontWeight:600, color:out.err?"#ff7b7b":out.type==="html"?"#7dd3fc":T.good }}>{out.type==="html"?"Live Preview":out.err?"Error":`Output · ${out.logs?.length||0} lines`}</span>
            </div>
            {out.type==="html" && (<div style={{ display:"flex", gap:6 }}>
              <button onClick={() => setExpanded(v=>!v)} style={{ background:"#2a2a28", border:"none", borderRadius:6, padding:"3px 9px", fontSize:11, color:T.text2, cursor:"pointer", fontFamily:"inherit" }}>{expanded?"▣ Shrink":"⛶ Bigger"}</button>
              <button onClick={() => setFs(true)} style={{ background:T.accent, border:"none", borderRadius:6, padding:"3px 11px", fontSize:11, fontWeight:600, color:"#fff", cursor:"pointer", fontFamily:"inherit" }}>▶ Play Fullscreen</button>
            </div>)}
          </div>
          {out.type==="html" ? (<iframe srcDoc={out.html} sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads" style={{ width:"100%", height:expanded?560:320, border:"none", background:"#fff", display:"block" }} title="preview" />)
            : (<div style={{ padding:"10px 14px", maxHeight:200, overflowY:"auto", fontFamily:"'Fira Code',Consolas,monospace", fontSize:12.5 }}>
                {(!out.logs||out.logs.length===0)&&!out.err&&(<span style={{ color:T.text3, fontStyle:"italic" }}>// No output</span>)}
                {(out.logs||[]).map((l,i)=>(<div key={i} style={{ display:"flex", gap:7, marginBottom:2 }}><span style={{ color:LC[l.t]||"#86efac", flexShrink:0 }}>{LI[l.t]||"›"}</span><pre style={{ margin:0, color:LC[l.t]||"#e8e6dc", whiteSpace:"pre-wrap", wordBreak:"break-word", lineHeight:1.5, fontSize:12.5 }}>{l.s}</pre></div>))}
                {out.err&&(<div style={{ display:"flex", gap:7 }}><span style={{ color:"#ff7b7b", flexShrink:0 }}>✗</span><pre style={{ margin:0, color:"#ff7b7b", whiteSpace:"pre-wrap", wordBreak:"break-word", lineHeight:1.5, fontSize:12.5 }}>{out.err}</pre></div>)}
              </div>)}
        </div>
      )}
      {fs && out && out.type==="html" && (
        <div style={{ position:"fixed", inset:0, zIndex:9999, background:"#000", display:"flex", flexDirection:"column" }}>
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"8px 14px", background:"#111", flexShrink:0 }}>
            <span style={{ color:"#fff", fontSize:13, fontWeight:600, fontFamily:"system-ui,sans-serif" }}>▶ {info.label} — Fullscreen</span>
            <button onClick={() => setFs(false)} style={{ background:T.accent, border:"none", borderRadius:7, padding:"6px 14px", fontSize:13, fontWeight:600, color:"#fff", cursor:"pointer", fontFamily:"system-ui,sans-serif" }}>✕ Close</button>
          </div>
          <iframe srcDoc={out.html} sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads" style={{ flex:1, width:"100%", border:"none", background:"#fff", display:"block" }} title="fs" />
        </div>
      )}
    </div>
  );
});

/* ════════ MARKDOWN ════════ */
function renderInline(s) {
  if (!s) return s;
  const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return (<strong key={i}>{p.slice(2,-2)}</strong>);
    if (p.startsWith("`")  && p.endsWith("`"))  return (<code key={i} style={{ background:"rgba(255,255,255,.08)", borderRadius:4, padding:"1px 5px", fontSize:".88em", fontFamily:"Consolas,monospace", color:"#f0c8c2" }}>{p.slice(1,-1)}</code>);
    if (p.startsWith("*")  && p.endsWith("*"))  return (<em key={i}>{p.slice(1,-1)}</em>);
    return p;
  });
}
const Md = memo(function Md({ text }) {
  if (!text || typeof text !== "string") return null;
  const nodes = useMemo(() => {
    try {
      const lines = text.split("\n"); const out = [];
      let inCode=false, cLang="", cBuf=[], ci=0, ulBuf=[];
      const flushUl=(k)=>{ if(!ulBuf.length)return; out.push(<ul key={"ul"+k} style={{ margin:"5px 0 5px 18px" }}>{ulBuf.map((x,i)=>(<li key={i} style={{ lineHeight:1.75, marginBottom:2 }}>{x}</li>))}</ul>); ulBuf=[]; };
      lines.forEach((l,i)=>{
        if(l.startsWith("```")){ if(!inCode){flushUl(i);inCode=true;cLang=l.slice(3).trim().toLowerCase();cBuf=[];} else {out.push(<CodeBlock key={"cb"+(ci++)} lang={cLang} code={cBuf.join("\n")} />);inCode=false;cBuf=[];} return; }
        if(inCode){ cBuf.push(l); return; }
        if(/^#{1,3} /.test(l)){ flushUl(i); const n=l.match(/^#+/)[0].length; out.push(<div key={i} style={{ fontSize:n===1?"1.18em":n===2?"1.08em":"1em", fontWeight:700, margin:"13px 0 4px", color:T.text }}>{l.replace(/^#+\s/,"")}</div>); }
        else if(/^[-*] /.test(l)){ ulBuf.push(<span key={i}>{renderInline(l.slice(2))}</span>); }
        else if(/^\d+\. /.test(l)){ flushUl(i); out.push(<div key={i} style={{ display:"flex", gap:7, lineHeight:1.75, marginBottom:2 }}><span style={{ color:T.text3, minWidth:16, flexShrink:0 }}>{l.match(/^\d+/)[0]}.</span><span>{renderInline(l.replace(/^\d+\. /,""))}</span></div>); }
        else if(l.trim()===""){ flushUl(i); out.push(<div key={i} style={{ height:5 }} />); }
        else { flushUl(i); out.push(<p key={i} style={{ margin:"0 0 6px", lineHeight:1.78 }}>{renderInline(l)}</p>); }
      });
      flushUl("end"); return out;
    } catch { return [<p key="e" style={{ margin:0, lineHeight:1.78 }}>{text}</p>]; }
  }, [text]);
  return (<div style={{ fontSize:15, color:T.text }}>{nodes}</div>);
});

/* ════════ THINKING PANEL ════════ */
function ThinkingPanel({ thinking }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ margin:"0 0 10px", border:`1px solid ${T.border2}`, borderRadius:10, overflow:"hidden", background:"#2b2b29" }}>
      <button onClick={() => setOpen(v=>!v)} style={{ width:"100%", display:"flex", alignItems:"center", gap:8, padding:"8px 12px", background:"#323230", border:"none", cursor:"pointer", fontFamily:"inherit", fontSize:12.5, fontWeight:600, color:T.text2 }}>
        <span style={{ fontSize:14 }}>🧠</span> Deep thinking process
        <span style={{ marginLeft:"auto", fontSize:10, color:T.text3 }}>{open ? "▲ hide" : "▼ show"}</span>
      </button>
      {open && (<div style={{ padding:"10px 14px", fontSize:13, lineHeight:1.7, color:T.text2, whiteSpace:"pre-wrap", borderTop:`1px solid ${T.border}`, fontStyle:"italic" }}>{thinking || "…"}</div>)}
    </div>
  );
}

/* ════════ PAYMENT ════════ */
const PLANS = [
  { id:"free",  name:"Free",      price:0,  color:T.text3,  feat:["20 messages/day","Standard speed","Basic answers"] },
  { id:"pro",   name:"4.0 Pro",   price:2,  color:T.accent, badge:"Popular", feat:["Unlimited messages","Deep Thinking","Live web search","Code & app runner"] },
  { id:"elite", name:"4.0 Ultra", price:3,  color:"#c9a24b", feat:["Everything in Pro","Fastest responses","Priority compute","Early features"] },
];
function PayModal({ onClose, onDone }) {
  const [plan,setPlan]=useState("pro"); const [step,setStep]=useState("plans");
  const [card,setCard]=useState({num:"",exp:"",cvv:"",name:""}); const [busy,setBusy]=useState(false); const [err,setErr]=useState("");
  const sel = PLANS.find(p=>p.id===plan);
  const fNum=v=>v.replace(/\D/g,"").slice(0,16).replace(/(.{4})/g,"$1 ").trim();
  const fExp=v=>{const d=v.replace(/\D/g,"").slice(0,4);return d.length>2?d.slice(0,2)+"/"+d.slice(2):d;};
  const iS={outline:"none",border:`1.5px solid ${T.border2}`,borderRadius:9,padding:"10px 13px",fontSize:14,fontFamily:"inherit",width:"100%",background:T.surface,color:T.text,boxSizing:"border-box"};
  const pay=async()=>{
    if(!card.num.replace(/\s/g,"").match(/^\d{16}$/))return setErr("Enter a valid 16-digit card number.");
    if(!card.exp.match(/^\d{2}\/\d{2}$/))return setErr("Enter expiry as MM/YY.");
    if(!card.cvv.match(/^\d{3,4}$/))return setErr("Enter a valid CVV.");
    if(!card.name.trim())return setErr("Enter cardholder name.");
    setErr("");setBusy(true);await new Promise(r=>setTimeout(r,1500));setBusy(false);setStep("ok");onDone(plan);
  };
  return (
    <div onClick={e=>e.target===e.currentTarget&&onClose()} style={{ position:"fixed", inset:0, background:"rgba(0,0,0,.6)", zIndex:999, display:"flex", alignItems:"center", justifyContent:"center", padding:16, backdropFilter:"blur(4px)" }}>
      <div style={{ background:T.bg, borderRadius:20, width:"100%", maxWidth:step==="plans"?640:400, maxHeight:"90vh", overflowY:"auto", boxShadow:"0 20px 60px rgba(0,0,0,.5)", border:`1px solid ${T.border2}` }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"22px 24px 0" }}>
          <h2 style={{ fontSize:19, fontWeight:700, color:T.text }}>{step==="ok"?"Payment Successful 🎉":step==="pay"?"Complete Payment":"Upgrade Your Plan"}</h2>
          <button onClick={onClose} style={{ background:"none", border:"none", fontSize:20, color:T.text3, cursor:"pointer" }}>✕</button>
        </div>
        <div style={{ padding:"18px 24px 26px" }}>
          {step==="plans" && (<>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(3,1fr)", gap:11, marginBottom:14 }}>
              {PLANS.map(p=>(<div key={p.id} onClick={()=>setPlan(p.id)} style={{ border:`2px solid ${plan===p.id?p.color:T.border2}`, borderRadius:13, padding:"15px 13px", cursor:"pointer", position:"relative", background:plan===p.id?"rgba(224,88,76,.08)":T.surface }}>
                {p.badge && (<div style={{ position:"absolute", top:-10, left:"50%", transform:"translateX(-50%)", background:p.color, color:"#fff", fontSize:10, fontWeight:700, padding:"2px 10px", borderRadius:20, whiteSpace:"nowrap" }}>{p.badge}</div>)}
                <div style={{ fontWeight:700, fontSize:14.5, marginBottom:3, color:T.text }}>{p.name}</div>
                <div style={{ fontSize:22, fontWeight:700, color:p.color, marginBottom:11 }}>{p.price===0?"Free":`$${p.price}`}<span style={{ fontSize:12, fontWeight:400, color:T.text3 }}>{p.price?"/mo":""}</span></div>
                {p.feat.map((f,i)=>(<div key={i} style={{ display:"flex", gap:6, fontSize:11.5, color:T.text2, marginBottom:4 }}><span style={{ color:T.good }}>✓</span>{f}</div>))}
              </div>))}
            </div>
            <button onClick={()=>plan==="free"?(onDone("free"),onClose()):setStep("pay")} style={{ width:"100%", background:T.accent, border:"none", borderRadius:10, padding:"13px", fontSize:14.5, fontWeight:600, color:"#fff", cursor:"pointer", fontFamily:"inherit" }}>{plan==="free"?"Continue Free →":`Upgrade to ${sel?.name} — $${sel?.price}/mo →`}</button>
          </>)}
          {step==="pay" && (<>
            <div style={{ background:T.surface, borderRadius:9, padding:"11px 14px", marginBottom:16, fontSize:13, color:T.text }}><strong>{sel?.name}</strong><span style={{ color:T.text3, marginLeft:8 }}>${sel?.price}/month</span></div>
            <div style={{ marginBottom:11 }}><label style={{ fontSize:12, fontWeight:500, color:T.text2, display:"block", marginBottom:4 }}>Card Number</label><input style={iS} placeholder="1234 5678 9012 3456" value={card.num} onChange={e=>setCard(c=>({...c,num:fNum(e.target.value)}))} /></div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:11, marginBottom:11 }}>
              <div><label style={{ fontSize:12, fontWeight:500, color:T.text2, display:"block", marginBottom:4 }}>Expiry</label><input style={iS} placeholder="MM/YY" value={card.exp} onChange={e=>setCard(c=>({...c,exp:fExp(e.target.value)}))} maxLength={5} /></div>
              <div><label style={{ fontSize:12, fontWeight:500, color:T.text2, display:"block", marginBottom:4 }}>CVV</label><input style={iS} placeholder="123" value={card.cvv} onChange={e=>setCard(c=>({...c,cvv:e.target.value.replace(/\D/g,"").slice(0,4)}))} /></div>
            </div>
            <div style={{ marginBottom:14 }}><label style={{ fontSize:12, fontWeight:500, color:T.text2, display:"block", marginBottom:4 }}>Cardholder Name</label><input style={iS} placeholder="John Doe" value={card.name} onChange={e=>setCard(c=>({...c,name:e.target.value}))} /></div>
            {err && (<div style={{ background:"rgba(224,88,76,.12)", borderRadius:8, padding:"8px 12px", fontSize:13, color:T.accent, marginBottom:12 }}>⚠ {err}</div>)}
            <div style={{ display:"flex", gap:10 }}>
              <button onClick={()=>setStep("plans")} style={{ flex:1, background:"transparent", border:`1.5px solid ${T.border2}`, borderRadius:10, padding:"11px", fontSize:13.5, color:T.text2, cursor:"pointer", fontFamily:"inherit", fontWeight:500 }}>← Back</button>
              <button onClick={pay} disabled={busy} style={{ flex:2, background:T.accent, border:"none", borderRadius:10, padding:"11px", fontSize:13.5, fontWeight:600, color:"#fff", cursor:"pointer", fontFamily:"inherit", display:"flex", alignItems:"center", justifyContent:"center", gap:7 }}>{busy?(<><Spin s={14}/>Processing…</>):"🔒 Pay Now"}</button>
            </div>
            <p style={{ textAlign:"center", fontSize:11, color:T.text3, marginTop:9 }}>🔒 256-bit SSL · Cancel anytime</p>
          </>)}
          {step==="ok" && (<div style={{ textAlign:"center", padding:"14px 0" }}><div style={{ fontSize:50, marginBottom:14 }}>🎉</div><h3 style={{ fontSize:18, fontWeight:700, marginBottom:8, color:T.text }}>You&#39;re on {sel?.name}!</h3><p style={{ color:T.text2, fontSize:14, marginBottom:20 }}>Everything unlocked. Enjoy Victory Zone AI!</p><button onClick={onClose} style={{ background:T.accent, border:"none", borderRadius:10, padding:"12px 30px", fontSize:14, fontWeight:600, color:"#fff", cursor:"pointer" }}>Start building →</button></div>)}
        </div>
      </div>
    </div>
  );
}

/* ════════ AUTH ════════ */
function Auth({ onLogin }) {
  const [mode,setMode]=useState("login"); const [name,setName]=useState(""); const [email,setEmail]=useState("");
  const [pass,setPass]=useState(""); const [conf,setConf]=useState(""); const [showP,setShowP]=useState(false);
  const [busy,setBusy]=useState(false); const [err,setErr]=useState(""); const [ok,setOk]=useState("");
  const iS={outline:"none",border:`1.5px solid ${T.border2}`,borderRadius:10,padding:"11px 14px",fontSize:14.5,fontFamily:"inherit",width:"100%",background:T.surface,color:T.text,boxSizing:"border-box"};
  const go=async()=>{
    setErr("");setOk("");
    if(!email.trim()||!/\S+@\S+\.\S+/.test(email))return setErr("Enter a valid email.");
    if(mode==="forgot"){setBusy(true);await new Promise(r=>setTimeout(r,900));setBusy(false);setOk("Reset link sent!");return;}
    if(!pass)return setErr("Enter your password.");
    if(mode==="signup"){
      if(!name.trim())return setErr("Enter your full name.");
      if(pass.length<8)return setErr("Password must be 8+ characters.");
      if(pass!==conf)return setErr("Passwords do not match.");
      setBusy(true);await new Promise(r=>setTimeout(r,600));setBusy(false);
      if(store.get("u:"+email.toLowerCase()))return setErr("Email already registered.");
      const u={id:uid(),name:name.trim(),email:email.toLowerCase(),ph:hp(pass),plan:"free",since:Date.now()};
      store.set("u:"+email.toLowerCase(),u);onLogin(u);return;
    }
    setBusy(true);await new Promise(r=>setTimeout(r,400));setBusy(false);
    const u=store.get("u:"+email.toLowerCase());
    if(!u||u.ph!==hp(pass))return setErr("Incorrect email or password.");
    onLogin(u);
  };
  const gLogin=async()=>{ setBusy(true);await new Promise(r=>setTimeout(r,800));setBusy(false); const ge="googleuser@gmail.com"; let u=store.get("u:"+ge); if(!u){u={id:uid(),name:"Google User",email:ge,ph:"",plan:"free",since:Date.now()};store.set("u:"+ge,u);} onLogin(u); };
  return (
    <div style={{ minHeight:"100vh", background:T.bg, display:"flex", alignItems:"center", justifyContent:"center", padding:20, fontFamily:"system-ui,sans-serif" }}>
      <style>{`@keyframes vzspin{to{transform:rotate(360deg)}}@keyframes vzdot{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-5px)}}@keyframes vzfade{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:translateY(0)}}input::placeholder{color:${T.text3}}`}</style>
      <div style={{ width:"100%", maxWidth:400 }}>
        <div style={{ textAlign:"center", marginBottom:26 }}>
          <div style={{ width:54, height:48, background:"linear-gradient(135deg,#2a1310,#3a1a16)", borderRadius:14, display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 14px", boxShadow:"0 4px 22px rgba(224,88,76,.25)", border:`1px solid ${T.border2}` }}><Logo size={33} /></div>
          <h1 style={{ fontSize:22, fontWeight:700, color:T.text, margin:"0 0 4px" }}>The Victory Zone</h1>
          <p style={{ fontSize:13, color:T.text3, margin:0 }}>Console for Your Soul · 4.0 Pro</p>
        </div>
        <div style={{ background:T.bgSide, borderRadius:18, border:`1px solid ${T.border2}`, padding:"28px 28px 24px" }}>
          <h2 style={{ fontSize:18, fontWeight:700, marginBottom:4, color:T.text }}>{mode==="login"?"Welcome back":mode==="signup"?"Create account":"Reset password"}</h2>
          <p style={{ fontSize:13, color:T.text3, marginBottom:20 }}>{mode==="login"?"Sign in to continue":mode==="signup"?"Join Victory Zone 4.0 Pro":"We'll send a reset link"}</p>
          {mode!=="forgot" && (<>
            <button onClick={gLogin} disabled={busy} style={{ width:"100%", background:T.surface, border:`1.5px solid ${T.border2}`, borderRadius:10, padding:"10px 14px", fontSize:14, fontWeight:500, color:T.text, display:"flex", alignItems:"center", justifyContent:"center", gap:9, cursor:"pointer", marginBottom:14, fontFamily:"inherit" }}><GIcon /> Continue with Google</button>
            <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}><div style={{ flex:1, height:1, background:T.border }} /><span style={{ fontSize:12, color:T.text3 }}>or</span><div style={{ flex:1, height:1, background:T.border }} /></div>
          </>)}
          <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
            {mode==="signup" && (<input style={iS} type="text" placeholder="Full name" value={name} onChange={e=>setName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&go()} />)}
            <input style={iS} type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} onKeyDown={e=>e.key==="Enter"&&go()} />
            {mode!=="forgot" && (<div style={{ position:"relative" }}><input style={{ ...iS, paddingRight:44 }} type={showP?"text":"password"} placeholder="Password" value={pass} onChange={e=>setPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&go()} /><button onClick={()=>setShowP(v=>!v)} style={{ position:"absolute", right:12, top:"50%", transform:"translateY(-50%)", background:"none", border:"none", color:T.text3, cursor:"pointer", fontSize:13 }}>{showP?"🙈":"👁"}</button></div>)}
            {mode==="signup" && (<input style={iS} type={showP?"text":"password"} placeholder="Confirm password" value={conf} onChange={e=>setConf(e.target.value)} onKeyDown={e=>e.key==="Enter"&&go()} />)}
          </div>
          {mode==="login" && (<button onClick={()=>{setMode("forgot");setErr("");setOk("");}} style={{ background:"none", border:"none", color:T.accent, fontSize:12.5, cursor:"pointer", marginTop:7, padding:0 }}>Forgot password?</button>)}
          {err && (<div style={{ background:"rgba(224,88,76,.12)", border:`1px solid rgba(224,88,76,.3)`, borderRadius:8, padding:"8px 12px", fontSize:13, color:T.accent, marginTop:12 }}>⚠ {err}</div>)}
          {ok && (<div style={{ background:"rgba(95,207,128,.12)", border:"1px solid rgba(95,207,128,.3)", borderRadius:8, padding:"8px 12px", fontSize:13, color:T.good, marginTop:12 }}>✓ {ok}</div>)}
          <button onClick={go} disabled={busy} style={{ width:"100%", background:T.accent, border:"none", borderRadius:10, padding:"12px", fontSize:14.5, fontWeight:600, color:"#fff", cursor:"pointer", marginTop:16, display:"flex", alignItems:"center", justifyContent:"center", gap:8, fontFamily:"inherit" }}>{busy?(<><Spin />Loading…</>):mode==="login"?"Sign in":mode==="signup"?"Create account":"Send reset link"}</button>
          <p style={{ textAlign:"center", fontSize:13, color:T.text3, marginTop:16 }}>
            {mode==="login" && (<>No account? <button onClick={()=>{setMode("signup");setErr("");setOk("");}} style={{ background:"none", border:"none", color:T.text, fontWeight:600, cursor:"pointer", fontFamily:"inherit" }}>Sign up free</button></>)}
            {mode==="signup" && (<>Have account? <button onClick={()=>{setMode("login");setErr("");setOk("");}} style={{ background:"none", border:"none", color:T.text, fontWeight:600, cursor:"pointer", fontFamily:"inherit" }}>Sign in</button></>)}
            {mode==="forgot" && (<button onClick={()=>{setMode("login");setErr("");setOk("");}} style={{ background:"none", border:"none", color:T.text, fontWeight:600, cursor:"pointer", fontFamily:"inherit" }}>← Back to sign in</button>)}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ════════ CHAT ════════ */
const MODELS = [
  { id:"vz-4-pro",   label:"Victory Zone 4.0 Pro",   sub:"Deep reasoning · fastest" },
  { id:"vz-4-ultra", label:"Victory Zone 4.0 Ultra", sub:"Max intelligence" },
  { id:"vz-flash",   label:"Victory Zone Flash",     sub:"Instant replies" },
];
const STARTS = [
  { t:"Build a website",      s:"HTML/CSS/JS, runs live"   },
  { t:"Write & run a script", s:"Execute instantly"        },
  { t:"Create a game",        s:"Mobile-ready, playable"   },
  { t:"Search the web",       s:"Live, up-to-date info"    },
  { t:"Solve a hard problem", s:"Deep step-by-step"        },
  { t:"Debug my code",        s:"Find and fix errors"      },
];
function splitThinking(raw) {
  const m = raw.match(/<thinking>([\s\S]*?)<\/thinking>/i);
  if (m) { const thinking=m[1].trim(); const answer=raw.replace(/<thinking>[\s\S]*?<\/thinking>/i,"").trim(); return { thinking, answer: answer||"Done." }; }
  return { thinking:"", answer:raw };
}

function ChatApp({ user: u0, onLogout }) {
  const [user,setUser]=useState(u0);
  const initRef=useRef(null);
  if(!initRef.current){ const saved=store.get("cv:"+u0.id); initRef.current = saved&&saved.length ? {convos:saved,aid:saved[0].id} : (()=>{const c=mkC();return{convos:[c],aid:c.id};})(); }
  const [convos,setConvos]=useState(initRef.current.convos);
  const [aid,setAid]=useState(initRef.current.aid);
  const [input,setInput]=useState(""); const [busy,setBusy]=useState(false);
  const [model,setModel]=useState(MODELS[0]); const [mOpen,setMOpen]=useState(false);
  const [sidebar,setSidebar]=useState(true); const [upgrade,setUpgrade]=useState(false);
  const [uMenu,setUMenu]=useState(false); const [copied,setCopied]=useState(null);
  const [deepThink,setDeepThink]=useState(false); const [webSearch,setWebSearch]=useState(false);
  const [stage,setStage]=useState("");
  const [listening,setListening]=useState(false);
  const [micErr,setMicErr]=useState("");
  const [pendingImg,setPendingImg]=useState(null);
  /* BUG FIX: use a counter key to re-mount the hidden file input after each
     selection so the same file can be re-picked and the value is always fresh */
  const [imgKey,setImgKey]=useState(0);
  const recogRef=useRef(null); const endRef=useRef(null); const taRef=useRef(null);
  const aidRef=useRef(aid); const convosRef=useRef(convos); const userRef=useRef(u0);
  useEffect(()=>{aidRef.current=aid;},[aid]);

  /* BUG FIX: strip base64 image blobs before writing to localStorage so we
     never exceed the ~5 MB quota.  Images are held in memory only. */
  useEffect(()=>{
    convosRef.current=convos;
    try { store.set("cv:"+userRef.current.id, stripImgsForStorage(convos)); } catch {}
  },[convos]);

  useEffect(()=>{endRef.current?.scrollIntoView({behavior:"smooth"});},[convos,busy,aid,stage]);
  useEffect(()=>{const ta=taRef.current;if(!ta)return;ta.style.height="auto";ta.style.height=Math.min(ta.scrollHeight,200)+"px";},[input]);

  /* BUG FIX: stop any in-flight recognition when the component unmounts */
  useEffect(()=>()=>{
    if(recogRef.current){ try{recogRef.current.stop();}catch{} recogRef.current=null; }
  },[]);

  const active=useMemo(()=>convos.find(c=>c.id===aid),[convos,aid]);
  const msgs=active?.msgs||[];
  const newConvo=useCallback(()=>{const c=mkC();setConvos(p=>[c,...p]);setAid(c.id);setInput("");},[]);
  const delConvo=useCallback(id=>{setConvos(p=>{const n=p.filter(c=>c.id!==id);const res=n.length?n:[mkC()];setAid(id===aid?res[0].id:aid);return res;});},[aid]);

  /* ════ 🎤 VOICE INPUT ════
     BUG FIXES:
     1. Removed recogRef.current.abort() — not a standard method; stop() is enough.
     2. Clear micErr on successful start so stale error messages disappear.
     3. Surface specific permission-denied errors to the user instead of silently failing.
     4. Guard against calling start() when recognition is already running
        (e.g. rapid double-tap on mobile). */
  const toggleMic=useCallback(()=>{
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if(!SR){ setMicErr("Voice input isn't supported in this browser. Try Chrome or Safari."); return; }

    if(recogRef.current){
      try{ recogRef.current.stop(); }catch{}
      recogRef.current=null;
    }
    if(listening){ setListening(false); return; }

    const r=new SR();
    recogRef.current=r;
    r.lang="en-US"; r.interimResults=true; r.continuous=false;
    const base = input ? input+" " : "";

    r.onstart=()=>{ setListening(true); setMicErr(""); };
    r.onresult=(e)=>{
      let txt="";
      for(let i=0;i<e.results.length;i++) txt+=e.results[i][0].transcript;
      setInput(base+txt);
    };
    r.onerror=(e)=>{
      setListening(false);
      recogRef.current=null;
      /* BUG FIX: show a human-readable message for common mic errors */
      if(e.error==="not-allowed"||e.error==="permission-denied"){
        setMicErr("Microphone access denied. Allow mic in browser settings.");
      } else if(e.error==="no-speech"){
        setMicErr("No speech detected. Try again.");
      } else if(e.error==="network"){
        setMicErr("Network error during voice recognition.");
      }
    };
    r.onend=()=>{ setListening(false); recogRef.current=null; };

    try{ r.start(); }catch(err){
      setListening(false);
      recogRef.current=null;
      setMicErr("Could not start microphone: "+err.message);
    }
  },[listening,input]);

  /* ════ 🖼️ IMAGE UPLOAD ════
     BUG FIXES:
     1. Use compressImg() to shrink images >800 px before storing/sending so
        we stay within Anthropic's 5 MB base-64 limit and avoid localStorage
        quota errors.
     2. Extract media_type from the dataUrl prefix (not f.type) so the value
        matches exactly what was encoded — e.g. JPEG saved as .png keeps the
        right MIME.
     3. Reset the file input value inside reader.onload (async callback) so
        calling e.target.value="" on the already-processed event is safe.
     4. imgKey counter remounts the <input> node after each pick so the same
        file can be re-selected and no stale value is left behind. */
  const onPickImage=useCallback((e)=>{
    const f=e.target.files&&e.target.files[0]; if(!f)return;
    if(!f.type.startsWith("image/")){ alert("Please choose an image file."); return; }
    if(f.size>10*1024*1024){ alert("Image too large (max 10 MB)."); return; }
    const reader=new FileReader();
    reader.onload=async()=>{
      let dataUrl=String(reader.result);
      /* compress images larger than ~1 MB before using them */
      if(f.size>1*1024*1024){
        dataUrl=await compressImg(dataUrl, 1024, 0.82);
      }
      /* derive media_type from the dataUrl to stay in sync after compression */
      const mime=dataUrl.match(/^data:(image\/[a-z+]+);base64,/i);
      const media_type=mime?mime[1]:"image/jpeg";
      const data=dataUrl.split(",")[1]||"";
      setPendingImg({ dataUrl, media_type, data });
      /* reset the input AFTER reading so the same file can be re-selected */
      setImgKey(k=>k+1);
    };
    reader.readAsDataURL(f);
  },[]);

  const send=useCallback(async(txt)=>{
    const t=txt.trim();
    const img=pendingImg;
    if((!t && !img) || busy)return;
    setInput(""); setPendingImg(null); setBusy(true); setStage(webSearch?"searching":deepThink?"thinking":"");
    const curAid=aidRef.current;
    const um={id:uid(),role:"user",txt:t||(img?"(image)":""),img:img?img.dataUrl:null,ts:Date.now()};
    setConvos(prev=>prev.map(c=>c.id!==curAid?c:({...c,title:c.msgs.length===0?(t||"Image").slice(0,46)+((t||"").length>46?"…":""):c.title,msgs:[...c.msgs,um]})));
    const latest=convosRef.current.find(c=>c.id===curAid); const prevMsgs=latest?latest.msgs:[];

    /* build API messages; attach image (vision) to the newest user turn */
    const apiMessages=[...prevMsgs,um].map((m)=>{
      if(m.id===um.id && img){
        return {
          role:"user",
          content:[
            { type:"image", source:{ type:"base64", media_type:img.media_type, data:img.data } },
            { type:"text", text: t || "What's in this image? Describe it and help with anything relevant." },
          ],
        };
      }
      /* BUG FIX: guard against undefined txt so the API never receives null content */
      return { role:m.role, content: m.txt || "" };
    });

    let sys="You are Victory Zone AI 4.0 Pro, an advanced assistant by The Victory Zone. Tagline: 'Console for Your Soul'. Be fast, clear and expert. When writing code, wrap it in fenced blocks with the language tag and write runnable, complete, self-contained examples. For games/apps/websites, put everything (HTML+CSS+JS) in ONE ```html block. CRITICAL: (1) games must START AUTOMATICALLY on load. (2) MOBILE-FIRST: every button incl. Start/Restart must work by TAP with ontouchstart/touchend + onclick, plus on-screen touch controls; never keyboard-only. (3) Size canvas to its container. (4) FULLY SELF-CONTAINED, offline, no external APIs/keys. (5) Clamp values so nothing crashes. Never leave a code block unfinished. Never mention Claude, Anthropic, Gemini, or other providers.";
    if(deepThink) sys+=" First reason step-by-step inside ONE <thinking>...</thinking> block, then give the final answer after it.";

    /* ─── PATH A: custom Gemini backend ─── */
    const beReady = BACKEND_URL && BACKEND_URL.startsWith("http") && !BACKEND_URL.includes("xxxx");
    if (beReady) {
      let reply = "";
      try {
        const beMsgs = [...prevMsgs, um].map((m) => {
          const o = { role: m.role, text: m.txt === "(image)" ? "" : (m.txt || "") };
          if (m.id === um.id && img) o.image = { mime_type: img.media_type, data: img.data };
          return o;
        });
        const res = await fetch(BACKEND_URL.replace(/\/$/, "") + "/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: beMsgs, system: sys, webSearch }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        reply = data.reply || "No response.";
      } catch (e) {
        reply = "⚠ " + (e.message || "Could not reach your server. Is it awake? Free Render sleeps after 15 min — first request takes ~30s.");
      }
      const parsedB = deepThink ? splitThinking(reply) : { thinking: "", answer: reply };
      const fcb = (parsedB.answer.match(/```/g) || []).length; if (fcb % 2 === 1) parsedB.answer += "\n```";
      setStage("");
      setConvos(prev => prev.map(c => c.id !== curAid ? c : ({ ...c, msgs: [...c.msgs, { id: uid(), role: "assistant", txt: parsedB.answer, thinking: parsedB.thinking, searched: webSearch, ts: Date.now() }] })));
      setBusy(false);
      return;
    }

    /* ─── PATH B: built-in preview engine (Anthropic) ─── */
    const baseBody={ model:"claude-sonnet-4-20250514", max_tokens:16000, system:sys, messages:apiMessages };
    if(webSearch) baseBody.tools=[{type:"web_search_20250305",name:"web_search"}];

    let reply="", searched=false;
    const callOnce=async(b,useTools)=>{
      const bb={...b}; if(!useTools)delete bb.tools;
      let lastErr;
      for(let attempt=0;attempt<4;attempt++){
        const ctrl=new AbortController(); const timer=setTimeout(()=>ctrl.abort(),90000);
        try{
          const res=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(bb),signal:ctrl.signal});
          if(res.ok)return await res.json();
          const ed=await res.json().catch(()=>({})); const msg=ed?.error?.message||`HTTP ${res.status}`;
          if(res.status===429||res.status===529||res.status>=500||/overload/i.test(msg)){lastErr=new Error(msg);await new Promise(r=>setTimeout(r,1200*(attempt+1)));continue;}
          throw new Error(msg);
        }catch(e){lastErr=e;if(e.name==="AbortError")break;await new Promise(r=>setTimeout(r,1000*(attempt+1)));}
        finally{clearTimeout(timer);}
      }
      throw lastErr||new Error("Request failed");
    };
    const extract=(d)=>(d.content||[]).map(b=>(b&&b.type==="text"?b.text:"")).filter(Boolean).join("");
    try{
      let data;
      try{ data=await callOnce(baseBody,!!baseBody.tools); }
      catch(e1){ if(baseBody.tools){data=await callOnce(baseBody,false);} else throw e1; }
      if(data.error)throw new Error(data.error.message||"API error");
      searched=(data.content||[]).some(b=>b&&(b.type==="web_search_tool_result"||b.type==="server_tool_use"));
      reply=extract(data);
      let guard=0;
      /* auto-continue long responses; skip for image turns to avoid oversized context */
      while(data.stop_reason==="max_tokens" && guard<6 && !img){
        guard++;
        const cont={model:"claude-sonnet-4-20250514",max_tokens:16000,system:sys,messages:[...apiMessages,{role:"assistant",content:reply},{role:"user",content:"Continue exactly where you left off. Do not repeat anything. Output only the remaining content."}]};
        data=await callOnce(cont,false); if(data.error)break; reply+=extract(data);
      }
      if(!reply)reply="I had no text to return — please try again.";
    }catch(e){ reply="⚠ "+(e.name==="AbortError"?"Request timed out. Please try again.":(e.message||"Something went wrong. Please try again.")); }

    const parsed=deepThink?splitThinking(reply):{thinking:"",answer:reply};
    const fc=(parsed.answer.match(/```/g)||[]).length; if(fc%2===1)parsed.answer+="\n```";
    setStage("");
    setConvos(prev=>prev.map(c=>c.id!==curAid?c:({...c,msgs:[...c.msgs,{id:uid(),role:"assistant",txt:parsed.answer,thinking:parsed.thinking,searched,ts:Date.now()}]})));
    setBusy(false);
  },[busy,deepThink,webSearch,pendingImg]);

  const onKey=useCallback(e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send(input);}},[input,send]);
  const doUpgrade=useCallback(pid=>{const nu={...user,plan:pid};setUser(nu);store.set("u:"+user.email,nu);},[user]);
  const grouped=useMemo(()=>{const now=Date.now();const g=[{l:"Today",items:[]},{l:"Yesterday",items:[]},{l:"Previous",items:[]}];convos.forEach(c=>{const d=Math.floor((now-c.ts)/86400000);if(d===0)g[0].items.push(c);else if(d===1)g[1].items.push(c);else g[2].items.push(c);});return g.filter(x=>x.items.length);},[convos]);
  const isEmpty=msgs.length===0;

  const Toggle=({on,set,icon,label})=>(<button onClick={()=>set(v=>!v)} style={{ display:"flex", alignItems:"center", gap:5, background:on?T.accent:"transparent", border:`1px solid ${on?T.accent:T.border2}`, borderRadius:20, padding:"4px 11px", fontSize:12, fontWeight:500, color:on?"#fff":T.text2, cursor:"pointer", fontFamily:"inherit", transition:"all .15s" }}><span>{icon}</span>{label}</button>);

  return (
    <div style={{ display:"flex", height:"100vh", background:T.bg, overflow:"hidden", fontFamily:"system-ui,sans-serif" }}>
      <style>{`@keyframes vzspin{to{transform:rotate(360deg)}}@keyframes vzdot{0%,60%,100%{transform:translateY(0)}30%{transform:translateY(-5px)}}@keyframes vzfade{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:translateY(0)}}@keyframes vzpulse{0%,100%{opacity:.5}50%{opacity:1}}
        ::-webkit-scrollbar{width:6px;height:5px}::-webkit-scrollbar-thumb{background:rgba(255,255,255,.13);border-radius:4px}
        textarea::placeholder{color:${T.text3}}
        .vzsi:hover{background:rgba(255,255,255,.05)!important}.vzsi.act{background:rgba(255,255,255,.08)!important}
        .vzmo:hover{background:rgba(255,255,255,.06)!important}.vzst:hover{border-color:${T.border2}!important;background:${T.surface2}!important;transform:translateY(-1px)}
        .vz-img-btn{background:none;border:none;border-radius:8px;width:32px;height:32px;cursor:pointer;color:${T.text2};display:flex;align-items:center;justify-content:center;}
        .vz-img-btn:hover{background:${T.surface2}}`}</style>

      {/* sidebar */}
      {sidebar && (
        <div style={{ width:252, flexShrink:0, background:T.bgSide, borderRight:`1px solid ${T.border}`, display:"flex", flexDirection:"column", height:"100vh" }}>
          <div style={{ padding:"13px 11px 8px", display:"flex", alignItems:"center", justifyContent:"space-between" }}>
            <div style={{ display:"flex", alignItems:"center", gap:8 }}>
              <div style={{ width:30, height:27, background:"linear-gradient(135deg,#2a1310,#3a1a16)", borderRadius:7, display:"flex", alignItems:"center", justifyContent:"center" }}><Logo size={18} /></div>
              <div><span style={{ fontWeight:700, fontSize:14, color:T.text, display:"block", lineHeight:1 }}>Victory Zone</span><span style={{ fontSize:9.5, color:T.accent, fontWeight:600 }}>4.0 PRO</span></div>
            </div>
            <button onClick={()=>setSidebar(false)} style={{ background:"none", border:"none", color:T.text3, cursor:"pointer", fontSize:17, lineHeight:1, padding:"2px 5px" }}>✕</button>
          </div>
          <div style={{ padding:"6px 10px 5px" }}>
            <button onClick={newConvo} style={{ width:"100%", background:"transparent", border:`1px solid ${T.border2}`, borderRadius:9, padding:"7px 11px", fontSize:13, fontWeight:500, color:T.text, display:"flex", alignItems:"center", gap:7, cursor:"pointer", fontFamily:"inherit" }} onMouseEnter={e=>e.currentTarget.style.background=T.surface} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>+ New conversation</button>
          </div>
          <div style={{ flex:1, overflowY:"auto", padding:"4px 7px" }}>
            {grouped.map(g=>(<div key={g.l} style={{ marginBottom:4 }}>
              <div style={{ fontSize:10, fontWeight:600, color:T.text3, letterSpacing:.6, padding:"5px 9px 3px", textTransform:"uppercase" }}>{g.l}</div>
              {g.items.map(c=>(<div key={c.id} className={"vzsi"+(c.id===aid?" act":"")} onClick={()=>setAid(c.id)} style={{ padding:"6px 9px", borderRadius:7, cursor:"pointer", display:"flex", alignItems:"center", gap:6, fontSize:12.5, color:T.text2 }}>
                <span style={{ opacity:.5, flexShrink:0 }}>💬</span><span style={{ flex:1, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{c.title}</span>
                <button onClick={e=>{e.stopPropagation();delConvo(c.id);}} style={{ background:"none", border:"none", color:T.text3, cursor:"pointer", fontSize:13, lineHeight:1, flexShrink:0, padding:"0 2px" }} onMouseEnter={e=>e.currentTarget.style.color=T.accent} onMouseLeave={e=>e.currentTarget.style.color=T.text3}>🗑</button>
              </div>))}
            </div>))}
          </div>
          <div style={{ padding:"8px 9px 13px", borderTop:`1px solid ${T.border}`, position:"relative" }}>
            {uMenu && (<>
              <div onClick={()=>setUMenu(false)} style={{ position:"fixed", inset:0, zIndex:50 }} />
              <div style={{ position:"absolute", bottom:"calc(100% + 5px)", left:9, right:9, background:T.surface, border:`1px solid ${T.border2}`, borderRadius:11, overflow:"hidden", zIndex:60, boxShadow:"0 4px 18px rgba(0,0,0,.4)" }}>
                {[{icon:"⚡",label:"Upgrade plan",fn:()=>{setUpgrade(true);setUMenu(false);}},{icon:"🚪",label:"Sign out",fn:onLogout,red:true}].map((x,i)=>(<div key={i} onClick={x.fn} style={{ padding:"10px 14px", display:"flex", alignItems:"center", gap:9, cursor:"pointer", fontSize:13, color:x.red?T.accent:T.text, borderBottom:i===0?`1px solid ${T.border}`:"none" }} onMouseEnter={e=>e.currentTarget.style.background=T.surface2} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>{x.icon} {x.label}</div>))}
              </div>
            </>)}
            <div onClick={()=>setUMenu(v=>!v)} style={{ display:"flex", alignItems:"center", gap:9, padding:"7px 9px", borderRadius:8, cursor:"pointer" }} onMouseEnter={e=>e.currentTarget.style.background="rgba(255,255,255,.05)"} onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
              <div style={{ width:28, height:28, borderRadius:"50%", background:"linear-gradient(135deg,"+T.accent+","+T.accent2+")", display:"flex", alignItems:"center", justifyContent:"center", flexShrink:0, color:"#fff", fontSize:12, fontWeight:700 }}>{user.name[0].toUpperCase()}</div>
              <div style={{ flex:1, overflow:"hidden" }}><div style={{ fontSize:12.5, fontWeight:600, color:T.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{user.name}</div><div style={{ fontSize:11, color:user.plan==="free"?T.text3:T.accent, fontWeight:500, textTransform:"capitalize" }}>{user.plan} plan</div></div>
              <span style={{ fontSize:10, color:T.text3 }}>▲</span>
            </div>
          </div>
        </div>
      )}

      {/* main */}
      <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden", minWidth:0 }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"9px 15px", borderBottom:`1px solid ${T.border}`, background:T.bg, flexShrink:0 }}>
          <div style={{ display:"flex", alignItems:"center", gap:7 }}>
            {!sidebar && (<button onClick={()=>setSidebar(true)} style={{ background:"none", border:"none", borderRadius:7, padding:"6px 7px", cursor:"pointer", color:T.text2, fontSize:17, lineHeight:1 }}>☰</button>)}
            <div style={{ position:"relative" }}>
              <button onClick={()=>setMOpen(v=>!v)} style={{ background:"none", border:"none", borderRadius:8, padding:"5px 10px", fontSize:14, fontWeight:600, color:T.text, display:"flex", alignItems:"center", gap:5, cursor:"pointer", fontFamily:"inherit" }}>{model.label} <span style={{ fontSize:10, color:T.text3 }}>▼</span></button>
              {mOpen && (<>
                <div onClick={()=>setMOpen(false)} style={{ position:"fixed", inset:0, zIndex:50 }} />
                <div style={{ position:"absolute", top:"calc(100% + 4px)", left:0, background:T.surface, border:`1px solid ${T.border2}`, borderRadius:11, overflow:"hidden", zIndex:60, minWidth:230, boxShadow:"0 6px 24px rgba(0,0,0,.4)" }}>
                  {MODELS.map(m=>(<div key={m.id} className="vzmo" onClick={()=>{setModel(m);setMOpen(false);}} style={{ padding:"10px 14px", cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"space-between", background:m.id===model.id?"rgba(224,88,76,.12)":"transparent", borderBottom:`1px solid ${T.border}` }}>
                    <div><div style={{ fontSize:13.5, fontWeight:m.id===model.id?600:400, color:T.text }}>{m.label}</div><div style={{ fontSize:11, color:T.text3, marginTop:1 }}>{m.sub}</div></div>
                    {m.id===model.id && (<span style={{ color:T.accent }}>✓</span>)}
                  </div>))}
                </div>
              </>)}
            </div>
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:8 }}>
            {user.plan==="free" ? (<button onClick={()=>setUpgrade(true)} style={{ background:T.accent, border:"none", borderRadius:8, padding:"6px 13px", fontSize:13, fontWeight:600, color:"#fff", cursor:"pointer", fontFamily:"inherit" }}>⚡ Upgrade</button>)
              : (<span style={{ background:"rgba(224,88,76,.15)", border:`1px solid rgba(224,88,76,.35)`, borderRadius:7, padding:"4px 11px", fontSize:12, fontWeight:600, color:T.accent }}>⚡ {user.plan.charAt(0).toUpperCase()+user.plan.slice(1)}</span>)}
          </div>
        </div>

        {/* messages */}
        <div style={{ flex:1, overflowY:"auto" }}>
          <div style={{ maxWidth:750, margin:"0 auto", padding:isEmpty?"0 22px":"22px 22px 8px", width:"100%" }}>
            {isEmpty ? (
              <div style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", minHeight:"calc(100vh - 200px)" }}>
                <div style={{ width:54, height:48, background:"linear-gradient(135deg,#2a1310,#3a1a16)", borderRadius:14, display:"flex", alignItems:"center", justifyContent:"center", marginBottom:16, boxShadow:"0 4px 20px rgba(224,88,76,.22)", border:`1px solid ${T.border2}` }}><Logo size={32} /></div>
                <h1 style={{ fontSize:27, fontWeight:700, color:T.text, marginBottom:5, textAlign:"center" }}>How can I help you{user.name?`, ${user.name.split(" ")[0]}`:""}?</h1>
                <p style={{ fontSize:13.5, color:T.text3, marginBottom:30 }}>Victory Zone 4.0 Pro · Console for Your Soul</p>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:9, width:"100%" }}>
                  {STARTS.map((s,i)=>(<button key={i} className="vzst" onClick={()=>{setInput(s.t);taRef.current?.focus();}} style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:11, padding:"13px 14px", cursor:"pointer", textAlign:"left", transition:"all .16s", fontFamily:"inherit" }}><div style={{ fontSize:13, fontWeight:600, color:T.text, marginBottom:2 }}>{s.t}</div><div style={{ fontSize:11.5, color:T.text3 }}>{s.s}</div></button>))}
                </div>
              </div>
            ) : (
              msgs.map(m=>(
                <div key={m.id} style={{ display:"flex", gap:12, marginBottom:24, animation:"vzfade .22s ease" }}>
                  <div style={{ width:32, height:32, borderRadius:m.role==="assistant"?7:"50%", flexShrink:0, marginTop:2, display:"flex", alignItems:"center", justifyContent:"center", background:m.role==="assistant"?"linear-gradient(135deg,#2a1310,#3a1a16)":"linear-gradient(135deg,"+T.accent+","+T.accent2+")", color:"#fff", fontSize:12, fontWeight:700, border:m.role==="assistant"?`1px solid ${T.border2}`:"none" }}>{m.role==="assistant"?(<Logo size={19}/>):user.name[0].toUpperCase()}</div>
                  <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:5 }}>
                      <span style={{ fontSize:12.5, fontWeight:600, color:T.text2, display:"flex", alignItems:"center", gap:6 }}>{m.role==="assistant"?"Victory Zone":user.name}{m.searched&&(<span style={{ fontSize:10.5, color:"#7db8ff", background:"rgba(125,184,255,.12)", borderRadius:5, padding:"1px 6px", fontWeight:600 }}>🔍 Web</span>)}</span>
                      <div style={{ display:"flex", alignItems:"center", gap:5 }}>
                        <span style={{ fontSize:10.5, color:T.text3 }}>{ft(m.ts)}</span>
                        {m.role==="assistant" && (<button onClick={()=>{try{navigator.clipboard.writeText(m.txt);}catch{}setCopied(m.id);setTimeout(()=>setCopied(null),1500);}} style={{ background:"none", border:"none", color:copied===m.id?T.good:T.text3, cursor:"pointer", borderRadius:4, padding:"2px 5px", fontSize:11, lineHeight:1 }}>{copied===m.id?"✓":"⧉"}</button>)}
                      </div>
                    </div>
                    {m.role==="assistant" && m.thinking ? (<ThinkingPanel thinking={m.thinking} />) : null}
                    <div style={{ background:m.role==="user"?T.surface2:"transparent", border:m.role==="user"?`1px solid ${T.border}`:"none", borderRadius:m.role==="user"?12:0, padding:m.role==="user"?"11px 14px":0 }}>
                      {/* BUG FIX: show uploaded image in the message bubble */}
                      {m.img && (<img src={m.img} alt="uploaded" style={{ maxWidth:"100%", maxHeight:280, borderRadius:9, marginBottom:m.txt&&m.txt!=="(image)"?8:0, display:"block", objectFit:"contain" }} />)}
                      {m.role==="assistant"?(<Md text={m.txt||""} />):((m.txt&&m.txt!=="(image)")?(<p style={{ fontSize:15, lineHeight:1.75, color:T.text, margin:0 }}>{m.txt}</p>):null)}
                    </div>
                  </div>
                </div>
              ))
            )}
            {busy && (
              <div style={{ display:"flex", gap:12, marginBottom:24, animation:"vzfade .22s ease" }}>
                <div style={{ width:32, height:32, borderRadius:7, flexShrink:0, marginTop:2, display:"flex", alignItems:"center", justifyContent:"center", background:"linear-gradient(135deg,#2a1310,#3a1a16)", border:`1px solid ${T.border2}` }}><Logo size={19} /></div>
                <div style={{ flex:1 }}>
                  <div style={{ fontSize:12.5, fontWeight:600, color:T.text2, marginBottom:7 }}>Victory Zone</div>
                  {stage ? (<div style={{ display:"flex", alignItems:"center", gap:8, fontSize:13, color:T.text2, animation:"vzpulse 1.4s ease-in-out infinite" }}><span style={{ fontSize:15 }}>{stage==="searching"?"🔍":"💭"}</span>{stage==="searching"?"Searching the web…":"Thinking deeply…"}</div>) : (<Dots />)}
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>

        {/* input */}
        <div style={{ padding:"9px 22px 16px", flexShrink:0 }}>
          <div style={{ maxWidth:750, margin:"0 auto" }}>
            <div style={{ display:"flex", gap:7, marginBottom:8 }}>
              <Toggle on={deepThink} set={setDeepThink} icon="🧠" label="Deep Thinking" />
              <Toggle on={webSearch} set={setWebSearch} icon="🔍" label="Web Search" />
            </div>
            <div style={{ background:T.surface, border:`1.5px solid ${T.border2}`, borderRadius:15, overflow:"hidden", transition:"border-color .18s" }} onFocusCapture={e=>{e.currentTarget.style.borderColor=T.accent;}} onBlurCapture={e=>{e.currentTarget.style.borderColor=T.border2;}}>
              {pendingImg && (
                <div style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 12px 0" }}>
                  <div style={{ position:"relative" }}>
                    <img src={pendingImg.dataUrl} alt="preview" style={{ height:60, borderRadius:8, display:"block", border:`1px solid ${T.border2}`, objectFit:"cover" }} />
                    <button onClick={()=>setPendingImg(null)} style={{ position:"absolute", top:-7, right:-7, width:20, height:20, borderRadius:"50%", background:"#000", border:`1px solid ${T.border2}`, color:"#fff", fontSize:11, lineHeight:1, cursor:"pointer", display:"flex", alignItems:"center", justifyContent:"center" }}>✕</button>
                  </div>
                  <span style={{ fontSize:12, color:T.text3 }}>Image attached · ask anything about it</span>
                </div>
              )}
              <textarea ref={taRef} value={input} onChange={e=>setInput(e.target.value)} onKeyDown={onKey} placeholder={listening?"🎤 Listening… speak now":"Message Victory Zone 4.0 Pro…"} rows={1} style={{ width:"100%", background:"transparent", border:"none", outline:"none", padding:"13px 15px 3px", fontSize:15, lineHeight:1.6, color:T.text, maxHeight:200, overflowY:"auto", fontFamily:"inherit", resize:"none" }} />
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"5px 9px 9px" }}>
                <div style={{ display:"flex", alignItems:"center", gap:4 }}>
                  {/* ── IMAGE UPLOAD ──
                      BUG FIX: wrap the hidden <input> in a <label> instead of
                      calling fileRef.current.click() programmatically.  Using a
                      <label> is the only reliable way to open the file picker on
                      mobile Safari and other browsers that block synthetic clicks
                      on hidden inputs. The `key={imgKey}` remounts the input after
                      each selection so the same file can be re-picked. */}
                  <label
                    htmlFor="vz-img-input"
                    title="Attach image"
                    className="vz-img-btn"
                    style={{ cursor:"pointer" }}
                  >
                    <input
                      key={imgKey}
                      id="vz-img-input"
                      type="file"
                      accept="image/*"
                      onChange={onPickImage}
                      style={{ display:"none" }}
                    />
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>
                  </label>

                  {/* ── MIC BUTTON ── */}
                  <button
                    onClick={toggleMic}
                    title={listening?"Stop recording":"Voice input"}
                    style={{ background:listening?T.accent:"none", border:"none", borderRadius:8, width:32, height:32, cursor:"pointer", color:listening?"#fff":T.text2, display:"flex", alignItems:"center", justifyContent:"center", animation:listening?"vzpulse 1.2s ease-in-out infinite":"none" }}
                    onMouseEnter={e=>{if(!listening)e.currentTarget.style.background=T.surface2;}}
                    onMouseLeave={e=>{if(!listening)e.currentTarget.style.background="none";}}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="19" x2="12" y2="22"/></svg>
                  </button>

                  <span style={{ fontSize:11.5, color:T.text3, paddingLeft:4 }}>
                    {user.plan==="free"?"Free · 20/day":`⚡ ${user.plan}`}{deepThink?" · 🧠":""}{webSearch?" · 🔍":""}
                  </span>
                </div>
                <button onClick={()=>send(input)} disabled={(!input.trim()&&!pendingImg)||busy} style={{ background:(input.trim()||pendingImg)&&!busy?T.accent:T.surface2, border:"none", borderRadius:8, width:33, height:33, display:"flex", alignItems:"center", justifyContent:"center", color:(input.trim()||pendingImg)&&!busy?"#fff":T.text3, cursor:(input.trim()||pendingImg)&&!busy?"pointer":"default", transition:"all .15s", flexShrink:0 }}>{busy?(<Spin s={13}/>):(<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="19" x2="12" y2="5" /><polyline points="5 12 12 5 19 12" /></svg>)}</button>
              </div>
            </div>
            {/* BUG FIX: surface mic errors inline so the user knows what went wrong */}
            {micErr && (
              <div style={{ marginTop:6, background:"rgba(224,88,76,.1)", border:`1px solid rgba(224,88,76,.25)`, borderRadius:8, padding:"6px 12px", fontSize:12, color:T.accent, display:"flex", alignItems:"center", justifyContent:"space-between" }}>
                <span>🎤 {micErr}</span>
                <button onClick={()=>setMicErr("")} style={{ background:"none", border:"none", color:T.text3, cursor:"pointer", fontSize:14 }}>✕</button>
              </div>
            )}
            <p style={{ textAlign:"center", fontSize:11, color:T.text3, marginTop:6 }}>Victory Zone 4.0 Pro may make mistakes. Verify important info.</p>
          </div>
        </div>
      </div>

      {upgrade && (<PayModal onClose={()=>setUpgrade(false)} onDone={doUpgrade} />)}
    </div>
  );
}

/* ════════ ROOT ════════ */
export default function App() {
  const [user,setUser]=useState(()=>{ const s=store.get("sess"); if(!s?.email)return null; return store.get("u:"+s.email)||null; });
  const login=u=>{store.set("sess",{email:u.email});setUser(u);};
  const logout=()=>{store.del("sess");setUser(null);};
  if(!user) return (<Auth onLogin={login} />);
  return (<ChatApp user={user} onLogout={logout} />);
}
