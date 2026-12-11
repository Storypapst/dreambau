function render(rdt){
  const cxs=Math.floor(camX*K),fxs=camX*K-cxs;// camera in screen px; fractional part blitted smoothly
  const cam=camX;camX=cxs/K;// draw everything against the integer camera
  g.setTransform(RES,0,0,RES,0,0);
  if(zoneT<1){drawZone(zoneFrom,cxs,1);drawZone(zone,cxs,zoneT)}else drawZone(zone,cxs,1);
  const P=ZPAL[zone];
  if(P.rain||zoneFrom===1&&zoneT<1){g.fillStyle='#8a9ac860';for(let i=0;i<90;i++){const rx=((i*97+clock*50)%(WS+40))-20,ry=((i*53+clock*330)%(HS+20))-10;g.fillRect(Math.round(rx),Math.round(ry),1,5)}}
  const kitBG=!!ZKIT[ZN[zone]+'_sky'];
  if(P.glow&&!kitBG){g.fillStyle=P.glow+(.06+.03*Math.sin(clock*2))+')';g.fillRect(0,GYS-70,WS+2,70)}
  const fxk=SET.gore==='green'?'goo':SET.gore==='off'?'dust':'splat';
  for(const d of DECAL){if(!d.on)continue;if(ART['fx-'+fxk+'-decal']&&d.r>3){art('fx-'+d.kind+'-decal',d.s,sx(d.x),sy(d.y)+4,true,false,Math.min(2.2,.6+d.r/9))}else disc(g,sx(d.x),sy(d.y),d.r*K,d.r*.35*K,d.col)}
  const G=sy(GY);
  // obstacles (bottle cap: jump; thorn wire: slide)
  for(const o of OB){if(!o.on)continue;const x=sx(o.x),w=Math.round(o.w*K);
    if(ART.bottlecap&&o.k==='cap'){art('bottlecap',0,x+w/2,G,true,false);continue}
    if(ART.thornwire&&o.k==='wire'){const ay=G-58;g.fillStyle='#2a2a33';g.fillRect(x+w/2-1,0,2,ay);art('thornwire',0,x+w/2,ay,true,false);continue}
    if(o.k==='cap'){g.fillStyle=INK;g.fillRect(x-1,G-17,w+2,17);g.fillStyle='#8a8a92';g.fillRect(x,G-16,w,16);g.fillStyle='#c8c8d0';g.fillRect(x+2,G-12,w-4,4);for(let k=0;k<w;k+=3){g.fillStyle='#5a5a62';g.fillRect(x+k,G-17,2,2)}}
    else{g.fillStyle='#3a3a48';g.fillRect(x-5,0,3,G-33);g.fillRect(x+w+2,0,3,G-33);for(let k=0;k<w;k+=2){const yy=G-30+Math.sin(k*.5)*2;g.fillStyle='#6a6a78';g.fillRect(x+k,Math.round(yy),2,2);if(k%6===0){g.fillStyle='#b8b8c8';g.fillRect(x+k,Math.round(yy)+2,1,3)}}}}
  const blink=((clock*14)|0)%2;
  for(const s of SW){if(!s.on)continue;const x=sx(s.x);for(let k=0;k<6;k++){g.fillStyle=k%2?'#ff4fd8':'#ffd1f4';g.fillRect(x+k*2,G-13+k*2,2,13-k*2)}}
  for(const e of EN){if(!e.on)continue;
    if(e.t==='saw'&&e.st==='rev'){for(let x=sx(e.x-10);x>sx(A.x-10);x-=7){g.fillStyle=blink?'#ff4fd8':'#ffd1f4';g.fillRect(x,G-2,4,2)}}
    if(e.t==='boss'&&e.st==='slamTell'){for(let x=sx(e.x-40);x>sx(A.x-20);x-=9){g.fillStyle=blink?'#ff4fd8':'#ffd1f4';g.fillRect(x,G-2,5,2)}}}
  for(const e of EN){if(!e.on)continue;drawEnemy(e)}
  drawAnt();
  // chainsaw-ant halves (split gag)
  for(const h of HALF){if(!h.on)continue;g.save();g.translate(sx(h.x),sy(h.y));g.rotate(h.rot);art(h.img,0,0,0,false,false);g.restore()}
  for(const b of BURST){if(!b.on)continue;art(b.n,b.t*18,sx(b.x),sy(b.y),true,false,b.sc)}
  if(state==='rest'&&ART.campfire){art('campfire',clock*8,sx(A.x+64),G,true,false,1.2)}
  // letter pebbles: base in pixels, letter drawn crisp after the blit
  const whole=cur&&cur.k==='w';
  const hideL=state==='fix';
  for(const l of LT){if(!l.on||l.fly||hideL)continue;const x=sx(l.x),y=sy(l.y),r=Math.round(13*K*l.sz);
    if(whole){for(let rr=8;rr>0;rr-=2){g.fillStyle=`rgba(230,255,140,${.05+(8-rr)*.025})`;g.beginPath();g.arc(x,y,rr*3,0,TAU);g.fill()}}
    const base=whole?'letter-tile':'letter-pebble';
    if(ART[base]){art(base,0,x,y,true,false,(2*r+2)/ART[base].w)}else{disc(g,x,y+3,r,r*.92,'#00000070');disc(g,x,y,r,r*.92,INK);disc(g,x,y,r-1,r*.92-1,'#ece3c6');disc(g,x-5,y-5,6,3,'#fffaea')}
    if(!l.taken)ring(g,x,y,r+3+((clock*6)|0)%2,'#ffcf5a',2,1)}
  for(const b of PB){if(!b.on)continue;const x=sx(b.x),y=sy(b.y);disc(g,x,y,3.2,3.2,INK);disc(g,x,y,2.2,2.2,'#c8c8d0');g.fillStyle='#fff';g.fillRect(x-1,y-1,1,1)}
  for(const b of EB){if(!b.on)continue;const x=sx(b.x),y=sy(b.y);if(ART.glob){art('glob',0,x,y,b.vx>0,false,1.2+blink*.15)}else{const r=4+blink*.6;disc(g,x,y,r+1,r+1,INK);disc(g,x,y,r,r,'#ff4fd8');disc(g,x-1,y-1,1.6,1.6,'#fff')}}
  if(A.slash&&A.slashT>0){const s=A.slash,a=A.slashT/.18;for(let k=0;k<3;k++)line(g,sx(s.x0),sy(s.y0)+k,sx(s.x1),sy(s.y1)+k,k===1?'#ffffff':'#4ff0ff',a>.5?2:1)}
  for(const p of PT){if(!p.on)continue;g.fillStyle=p.col;const sz=Math.max(1,Math.round(p.s*K));g.fillRect(sx(p.x),sy(p.y),sz,sz)}
  drawPower();
  if(!kitBG){g.fillStyle=P.tint;g.fillRect(0,0,WS+2,HS+2)}
  camX=cam;
  g.drawImage(vign,0,0);
  if(flashT>0){if(flashCol==='#ff2a3a'){g.globalAlpha=Math.min(.6,flashT*3);g.drawImage(hurtV,0,0)}else{g.globalAlpha=Math.min(.45,flashT*3);g.fillStyle=flashCol;g.fillRect(0,0,WS+2,HS+2)}g.globalAlpha=1}
  const sh=trauma*trauma*4*S;const sxo=sh?Math.sin(clock*91)*sh:0,syo=sh?Math.cos(clock*79)*sh:0;
  cv.style.transform='translate('+((-fxs*S+sxo)/DPR).toFixed(2)+'px,'+(syo/DPR).toFixed(2)+'px)';
  trauma=Math.max(0,trauma-rdt*1.8);
  // crisp overlay: clear only what was drawn last frame
  if(DB.w>0)D.clearRect(DB.x,DB.y,DB.w,DB.h);DN.x0=1e9;DN.y0=1e9;DN.x1=-1e9;DN.y1=-1e9;
  D.textAlign='center';D.textBaseline='middle';const LF='700 '+Math.round(21*S)+'px Kiesel,sans-serif';D.font=LF;
  CHK.letters.length=0;
  for(const l of LT){if(!l.on||hideL)continue;CHK.lettersInFix+=state==='fix'?1:0;let x,y;
    if(l.fly){const t=1-l.fly,lk=lockRect();const tx=(lk.left+lk.width/2-stageRect.left)*DPR,ty=(lk.top+lk.height/2-stageRect.top)*DPR;x=((l.fx-camX)*K*S)*(1-t)+tx*t;y=(l.fy*K*S)*(1-t)+ty*t-Math.sin(t*Math.PI)*60*DPR;D.fillStyle='#ece3c6';D.beginPath();D.arc(x,y,15*S,0,TAU);D.fill()}
    else{x=(l.x-camX)*K*S;y=l.y*K*S}
    D.font=l.sz<1?'700 '+Math.round(17*S)+'px Kiesel,sans-serif':LF;
    if(ART['letter-pebble']){D.lineWidth=Math.max(2,1.6*S);D.strokeStyle='#14110c';D.strokeText(l.ch,x,y+S);D.fillStyle='#fffaf0'}else D.fillStyle='#1a1408';D.fillText(l.ch,x,y+S);mark(x-18*S,y-18*S,36*S,36*S);if(!l.fly){const hr=(13*K*l.sz+3)*S;CHK.letters.push([x-hr,y-hr,2*hr,2*hr])}}
  if(power){const a=Math.min(1,power.t*4)*(power.t>power.dur-.3?(power.dur-power.t)/.3:1);D.globalAlpha=Math.max(0,a);
    D.font='700 '+Math.round(32*S)+'px Kiesel,sans-serif';D.lineWidth=4*DPR;D.strokeStyle='#07080f';D.strokeText(power.w+'!',tx.width*.62,tx.height*.36);D.fillStyle='#ffcf5a';D.fillText(power.w+'!',tx.width*.62,tx.height*.36);
    D.font='700 '+Math.round(10*S)+'px Kiesel,sans-serif';D.strokeText(power.name,tx.width*.62,tx.height*.36+25*S);D.fillStyle='#f1ecdc';D.fillText(power.name,tx.width*.62,tx.height*.36+25*S);D.globalAlpha=1;mark(0,tx.height*.36-30*S,tx.width,70*S)}
  // floating words: small ones near the action, banners in one shared slot (never two at once)
  CHK.boxes.length=0;CHK.small.length=0;
  if(power){CHK.boxes.push([tx.width*.62-tx.width*.3,tx.height*.36-32*S,tx.width*.6,58*S])}
  for(const f of FL){if(!f.on||f.ban&&power)continue;const a=f.life/f.max;if(a<.15&&((clock*20)|0)%2)continue;
    const ban=f.ban,px=Math.round((ban?14:10)*S*(f.str.length>18?.85:1));D.font='700 '+px+'px Kiesel,sans-serif';const tw=D.measureText(f.str).width;
    const x=ban?tx.width/2:clamp((sx(f.x)-fxs)*S,tw/2+8,tx.width-tw/2-8);let y=ban?(lockBottom()+22)*S:clamp(sy(f.y)*S,lockBottom()*S+px,tx.height-px);
    if(!ban){for(let t=0;t<6;t++){let hit=null;for(const b of CHK.letters)if(x-tw/2<b[0]+b[2]&&b[0]<x+tw/2&&y-px*.6<b[1]+b[3]&&b[1]<y+px*.6){hit=b;break}if(!hit)break;y=hit[1]+hit[3]+px*.7}}
    D.lineWidth=Math.max(3,px*.16);D.strokeStyle='#0a0a12';D.strokeText(f.str,x,y);D.fillStyle=f.col;D.fillText(f.str,x,y);mark(x-tw/2-8,y-px,tw+16,px*2);if(ban)CHK.boxes.push([x-tw/2,y-px/2,tw,px]);else CHK.small.push([x-tw/2,y-px*.6,tw,px*1.2])}
  drawHUD();
  if(DN.x1>DN.x0){DB.x=Math.max(0,Math.floor(DN.x0)-2);DB.y=Math.max(0,Math.floor(DN.y0)-2);DB.w=Math.min(tx.width,Math.ceil(DN.x1)+2)-DB.x;DB.h=Math.min(tx.height,Math.ceil(DN.y1)+2)-DB.y}else DB.w=0;
}
let lockCache=null,lockCacheT=-1;function lockRect(){if(clock-lockCacheT>.5||!lockCache){lockCache=document.getElementById('lock').getBoundingClientRect();lockCacheT=clock}return lockCache}
function drawEnemy(e){
  const fl=e.flash>0,G=sy(GY);
  if(e.t==='boss'){const tell=e.st==='slamTell'||e.st==='spitTell';let nm='boss-plates',bf=3-bossPlates;if(tell){nm='boss-telegraph';bf=0}else if(e.st==='open'){nm='boss-stunned';bf=0}else if(e.st==='enter'||e.sT>1.45&&e.st==='open'){nm='boss-slam';bf=0}
    let jx=tell?(((clock*30)|0)%2?1:-1):0;
    drawShadow(sx(e.x),G,34);art(nm,bf,sx(e.x)+jx,G-Math.round((e.z||0)*K),false,fl);
    const top=G-Math.round(ART[nm].ay)-10-Math.round((e.z||0)*K);for(let i=0;i<3;i++){const x=sx(e.x)-22+i*16;g.fillStyle=INK;g.fillRect(x-1,top-1,14,8);g.fillStyle=i<3-bossPlates?'#3a2a20':'#c9a46a';g.fillRect(x,top,12,6)}
    if(e.st==='spitTell'&&((clock*12)|0)%2)disc(g,sx(e.x-44),sy(GY-46),4,4,'#ff4fd8');return}
  const x=sx(e.x),y=e.t==='fly'?sy(e.y):G;drawShadow(x,G,Math.round(e.r*K));
  let nm,f=e.a*8;
  if(e.t==='beetle')nm='beetle-walk';else if(e.t==='fly'){nm='bee-fly';f=e.a*14}else if(e.t==='spit'){nm=e.st==='tell'?'spitter-telegraph':(e.shotT>0&&ART['spitter-shoot'])?'spitter-shoot':'spitter-idle';f=clock*6}else{nm=e.st==='rev'?'chainsaw-rev':e.st==='charge'?'chainsaw-charge':'chainsaw-walk';if(e.st!=='walk')f=clock*14}
  art(nm,f,x+(e.t==='saw'&&e.st==='rev'?(((clock*40)|0)%2?1:-1):0),y,false,fl);
  if(e.t==='spit'&&e.st==='tell'){const pr=1-e.sT/.75;ring(g,x,y-12,16-pr*6,blinkP()?'#ff4fd8':'#ffd1f4',2,2);g.fillStyle='#ff4fd8';g.fillRect(x-1,y-34,3,8);g.fillRect(x-1,y-24,3,3)}
}
function blinkP(){return((clock*14)|0)%2===0}
function drawShadow(x,y,r){r=clamp(Math.round(r),2,34);const s=SPR.shadow[r];g.drawImage(s,Math.round(x-r),Math.round(y-s.height/2))}
function drawAnt(){
  const x=sx(A.x),y=sy(A.y),G=sy(GY);
  if(state==='dead'){if(ART['ant-death']&&ART['ant-death'].kit)art('ant-death',Math.min(2,deadT*4),x,G,true,false);return}
  if(A.inv>0&&A.inv<.8&&((clock*16)|0)%2)return;
  drawShadow(x,G,Math.max(5,12-(G-y)*.1));
  g.fillStyle='rgba(79,240,255,.05)';g.beginPath();g.moveTo(x+15,y-21);g.lineTo(x+140,y-50);g.lineTo(x+140,y+5);g.closePath();g.fill();
  let nm='ant-run',f=A.run*12;
  if(A.inv>.8&&ART['ant-hurt']){nm='ant-hurt';f=clock*12}else if(A.slide>0)nm='ant-slide';else if(A.air){nm='ant-jump';f=A.vy<-80?0:A.vy<80?1:2}else if(A.slashT>0){nm='ant-slash';f=(1-A.slashT/.18)*4}else if(A.throwT>0){nm='ant-throw';f=(1-A.throwT/.15)*3}else if(state!=='run'){nm='ant-idle';f=clock*8}
  art(nm,f,x,y,true,false);
  if(!ART[nm].kit){if(A.throwT>0)line(g,x+10,y-18,x+17,y-28,INK,2);line(g,x-5,y-25,x+5,y-10,'#2f5a2a',2)}
}
