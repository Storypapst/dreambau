# Builds index.html from src.html: inlines shared helpers from ../wave/index.html and the voice clips.
import base64,json,os,re
here=os.path.dirname(os.path.abspath(__file__))
src=open(os.path.join(here,'src.html'),encoding='utf-8').read()
wave=open(os.path.join(here,'..','wave','index.html'),encoding='utf-8').read()
def cut(a,b):
    i=wave.index(a);j=wave.index(b,i);return wave[i:j]
helpers=cut('function mk(w,h)','// ======================================================================\n// Sprites')
boss=cut('const BK=1.4','// ======================================================================\n// Background')
audio=cut('let AC=null','// ======================================================================\n// Pools')
voice={}
for f in sorted(os.listdir(os.path.join(here,'voice'))):
    if f.endswith('.mp3'):
        voice[f[:-4]]='data:audio/mpeg;base64,'+base64.b64encode(open(os.path.join(here,'voice',f),'rb').read()).decode()
font='data:font/woff2;base64,'+base64.b64encode(open(os.path.join(here,'atkinson-hyperlegible-700-latin.woff2'),'rb').read()).decode()
out=src.replace('/*FONT*/',font).replace('/*HELPERS*/',helpers).replace('/*BOSSDRAW*/',boss).replace('/*AUDIO*/',audio).replace('/*VOICE*/{}',json.dumps(voice,ensure_ascii=False))
open(os.path.join(here,'index.html'),'w',encoding='utf-8').write(out)
print('index.html',len(out)//1024,'KB,',len(voice),'clips')
