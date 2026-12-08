(function(){
"use strict";
var WALLET="CiVLxyHxyHa7bNhVZqLa3MzsW4g93tS6ntrAK16r6js2";
var RPCS=["https://solana-rpc.publicnode.com","https://api.mainnet-beta.solana.com"],rpcI=0; // official endpoint rejects some browser origins, so fall back to a second public RPC
var START=0.3;
var D=null;                       // data.json
var LIVE={sol:null,sol_t:0,usd:null,usd_t:0};
var shown=12;
var $=function(id){return document.getElementById(id)};
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
var TZ="Europe/Madrid";
var fDT=new Intl.DateTimeFormat("en-GB",{timeZone:TZ,day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
var fT=new Intl.DateTimeFormat("en-GB",{timeZone:TZ,hour:"2-digit",minute:"2-digit"});
var fS=new Intl.DateTimeFormat("en-GB",{timeZone:TZ,hour:"2-digit",minute:"2-digit",second:"2-digit"});
function dt(t){return fDT.format(new Date(t*1000))}
function tm(t){return fT.format(new Date(t*1000))}
function sgn(v){return v>0?"+":(v<0?"−":"")}
function sol(v,d){d=d==null?4:d;return sgn(v)+Math.abs(v).toFixed(d)}
function usd(v,d){d=d==null?2:d;return sgn(v)+"$"+Math.abs(v).toFixed(d)}
function cls(v){return v>0?"up":(v<0?"dn":"mu")}
function dur(s){if(s==null)return"—";s=Math.round(s);if(s<60)return s+"s";var m=Math.floor(s/60);if(m<60)return m+"m "+(s%60)+"s";return Math.floor(m/60)+"h "+(m%60)+"m"}
function ago(s){if(s<90)return Math.max(0,Math.round(s))+"s ago";if(s<5400)return Math.round(s/60)+" min ago";return Math.round(s/3600)+" h ago"}
function hue(str){var h=0;for(var i=0;i<str.length;i++)h=(h*31+str.charCodeAt(i))%360;return h}
function avatar(sym){var s=sym||"?";return '<div class="av" style="background:linear-gradient(135deg,hsl('+hue(s)+' 80% 70%),hsl('+((hue(s)+50)%360)+' 75% 62%))">'+esc(Array.from(s)[0].toUpperCase())+'</div>'}
function dex(m){return "https://dexscreener.com/solana/"+encodeURIComponent(m)}

/* ---------- derived headline numbers ---------- */
function headline(){
  var d=D,bal=d.balance,price=(LIVE.usd&&Date.now()-LIVE.usd_t<180000)?LIVE.usd:bal.sol_usd;
  var snapAge=Date.now()/1000-d.updated_ts;
  var liveOK=LIVE.sol!=null&&Date.now()-LIVE.sol_t<150000;
  var eq=bal.equity_sol,src="snapshot";
  if(liveOK){
    var openVal=0;
    if(Math.abs(LIVE.sol-bal.sol)<0.0006&&snapAge<900){ // nothing traded since the snapshot: add open positions
      d.open_positions.forEach(function(p){openVal+=p.size_sol+p.unrealized_sol});
    } else if(d.open_positions.length&&Math.abs(LIVE.sol-bal.sol)>=0.0006){ openVal=0; }
    eq=LIVE.sol+openVal;src="live";
  }
  var base=d.balance.equity_sol-d.pnl.today_sol;
  return {eq:eq,price:price,src:src,pnl:eq-START,today:eq-base,base:base,snapAge:snapAge,liveSol:liveOK?LIVE.sol:null,hasOpen:d.open_positions.length>0};
}

function renderHero(){
  var h=headline(),d=D;
  $("usd").textContent=h.price?("$"+(h.eq*h.price).toFixed(2)):"—";
  $("sol").textContent=h.eq.toFixed(4)+" SOL";
  var pct=h.pnl/START*100,b=$("pct");
  b.className="badge "+(Math.abs(pct)<0.005?"flat":(pct>0?"up":"dn"));
  b.innerHTML=(pct>=0?"▲ ":"▼ ")+sgn(pct)+Math.abs(pct).toFixed(1)+"%";
  var ps=$("pnl-sol");ps.textContent=sol(h.pnl);ps.className=cls(h.pnl);
  $("pnl-usd").textContent="SOL"+(h.price?" · "+usd(h.pnl*h.price):"");
  var ds=$("day-sol");ds.textContent=sol(h.today);ds.className=cls(h.today);
  $("day-usd").textContent="SOL"+(h.price?" · "+usd(h.today*h.price):"");
  $("start-usd").textContent="SOL"+(h.price?" · ≈ $"+(START*h.price).toFixed(2):"");
  var l=$("live");
  if(h.src==="live"){l.className="dotlive on";$("livetxt").textContent="Live · SOL $"+(h.price||0).toFixed(2)}
  else{l.className="dotlive";$("livetxt").textContent="Snapshot "+ago(h.snapAge)}
  var m=d.mode,mp=$("mode");mp.className="pill "+m.kind;mp.lastChild.textContent=m.label;
  $("modeline").textContent=m.detail+(d.open_positions.length?" · "+d.open_positions.length+" open":"");
  document.title=(h.price?"$"+(h.eq*h.price).toFixed(2)+" · ":"")+"Pump Bot";
}

/* ---------- chart ---------- */
function renderChart(){
  var d=D,h=headline(),host=$("chart");
  var pts=d.equity_history.slice(0,-1).map(function(p){return [p[0],p[1]]});
  pts.push([Math.round(Date.now()/1000),h.eq]);
  // collapse duplicate timestamps
  if(pts.length<2){host.innerHTML='<p class="empty">Waiting for data…</p>';return}
  var W=Math.max(280,Math.min(host.clientWidth||340,760)),H=W<420?210:250,pl=44,pr=14,pt=22,pb=26;
  var t0=pts[0][0],t1=pts[pts.length-1][0];if(t1-t0<600)t1=t0+600;
  var vals=pts.map(function(p){return p[1]}).concat([START]);
  var lo=Math.min.apply(null,vals),hi=Math.max.apply(null,vals),pad=(hi-lo)*0.18||0.01;lo-=pad;hi+=pad;
  var X=function(t){return pl+(t-t0)/(t1-t0)*(W-pl-pr)},Y=function(v){return pt+(hi-v)/(hi-lo)*(H-pt-pb)};
  var s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Wallet value over time"><defs><linearGradient id="chLine" x1="0" x2="1"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#e879f9"/></linearGradient><linearGradient id="chArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a78bfa" stop-opacity=".28"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></linearGradient></defs>';
  for(var i=0;i<4;i++){var v=lo+(hi-lo)*i/3,y=Y(v);s+='<line class="ch-grid" x1="'+pl+'" x2="'+(W-pr)+'" y1="'+y+'" y2="'+y+'"/><text class="ch-t" x="'+(pl-8)+'" y="'+(y+4)+'" text-anchor="end">'+v.toFixed(3)+'</text>'}
  var d1="",x,y;
  pts.forEach(function(p,i){x=X(p[0]);y=Y(p[1]);if(i===0)d1+="M"+x+","+y;else d1+="L"+x+","+Y(pts[i-1][1])+"L"+x+","+y}); // step line
  var last=pts[pts.length-1];
  s+='<path d="'+d1+'L'+(W-pr)+','+Y(last[1])+'L'+(W-pr)+','+(H-pb)+'L'+pl+','+(H-pb)+'Z" fill="url(#chArea)" stroke="none"/>';
  s+='<line class="ch-base" x1="'+pl+'" x2="'+(W-pr)+'" y1="'+Y(START)+'" y2="'+Y(START)+'"/>';
  s+='<path class="ch-line" d="'+d1+'L'+(W-pr)+','+Y(last[1])+'"/>';
  pts.slice(1,-1).forEach(function(p){s+='<circle class="ch-pt" cx="'+X(p[0])+'" cy="'+Y(p[1])+'" r="3.4"/>'});
  var lx=Math.min(X(last[0]),W-pr),ly=Y(last[1]);
  s+='<circle class="ch-halo" cx="'+lx+'" cy="'+ly+'" r="9"/><circle class="ch-now" cx="'+lx+'" cy="'+ly+'" r="4.6"/>';
  var up=last[1]>=START;
  var ty=ly<pt+14?ly+20:ly-12;
  s+='<text class="ch-lab" x="'+(W-pr)+'" y="'+ty+'" text-anchor="end" fill="'+(up?"#6ee7b7":"#fda4af")+'">'+last[1].toFixed(4)+' SOL</text>';
  var ticks=W<420?3:5;
  for(var k=0;k<ticks;k++){var tt=t0+(t1-t0)*k/(ticks-1);s+='<text class="ch-t" x="'+X(tt)+'" y="'+(H-6)+'" text-anchor="'+(k===0?"start":k===ticks-1?"end":"middle")+'">'+tm(tt)+'</text>'}
  host.innerHTML=s+'</svg>';
}

/* ---------- scorecard ---------- */
function tile(a,k,v,s){return '<div class="sc-tile a-'+a+'"><p class="sc-k">'+k+'</p><div class="sc-v">'+v+'</div>'+(s?'<p class="sc-s">'+s+'</p>':'')+'</div>'}
function renderScore(){
  var d=D,st=d.stats,p=d.pnl,h=headline(),o="";
  var wr=st.win_rate==null?"—":Math.round(st.win_rate*100)+"%";
  o+=tile("green","Win rate",wr,st.trades?st.wins+" won · "+st.losses+" lost":"No closed trades yet");
  o+=tile("blue","Trades",st.trades+(d.open_positions.length?'<small class="mu">+'+d.open_positions.length+' open</small>':""),(st.signals_total!=null?st.signals_total+" signals seen":""));
  o+=tile("violet","Peak value",p.peak_sol.toFixed(4)+'<small class="mu">SOL</small>',"Highest settled balance");
  o+=tile("red","Max drawdown",'<span class="'+(p.max_drawdown_pct>0?"dn":"mu")+'">−'+p.max_drawdown_pct.toFixed(1)+'%</span>',"Peak to trough");
  o+=tile("teal","Avg win",st.avg_win_sol==null?"—":'<span class="up">'+sol(st.avg_win_sol)+'</span>','per winning trade (SOL)');
  o+=tile("orange","Avg loss",st.avg_loss_sol==null?"—":'<span class="dn">'+sol(st.avg_loss_sol)+'</span>','per losing trade (SOL)');
  o+=tile("amber","Best trade",esc(st.best||"—"),"");
  o+=tile("pink","Worst trade",esc(st.worst||"—"),"");
  $("scorecard").innerHTML=o;
  $("sc-note").textContent="checked on-chain";
}

/* ---------- open positions ---------- */
function renderOpen(){
  var d=D,el=$("open"),n=d.open_positions.length;
  $("open-note").textContent=n?n+" now":"none now";
  if(!n){el.innerHTML='<p class="empty">No open positions. The bot holds each coin for a few minutes at most.</p>';return}
  var sl=d.strategy.exit.stop_loss_pct,tp=(d.strategy.exit.take_profit_tiers||[[50]])[0][0];
  el.innerHTML=d.open_positions.map(function(p){
    var lo=Math.min(sl,p.pnl_pct)-10,hi=Math.max(tp+20,p.pnl_pct+10),f=function(v){return (v-lo)/(hi-lo)*100};
    var z=f(0),c=f(p.pnl_pct),l=Math.min(z,c),w=Math.abs(c-z);
    return '<div class="pos"><div class="pos-top">'+avatar(p.symbol)+'<div class="pos-mid"><a class="sym" target="_blank" rel="noopener" href="'+dex(p.mint)+'">'+esc(p.symbol)+'</a><p class="sub">'+sol(p.size_sol,3).replace("+","")+' SOL in · held '+dur(p.held_s)+(p.mcap_usd?' · mcap $'+Math.round(p.mcap_usd).toLocaleString("en-US"):"")+'</p></div>'+
    '<div class="pos-right"><div class="pos-pct '+cls(p.pnl_pct)+'">'+sgn(p.pnl_pct)+Math.abs(p.pnl_pct).toFixed(1)+'%</div><div class="pos-sol '+cls(p.unrealized_sol)+'">'+sol(p.unrealized_sol)+' SOL</div></div></div>'+
    '<div class="meter"><i style="left:'+l+'%;width:'+w+'%;background:'+(p.pnl_pct>=0?"var(--up)":"var(--dn)")+'"></i><b style="left:'+z+'%"></b></div><div class="meter-l"><span>Stop '+sl+'%</span><span>Take profit +'+tp+'%</span></div></div>';
  }).join("");
}

/* ---------- timeline ---------- */
function chipFor(r){
  var l=r.toLowerCase();
  if(l.indexOf("stop loss")===0)return ["c-sl","Stop loss"];
  if(l.indexOf("take profit")===0)return ["c-tp","Take profit"];
  if(l.indexOf("trailing")===0)return ["c-tr","Trailing stop"];
  if(l.indexOf("sellers")===0)return ["c-se","Sellers took over"];
  if(l.indexOf("max hold")===0||l.indexOf("stale")>=0||l.indexOf("no trades")>=0)return ["c-ot","Timed out"];
  return ["c-ot",r.split(/[(;]/)[0].trim().slice(0,22)||"Other"];
}
function renderTimeline(){
  var T=D.closed_trades;$("tl-note").textContent=T.length?T.length+" closed":"";
  if(!T.length){$("timeline").innerHTML='<li class="empty">No closed trades yet.</li>';$("more").hidden=true;return}
  $("timeline").innerHTML=T.slice(0,shown).map(function(t){
    var win=(t.pnl_sol||0)>0,seen={},chips="";
    t.reasons.forEach(function(r){var c=chipFor(r);if(!seen[c[1]]){seen[c[1]]=1;chips+='<span class="chip '+c[0]+'">'+esc(c[1])+'</span>'}});
    var reason=t.reasons.length?t.reasons.join(" → "):"";
    return '<li class="tl-item '+(win?"win":"loss")+'"><span class="tl-dot"></span><div class="tl-body"><div class="tl-row"><a class="tl-sym" target="_blank" rel="noopener" href="'+dex(t.mint)+'">'+esc(t.symbol)+'</a><span class="tl-pnl '+cls(t.pnl_sol)+'">'+sol(t.pnl_sol)+' SOL<small>'+(t.pnl_pct==null?"":sgn(t.pnl_pct)+Math.abs(t.pnl_pct).toFixed(0)+"%")+'</small></span></div>'+
    '<p class="tl-time">'+dt(t.opened)+' → '+tm(t.closed)+' · held '+dur(t.held_s)+(t.entry_mcap_usd?' · entry mcap $'+Math.round(t.entry_mcap_usd).toLocaleString("en-US"):"")+'</p>'+
    '<div class="chips">'+chips+(t.peak_pct!=null&&!t.mismatch?'<span class="chip c-fl">peak '+sgn(t.peak_pct)+Math.abs(t.peak_pct).toFixed(0)+'%</span>':"")+'</div>'+
    (reason&&!t.mismatch?'<p class="reason">'+esc(reason)+'</p>':"")+(t.mismatch?'<p class="reason">Bot’s own log booked '+sol(t.bot_pnl_sol)+' SOL here (misread fill). Wallet shows '+sol(t.pnl_sol)+' SOL.<br>Bot said: '+esc(reason)+'</p>':"")+'</div></li>';
  }).join("");
  var m=$("more");m.hidden=T.length<=shown;m.textContent="Show more ("+(T.length-shown)+")";
}

/* ---------- signals ---------- */
function renderSignals(){
  var S=D.signals;$("sg-note").textContent=D.stats.signals_total!=null?D.stats.signals_total+" total":"";
  if(!S.length){$("signals").innerHTML='<p class="empty">No signals yet.</p>';return}
  $("signals").innerHTML=S.map(function(s){
    var a=s.action,tag=a==="BUY"?['t-buy','Bought']:a==="WOULD_BUY"?['t-would','Would buy']:['t-skip','Skipped'];
    var why=a==="BLOCKED"&&s.blocked?esc(s.blocked):(s.buyers_30s+" buyers / 30s");
    var t=s.time?new Date(s.time):null;
    return '<div class="sg"><div class="sg-mid"><div class="sg-sym">'+esc(s.symbol)+'</div><div class="sg-sub">'+(t?fS.format(t)+" · ":"")+(s.mcap_usd?"$"+Math.round(s.mcap_usd).toLocaleString("en-US")+" mcap · ":"")+why+'</div></div><span class="tag '+tag[0]+'">'+tag[1]+'</span></div>';
  }).join("");
}

/* ---------- lessons ---------- */
function md(src){
  var lines=String(src).split(/\r?\n/),o="",inl=false;
  function inline(t){return esc(t).replace(/`([^`]+)`/g,"<code>$1</code>").replace(/\*\*([^*]+)\*\*/g,"<b>$1</b>")}
  lines.forEach(function(l){
    var m;
    if((m=l.match(/^\s*[-*]\s+(.*)/))){if(!inl){o+="<ul>";inl=true}o+="<li>"+inline(m[1])+"</li>";return}
    if(inl){o+="</ul>";inl=false}
    if((m=l.match(/^#{1,2}\s+(.*)/))){o+="<h3>"+inline(m[1])+"</h3>";return}
    if((m=l.match(/^#{3,}\s+(.*)/))){o+="<h4>"+inline(m[1])+"</h4>";return}
    if(l.trim())o+="<p>"+inline(l)+"</p>";
  });
  return o+(inl?"</ul>":"");
}
function adjHTML(a){
  if(typeof a!=="object"||!a)return '<div class="adj">'+esc(a)+'</div>';
  var when=a.ts||a.time||a.timestamp||a.date||"",main="",used={ts:1,time:1,timestamp:1,date:1};
  ["title","summary","lesson","change","adjustment","what","description","reason","note","rule"].some(function(k){if(typeof a[k]==="string"&&a[k]){main=a[k];used[k]=1;return true}});
  var rest=Object.keys(a).filter(function(k){return !used[k]&&(typeof a[k]!=="object"||a[k]===null)}).slice(0,6).map(function(k){return esc(k)+": <b>"+esc(a[k])+"</b>"}).join(" · ");
  var w="";if(when){var t=typeof when==="number"?new Date(when*1000):new Date(when);w=isNaN(t)?esc(when):fDT.format(t)}
  return '<div class="adj">'+(w?'<p class="when">'+w+'</p>':"")+(main?'<div>'+esc(main)+'</div>':"")+(rest?'<div class="kv">'+rest+'</div>':"")+'</div>';
}
function renderLessons(){
  var L=D.lessons||{},has=L.summary_md||(L.adjustments&&L.adjustments.length),el=$("lessons");
  $("les-note").textContent=L.adjustments&&L.adjustments.length?L.adjustments.length+" adjustments":"";
  if(!has){el.innerHTML='<div class="lessons-empty"><b style="color:#fff">Nothing written yet.</b><br>After every losing trade the bot writes up what went wrong (bought too late, bad fill, rug, slow exit) and tightens its own rules. Those notes will show up here. It is never allowed to loosen its safety limits or raise its bet size by itself.</div>';return}
  var o="";
  if(L.summary_md)o+='<div class="md">'+md(L.summary_md)+'</div>';
  if(L.adjustments&&L.adjustments.length){o+='<p class="set-sub">Recent rule adjustments</p><div class="list">'+L.adjustments.slice().reverse().map(adjHTML).join("")+'</div>'}
  el.innerHTML=o;
}

/* ---------- strategy ---------- */
function chip(k,v){return '<div class="set-chip"><p class="set-k">'+k+'</p><p class="set-v">'+v+'</p></div>'}
function renderStrategy(){
  var S=D.strategy,e=S.entry,x=S.exit,o="";
  var tps=(x.take_profit_tiers||[]).map(function(t){return "+"+t[0]+"% sell "+Math.round(t[1]*100)+"%"}).join(", ");
  o+='<div class="set-grid">'+chip("Trade size",S.position_size_sol+" SOL")+chip("Max open",S.max_concurrent+" coins")+chip("Stop-loss",x.stop_loss_pct+"%")+chip("Max hold",x.max_hold_min+" min")+
     chip("Daily loss limit",S.daily_loss_limit_sol+" SOL")+chip("Kill switch",S.equity_floor_sol?("wallet below "+S.equity_floor_sol+" SOL"):Math.round((S.equity_floor_fraction||0)*100)+"% of start")+'</div>';
  o+='<p class="set-sub">Buys when</p><div class="set-grid">'+chip("Buyers",e.min_unique_buyers_short+"+ wallets in "+e.short_window_s+"s")+chip("Buy / sell",e.min_buy_sell_sol_ratio+"× more SOL buying")+chip("Market cap","$"+(e.mcap_min_usd/1000)+"k – $"+(e.mcap_max_usd/1000)+"k")+chip("Holders",e.min_holders+"+ · creator ≤"+e.max_creator_pct+"% · top wallet ≤"+e.max_single_wallet_pct+"%")+'</div>';
  o+='<p class="set-sub">Sells when</p><div class="set-grid">'+chip("Take profit",tps||"—")+chip("Trailing stop","after +"+x.trailing_activate_pct+"%, sell on −"+x.trailing_drawdown_pct+"% pullback")+chip("Sellers take over",x.sellers_min_ratio+"× sells vs buys in "+x.sellers_window_s+"s")+chip("Slippage","buy "+S.slippage.buy_pct+"% · sell "+S.slippage.sell_pct+"%")+'</div>';
  var eqf=S.equity_floor_sol||0.15,cur=headline().eq,pctf=Math.max(0,Math.min(100,(cur-eqf)/(START-eqf)*100));
  o+='<div class="sw"><p class="set-sub" style="margin-top:16px">Kill-switch meter</p><div class="meter"><i style="left:0;width:'+pctf+'%;background:'+(pctf>40?"var(--up)":pctf>15?"var(--amber)":"var(--dn)")+'"></i></div><div class="meter-l"><span>Now '+cur.toFixed(3)+' SOL</span><span>Halts at '+eqf.toFixed(2)+' SOL</span></div></div>';
  $("strategy").innerHTML=o;
}

/* ---------- integrity note ---------- */
function renderIntegrity(){
  var st=D.stats,el=$("integrity");
  var bad=D.closed_trades.filter(function(t){return t.mismatch});
  if(!st.bookkeeping_mismatch&&!bad.length){el.hidden=true;return}
  el.hidden=false;
  el.innerHTML='<b>Numbers on this page come from the blockchain.</b> The bot’s own log says it made '+sol(st.bot_reported_realized_sol)+' SOL, but the wallet actually moved '+sol(st.chain_realized_sol)+' SOL. When two trades overlap, the bot can misread a fill ('+bad.map(function(t){return esc(t.symbol)}).join(", ")+'). This tracker adds up each trade’s real wallet movements instead, so PnL and win rate here match the wallet.';
}

function renderFoot(){
  var d=D,age=Date.now()/1000-d.updated_ts;
  $("solscan").href="https://solscan.io/account/"+WALLET;
  $("foot").innerHTML='Data snapshot <span class="'+(age>1500?"stale":"")+'">'+dt(d.updated_ts)+' Madrid ('+ago(age)+')</span> · pushed every few minutes<br>Wallet <a target="_blank" rel="noopener" href="https://solscan.io/account/'+WALLET+'">'+WALLET.slice(0,6)+'…'+WALLET.slice(-6)+'</a> · Started 8 Dec 2026 with 0.30 SOL · Not financial advice';
}

function renderAll(){
  if(!D)return;
  try{renderHero();renderChart();renderScore();renderOpen();renderTimeline();renderSignals();renderLessons();renderStrategy();renderIntegrity();renderFoot()}catch(e){console.error(e)}
}

/* ---------- data + live ---------- */
function load(){
  fetch("data.json?t="+Date.now(),{cache:"no-store"}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){
    var changed=!D||j.updated_ts!==D.updated_ts;D=j;if(changed||!D._r){renderAll();D._r=1}
  }).catch(function(){ if(!D){$("foot").textContent="Couldn’t load data. Pull to refresh."} });
}
function liveBalance(tries){
  tries=tries||0;var c=new AbortController(),to=setTimeout(function(){c.abort()},9000);
  fetch(RPCS[rpcI],{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"getBalance",params:[WALLET,{commitment:"confirmed"}]}),signal:c.signal})
   .then(function(r){return r.json()}).then(function(j){clearTimeout(to);
     if(j&&j.result&&typeof j.result.value==="number"){LIVE.sol=j.result.value/1e9;LIVE.sol_t=Date.now();if(D)renderAll()}
     else throw 0;
   }).catch(function(){clearTimeout(to);rpcI=(rpcI+1)%RPCS.length;if(tries<RPCS.length-1)liveBalance(tries+1)});
}
function livePrice(){
  var c=new AbortController(),to=setTimeout(function(){c.abort()},9000);
  fetch("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd",{signal:c.signal}).then(function(r){return r.json()})
   .then(function(j){clearTimeout(to);if(j&&j.solana&&j.solana.usd){LIVE.usd=j.solana.usd;LIVE.usd_t=Date.now();if(D)renderAll()}}).catch(function(){clearTimeout(to)});
}
$("more").addEventListener("click",function(){shown+=15;renderTimeline()});
var rz;window.addEventListener("resize",function(){clearTimeout(rz);rz=setTimeout(function(){if(D)renderChart()},150)});
document.addEventListener("visibilitychange",function(){if(!document.hidden){load();liveBalance();livePrice()}});
load();liveBalance();livePrice();
setInterval(load,60000);setInterval(function(){liveBalance()},45000);setInterval(livePrice,60000);
setInterval(function(){if(D){renderHero();renderFoot()}},15000);
})();
