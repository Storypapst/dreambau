# Builds v3/index.html: src.html + art.js + render.js + shared helpers (../../wave) + voice clips + font + game kit (kit/manifest.json)
import base64,json,os,mimetypes
here=os.path.dirname(os.path.abspath(__file__))
rd=lambda *p:open(os.path.join(here,*p),encoding='utf-8').read()
src=rd('src.html');wave=rd('..','..','wave','index.html')
def cut(a,b):
    i=wave.index(a);j=wave.index(b,i);return wave[i:j]
helpers=cut('function mk(w,h)','// ======================================================================\n// Sprites')
boss=cut('const BK=1.4','// ======================================================================\n// Background')
audio=cut('let AC=null','// ======================================================================\n// Pools')
b64=lambda path,mime:'data:'+mime+';base64,'+base64.b64encode(open(path,'rb').read()).decode()
voice={f[:-4]:b64(os.path.join(here,'..','voice',f),'audio/mpeg') for f in sorted(os.listdir(os.path.join(here,'..','voice'))) if f.endswith('.mp3')}
font=b64(os.path.join(here,'atkinson-hyperlegible-700-latin.woff2'),'font/woff2')
kit='null';kd=os.path.join(here,'kit-look')
if os.path.exists(os.path.join(kd,'manifest.json')):
    man=json.load(open(os.path.join(kd,'manifest.json')));A={};L={}
    RES=int(os.environ.get('KIT_RES','1'))
    def uri2(m):
        if RES==2:
            f=os.path.join(kd,'2x',m.get('file2x') or m['file'])
            if f.endswith('.png'):  # lossless webp keeps the 2x sprites lighter
                from PIL import Image;import io
                buf=io.BytesIO();Image.open(f).save(buf,'WEBP',lossless=True,method=6);return 'data:image/webp;base64,'+base64.b64encode(buf.getvalue()).decode()
            return b64(f,mimetypes.guess_type(f)[0] or 'image/png')
        f=os.path.join(kd,'1x',m['file'])
        if f.endswith('.png') and '/bg/' in f:  # backgrounds: lossy webp keeps the page light
            from PIL import Image;import io
            im=Image.open(f);buf=io.BytesIO();im.save(buf,'WEBP',quality=88,method=6);return 'data:image/webp;base64,'+base64.b64encode(buf.getvalue()).decode()
        return b64(f,'image/png')
    for name,m in man['sprites'].items():
        key=('power_'+m['word']) if m.get('word') else name
        A[key]={'src':uri2(m),'w':m['frameW'],'h':m['frameH'],'frames':m['frames'],'fps':m.get('fps') or 8,'anchor':m['anchor'],'faces':'right' if (name.startswith('ant') or name.startswith('power') or name.startswith('fx') or name.startswith('letter') or name in ('bottlecap','thornwire','campfire','glob')) else 'left','motion':m.get('motion'),'hit':m.get('hitbox')}
    for z,ls in man['backgrounds'].items():
        for k,m in ls.items():L[z+'_'+k]={'src':uri2(m),'w':m['w'],'h':m['h'],'y':m.get('y',0),'par':m.get('parallax',0)}
    kit=json.dumps({'res':RES,'groundY':man.get('groundY',248),'assets':A,'layers':L})
LHV=os.environ.get('LH','180')
out=src.replace('/*ART*/','const KIT_LH='+LHV+';\n'+rd('art.js').replace('/*KIT*/null',kit)).replace('/*RENDER*/',rd('render.js')).replace('/*FONT*/',font).replace('/*HELPERS*/',helpers).replace('/*BOSSDRAW*/',boss).replace('/*AUDIO*/',audio).replace('/*VOICE*/{}',json.dumps(voice,ensure_ascii=False))
open(os.path.join(here,'index.html'),'w',encoding='utf-8').write(out)
print('index.html',len(out)//1024,'KB, kit',('look '+str(RES)+'x' if kit!='null' else 'placeholders'))
