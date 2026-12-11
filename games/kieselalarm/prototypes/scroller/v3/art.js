// ======================================================================
// v3 display: logical screen height ~288 px; the world keeps v2 units and is scaled by K
// ======================================================================
const K=1.26;let RES=1;const LH=+(new URLSearchParams(location.search).get('lh')||(typeof KIT_LH!=='undefined'?KIT_LH:288));// canvas pixels per logical pixel (2 with the HD kit)
const tx=document.getElementById('tx');let D=null;const DB={x:0,y:0,w:0,h:0},DN={x0:1e9,y0:1e9,x1:-1e9,y1:-1e9};function mark(x,y,w,h){if(x<DN.x0)DN.x0=x;if(y<DN.y0)DN.y0=y;if(x+w>DN.x1)DN.x1=x+w;if(y+h>DN.y1)DN.y1=y+h}
let hurtV=null;let low,g,W=480,H=230,WS=600,HS=288,S=4,DPR=1,SAFE={t:0,r:0,b:0,l:0},stageRect={left:0,top:0,width:1,height:1},GY=196,GYS=248,vign=null;
function resize(){
  DPR=Math.min(3,window.devicePixelRatio||1);stageRect=stage.getBoundingClientRect();
  const devW=Math.round(stageRect.width*DPR),devH=Math.round(stageRect.height*DPR);
  S=Math.max(1,Math.round(devH/LH));HS=Math.ceil(devH/S);WS=Math.ceil(devW/S);
  cv.width=(WS+2)*RES;cv.height=(HS+2)*RES;cv.style.width=((WS+2)*S/DPR)+'px';cv.style.height=((HS+2)*S/DPR)+'px';low=cv;g=cv.getContext('2d');g.imageSmoothingEnabled=false;g.setTransform(RES,0,0,RES,0,0);
  tx.width=devW;tx.height=devH;D=tx.getContext('2d');DB.x=0;DB.y=0;DB.w=devW;DB.h=devH;
  GYS=Math.round(HS*.85);W=WS/K;H=HS/K;GY=GYS/K;
  const cs=getComputedStyle(document.getElementById('safe')),k=DPR/S;
  SAFE={t:(parseFloat(cs.paddingTop)||0)*k,r:(parseFloat(cs.paddingRight)||0)*k,b:(parseFloat(cs.paddingBottom)||0)*k,l:(parseFloat(cs.paddingLeft)||0)*k};
  let vx;const vw=WS+2,vh=HS+2;[vign,vx]=mk(vw,vh);const vg=vx.createRadialGradient(vw*.32,vh*.72,vh*.3,vw*.5,vh*.5,vw*.75);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,8,.5)');vx.fillStyle=vg;vx.fillRect(0,0,vw,vh);
  let hx;[hurtV,hx]=mk(vw,vh);// red only on the outer 15 % edge bands; the inner 70 % stays untinted
  for(const[x0,y0,x1,y1,w,h,x,y]of[[0,0,vw*.15,0,vw*.15,vh,0,0],[vw,0,vw*.85,0,vw*.15,vh,vw*.85,0],[0,0,0,vh*.15,vw,vh*.15,0,0],[0,vh,0,vh*.85,vw,vh*.15,0,vh*.85]]){const gr=hx.createLinearGradient(x0,y0,x1,y1);gr.addColorStop(0,'rgba(232,32,44,.85)');gr.addColorStop(1,'rgba(232,32,44,0)');hx.fillStyle=gr;hx.fillRect(x,y,w,h)}
  if(typeof A!=='undefined'&&!A.air)A.y=GY;
}
const sx=wx=>Math.round((wx-camX)*K), sy=wy=>Math.round(wy*K);
const toCssX=wx=>stageRect.left+(wx-camX)*K*S/DPR, toCssY=wy=>stageRect.top+wy*K*S/DPR;
const toWX=cx=>camX+(cx-stageRect.left)*DPR/S/K, toWY=cy=>(cy-stageRect.top)*DPR/S/K;

// ======================================================================
// Art registry: kit sheets (game-kit/manifest.json, inlined by build.py) or code placeholders of the same size
// ======================================================================
const KIT=/*KIT*/null;
const ART={};
function reg(name,frames,ax,ay,faces,extra){const a={fr:frames,w:frames[0].width,h:frames[0].height,ax,ay,faces:faces||'right',kit:false,fps:8};Object.assign(a,extra||{});a.frF=frames.map(flipOf);a.fl=frames.map(flashOf);a.flF=a.frF.map(flashOf);ART[name]=a;return a}
// draw frame f of an asset with its anchor at screen (x,y); wantRight = the entity looks to the right
const rp=v=>Math.round(v*RES)/RES;
function art(name,f,x,y,wantRight,flash,sc){const a=ART[name];if(!a)return false;const i=((f|0)%a.fr.length+a.fr.length)%a.fr.length;const flip=(a.faces==='right')!==wantRight;sc=sc||1;
  const img=flash?(flip?a.flF[i]:a.fl[i]):(flip?a.frF[i]:a.fr[i]);g.drawImage(img,rp(x-(flip?a.w-a.ax:a.ax)*sc),rp(y-a.ay*sc),a.w*sc,a.h*sc);return true}
function scaled(src,k){const w=Math.max(1,Math.round(src.width*k)),h=Math.max(1,Math.round(src.height*k));const[c,x]=mk(w,h);x.drawImage(src,0,0,w,h);return c}
function crop(src,x0,y0,w,h){const[c,x]=mk(w,h);x.drawImage(src,x0,y0,w,h,0,0,w,h);return c}
function placeholderArt(){
  const up=(sp,ax,ay)=>({fr:sp.map(s=>scaled(s.a,K)),ax:Math.round(ax*K),ay:Math.round(ay*K)});
  let p=up(SPR.ant,14,24);for(const n of['ant-run','ant-throw','ant-slash','ant-hurt'])reg(n,p.fr,p.ax,p.ay,'right');reg('ant-jump',[p.fr[1]],p.ax,p.ay,'right');reg('ant-idle',[p.fr[0]],p.ax,p.ay,'right');reg('ant-death',[p.fr[0]],p.ax,p.ay,'right');
  p=up([SPR.antSlide],14,24);reg('ant-slide',p.fr,p.ax,p.ay,'right');
  p=up(SPR.beetle,11,16);reg('beetle-walk',p.fr,p.ax,p.ay,'right');
  p=up(SPR.fly,10,12);reg('bee-fly',p.fr,p.ax,p.ay,'right');
  p=up(SPR.spit,11,18);reg('spitter-idle',[p.fr[0]],p.ax,p.ay,'right');reg('spitter-telegraph',[p.fr[1]],p.ax,p.ay,'right');
  p=up(SPR.saw,14,22);reg('chainsaw-walk',p.fr.slice(0,2),p.ax,p.ay,'right');reg('chainsaw-rev',p.fr,p.ax,p.ay,'right');reg('chainsaw-charge',p.fr,p.ax,p.ay,'right');
  const s0=p.fr[0],hh=Math.round(s0.height*.55);reg('chainsaw-top',[crop(s0,0,0,s0.width,hh)],Math.round(s0.width/2),hh,'right');reg('chainsaw-bottom',[crop(s0,0,hh,s0.width,s0.height-hh)],Math.round(s0.width/2),s0.height-hh,'right');
  const bs=i=>scaled(SPR.boss[i].a,K),bax=Math.round(BAX*K),bay=Math.round((BAY+24)*K);
  reg('boss-plates',[bs(bossIdx(0,0,0)),bs(bossIdx(1,0,0)),bs(bossIdx(1,0,1)),bs(bossIdx(1,0,0))],bax,bay,'right');reg('boss-idle',[bs(bossIdx(0,0,0)),bs(bossIdx(0,0,1))],bax,bay,'right');reg('boss-telegraph',[bs(bossIdx(0,0,1))],bax,bay,'right');reg('boss-slam',[bs(bossIdx(0,0,0))],bax,bay,'right');reg('boss-stunned',[bs(bossIdx(0,1,0))],bax,bay,'right');
}
let kitPending=0,kitInfo={loaded:[],missing:[],res:1};
function loadKit(done){
  if(!KIT){done&&done();return}
  RES=KIT.res||1;kitInfo.res=RES;resize();
  const one=(src,ok,m)=>{kitPending++;const img=new Image();img.onload=()=>{if(m)m.src=null;try{ok(img)}catch(e){kitInfo.missing.push(String(e))}if(--kitPending===0)done&&done()};img.onerror=()=>{kitInfo.missing.push(src.slice(0,30));if(--kitPending===0)done&&done()};img.src=src};
  for(const name in KIT.assets){const m=KIT.assets[name];one(m.src,img=>{const n=m.frames||1,fw=img.width/n,fh=img.height;const fr=[];for(let i=0;i<n;i++)fr.push(crop(img,Math.round(i*fw),0,Math.round(fw),fh));
    reg(name,fr,m.anchor[0],m.anchor[1],m.faces,{kit:true,fps:m.fps,w:m.w,h:m.h,motion:m.motion,hit:m.hit});kitInfo.loaded.push(name)},m)}
  for(const name in KIT.layers){const m=KIT.layers[name];one(m.src,im=>{const img=crop(im,0,0,im.width,im.height);ZKIT[name]={img,flip:flipOf(img),w:m.w,h:m.h,y:m.y,par:m.par};kitInfo.loaded.push(name)},m)}
  if(!kitPending)done&&done();
}

// ======================================================================
// Zones: dusk (words 1-3) -> rainy noir (4-6) -> radiation (7-9 + boss), parallax, crossfade on word progress
// ======================================================================
const ZKIT={};// kit layers by name, e.g. dusk_sky, dusk_far, dusk_mid, dusk_ground
const ZN=['dusk','noir','rad'];
const ZPAL=[
  {sky:['#1b1030','#4a2346','#c8603a'],far:'#2a1a33',far2:'#3a2440',win:['#ffcf7a','#e89a4a','#7a5a3a'],mid:'#3a2a26',moss:['#4a5a2a','#6a7a32'],soil:'#2a1d14',tint:'rgba(255,140,80,.07)',glow:null,rain:0},
  {sky:['#04050c','#0c0f22','#1a1d3a'],far:'#151830',far2:'#1d2140',win:['#5bd88a','#e8b54a','#3d7a5a'],mid:'#22202e',moss:['#2f5a2a','#3f7a36'],soil:'#17141a',tint:'rgba(60,90,160,.08)',glow:null,rain:1},
  {sky:['#030a06','#0a2414','#1d5a2a'],far:'#0f2216',far2:'#163020',win:['#b8ff6a','#6aff9a','#3a8a4a'],mid:'#1a2a1c',moss:['#3a8a32','#6ad04a'],soil:'#141a12',tint:'rgba(90,255,120,.06)',glow:'rgba(110,255,120,',rain:0}
];
const ZONES=[];
function buildZones(){
  for(let z=0;z<3;z++){const P=ZPAL[z],R=rng(17+z*31),L={};
    let x;
    [L.sky,x]=mk(640,288);const gr=x.createLinearGradient(0,0,0,248);gr.addColorStop(0,P.sky[0]);gr.addColorStop(.55,P.sky[1]);gr.addColorStop(1,P.sky[2]);x.fillStyle=gr;x.fillRect(0,0,640,288);
    if(z===0){disc(x,470,190,34,34,'#ffb35a55');disc(x,470,190,24,24,'#ffcf7a')}
    if(z===2){for(let i=0;i<40;i++){x.fillStyle='#b8ff6a'+(R()<.5?'40':'80');x.fillRect(R()*640|0,R()*200|0,1,1)}}
    [L.far,x]=mk(1024,288);
    for(let i=0;i<13;i++){const bx=i*80+R()*24,can=R()<.5,w=can?40+R()*12:54+R()*22,h=80+R()*90,top=232-h;x.fillStyle=R()<.5?P.far:P.far2;x.fillRect(bx,top,w,h+20);
      if(can){x.fillStyle='#00000030';x.fillRect(bx+w-6,top,6,h);x.fillStyle='#ffffff10';x.fillRect(bx+4,top,3,h)}else{x.fillStyle='#00000040';x.fillRect(bx-3,top-5,w+6,6)}
      for(let wy=top+10;wy<218;wy+=16)for(let wx=bx+6;wx<bx+w-8;wx+=12){const r=R();if(r<.42){x.fillStyle=r<.14?P.win[0]:r<.28?P.win[1]:P.win[2];x.fillRect(wx,wy,6,8);x.fillStyle='#ffffff30';x.fillRect(wx,wy,2,2)}}}
    for(let i=0;i<7;i++){const ax=60+i*150+R()*30,ay=150-R()*40,r=30+R()*16;x.fillStyle='#00000050';for(let a=Math.PI;a<TAU;a+=.03)x.fillRect(Math.round(ax+Math.cos(a)*r),Math.round(ay+Math.sin(a)*r*.8),2,2);for(let k=0;k<3;k++){const cx=ax-r+k*r;for(let a=0;a<TAU*.85;a+=.22){const rr=4+a*1.4;x.fillRect(Math.round(cx+Math.cos(a)*rr),Math.round(ay+Math.sin(a)*rr),1,1)}}}
    [L.mid,x]=mk(1024,288);
    for(let i=0;i<9;i++){const bx=i*114+R()*30,k=R();
      if(k<.4){const w=88,h=42;x.fillStyle=P.mid;x.fillRect(bx,232-h,w,h);x.fillStyle='#7a3a2a';x.fillRect(bx+3,232-h+3,w-6,12);x.fillStyle='#d8c8a0';x.fillRect(bx+10,232-h+6,24,6);x.fillStyle='#00000060';x.fillRect(bx,232-h+19,w,3);x.fillStyle=P.win[0];x.fillRect(bx+56,232-h+24,10,10)}
      else if(k<.7){const w=96,h=32;x.fillStyle=z===2?'#1a4a22':'#143620';x.fillRect(bx,232-h,w,h);x.fillRect(bx+w,232-h+10,22,12);x.fillStyle='#2e7a45';x.fillRect(bx+3,232-h+3,w-6,5);x.fillStyle=P.win[1];x.fillRect(bx+12,232-h+14,8,8);x.fillRect(bx+36,232-h+14,8,8)}
      else{x.fillStyle='#1e1e2a';x.fillRect(bx+24,156,3,76);for(let a=0;a<TAU*.8;a+=.18){x.fillRect(Math.round(bx+25+Math.cos(a)*(6+a*1.8)),Math.round(150+Math.sin(a)*(6+a*1.8)),1,1)}for(let r=12;r>0;r-=2){x.fillStyle=`rgba(220,255,140,${.03+(12-r)*.012})`;x.beginPath();x.arc(bx+36,158,r*2.2,0,TAU);x.fill()}x.fillStyle='#efffc0';x.fillRect(bx+35,157,3,3)}
      if(z===2&&R()<.6){const mx=bx+60;x.fillStyle='#d8e8c0';x.fillRect(mx,212,4,20);disc(x,mx+2,210,12,7,'#8ad86a');disc(x,mx-2,207,4,2,'#d8ffb0')}
      for(let k2=0;k2<14;k2++){x.fillStyle=R()<.5?P.moss[0]:P.moss[1];x.fillRect(bx+R()*110,228-R()*8,2+R()*5,2)}
      for(let k2=0;k2<3;k2++){let rx=bx+R()*110,ry=190-R()*24;x.fillStyle='#3a2c22';for(let s=0;s<26;s++){rx+=R()*2-1;ry+=1;x.fillRect(Math.round(rx),Math.round(ry),2,1)}}}
    [L.ground,x]=mk(1024,56);x.fillStyle=P.soil;x.fillRect(0,0,1024,56);x.fillStyle=P.moss[0];x.fillRect(0,14,1024,3);x.fillStyle=P.moss[1];for(let i=0;i<1024;i+=14){x.fillRect(i,13,6,1);x.fillRect(i+7,18,2,1)}
    x.fillStyle='#00000030';for(let i=0;i<1024;i+=23){x.fillRect(i,26,4,2);x.fillRect(i+11,36,3,2)}for(let i=0;i<30;i++){x.fillStyle=R()<.5?'#8a8a82':'#6a6a62';disc(x,R()*1024,24+R()*28,1.5+R()*2,1+R(),x.fillStyle)}
    if(z===1){x.fillStyle='#ffffff14';for(let i=0;i<1024;i+=160)x.fillRect(i+40,22,40,1)}
    ZONES[z]=L}
}
function zoneLayer(z,k){return ZONES[z][k]}
let zone=0,zoneFrom=0,zoneT=1;
function setZone(z){if(z===zone)return;(window.__ev=window.__ev||[]).push([Math.round(performance.now()),'zone '+z]);zoneFrom=zone;zone=z;zoneT=0}
function tileK(L,off,y){const w=L.w;let i=Math.floor(off/w);for(let x=-(off-i*w);x<WS+2;x+=w,i++)g.drawImage(L.img,x,y,w,L.h)}
function drawZone(z,cxs,alpha){
  const zn=ZN[z],KS=ZKIT[zn+'_sky'];
  if(KS){g.globalAlpha=alpha;const y0=GYS-248;
    if(y0>0){g.drawImage(KS.img,0,0,KS.img.width,2,0,0,WS+2,y0+1)}g.drawImage(KS.img,0,y0,Math.max(WS+2,KS.w),288);
    const F=ZKIT[zn+'_far'],Mi=ZKIT[zn+'_mid'],Gr=ZKIT[zn+'_ground'];
    if(F)tileK(F,Math.floor(cxs*F.par),y0);if(Mi)tileK(Mi,Math.floor(cxs*Mi.par),y0);if(Gr)tileK(Gr,Math.floor(cxs),y0+Gr.y);
    if(y0+288<HS+2){g.fillStyle='#0c0a08';g.fillRect(0,y0+288,WS+2,HS+2-y0-288)}g.globalAlpha=1;return}
  g.globalAlpha=alpha;const y0=HS-288;
  const sky=zoneLayer(z,'sky');if(y0>0){g.drawImage(sky,0,0,sky.width,1,0,0,WS+2,y0+1)}g.drawImage(sky,0,y0,Math.max(WS+2,sky.width),288);
  for(const[k,par]of[['far',.2],['mid',.5]]){const L=zoneLayer(z,k),lw=L.width,o=Math.floor(cxs*par)%lw;for(let x=-o;x<WS+2;x+=lw)g.drawImage(L,x,y0)}
  const G=zoneLayer(z,'ground'),gw=G.width,go=Math.floor(cxs)%gw;for(let x=-go;x<WS+2;x+=gw)g.drawImage(G,x,HS-56);
  g.globalAlpha=1;
}
