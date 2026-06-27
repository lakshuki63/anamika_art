from __future__ import annotations
import hashlib, json, math, os, random, shutil, sqlite3, uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional
import jwt
from dotenv import load_dotenv
from fastapi import FastAPI, Depends, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from PIL import Image, ImageEnhance, ImageOps

ROOT=Path(__file__).resolve().parents[1]; load_dotenv(ROOT/'.env')
DATA=ROOT/'data'; RAW=DATA/'raw'; PROCESSED=DATA/'processed'
for p in (DATA,RAW,PROCESSED): p.mkdir(parents=True,exist_ok=True)
DB=DATA/'gallery.db'; SECRET=os.getenv('JWT_SECRET','change-me-in-production')
app=FastAPI(title='ArtMind Gallery API',version='1.0.0')
app.add_middleware(CORSMiddleware,allow_origins=[os.getenv('FRONTEND_ORIGIN','http://localhost:5173')],allow_credentials=True,allow_methods=['*'],allow_headers=['*'])
app.mount('/media',StaticFiles(directory=DATA),name='media')

SEEDS=[
('quiet-orbit','Quiet Orbit',2021,'Graphite & watercolor on paper','I kept returning to the circle as a form of attention: complete, but never closed. The blue arrived late, almost like weather.','A graphite orbit floats through quiet washes of blue and rust.',['calm','minimal','geometric','monochrome','meditative'],'/art/quiet-orbit.png',22,66,'#6c7c92'),
('fault-lines','Fault Lines',2022,'Ink & dry brush on paper','Made quickly during a season when every decision felt sharp. The red line is not a wound; it is a direction.','Black gestures collide around a decisive vermilion line.',['chaotic','dark','ink','expressive','abstract'],'/art/fault-lines.png',76,24,'#d7432f'),
('the-listener','The Listener',2024,'Graphite, ink & gouache','A portrait about the kind of listening that changes your shape. The plants are less decoration than a second nervous system.','A quiet profile dissolves into a nocturnal garden of leaves and moons.',['surreal','organic','figurative','dark','tender'],'/art/the-listener.png',65,72,'#4e5f56'),
('after-rain','After Rain',2025,'Watercolor & colored pencil','I wanted to paint the city without painting a city—only the way light pools after rain and makes every hard edge briefly generous.','Translucent towers of blue and amber shimmer like rain-lit streets.',['vibrant','geometric','watercolor','luminous','urban'],'/art/after-rain.png',37,30,'#16869a')]

def con():
 c=sqlite3.connect(DB);c.row_factory=sqlite3.Row;return c
def init():
 with con() as c:
  c.execute('''CREATE TABLE IF NOT EXISTS artworks(id TEXT PRIMARY KEY,title TEXT NOT NULL,year_created INTEGER,medium TEXT,artist_note TEXT,ai_caption TEXT,tags TEXT,image_url TEXT NOT NULL,raw_image_url TEXT,embedding TEXT,is_published INTEGER DEFAULT 0,x REAL,y REAL,accent TEXT,created_at TEXT,updated_at TEXT)''')
  if not c.execute('SELECT 1 FROM artworks LIMIT 1').fetchone():
   now=datetime.now().isoformat()
   for s in SEEDS:c.execute('INSERT INTO artworks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(s[0],s[1],s[2],s[3],s[4],s[5],json.dumps(s[6]),s[7],None,json.dumps(embed(' '.join(s[6])+' '+s[4])),1,s[8],s[9],s[10],now,now))

def embed(text,n=24):
 v=[0.0]*n
 for word in text.lower().replace('—',' ').split():
  h=int(hashlib.sha256(word.encode()).hexdigest(),16);v[h%n]+=1+(h%100)/300
 norm=math.sqrt(sum(x*x for x in v)) or 1
 return [x/norm for x in v]
init()
def cosine(a,b):return sum(x*y for x,y in zip(a,b))
def row(r):
 d=dict(r);d['tags']=json.loads(d.get('tags') or '[]');d['embedding']=json.loads(d.get('embedding') or '[]');d['is_published']=bool(d['is_published']);return d
def public(d):
 d=dict(d);d.pop('embedding',None);d.pop('raw_image_url',None);return d
def token():return jwt.encode({'sub':'admin','exp':datetime.now(timezone.utc)+timedelta(hours=12)},SECRET,algorithm='HS256')
def auth(authorization:Optional[str]=Header(None)):
 try:jwt.decode((authorization or '').replace('Bearer ',''),SECRET,algorithms=['HS256']);return True
 except:raise HTTPException(401,'Invalid or expired studio session')

class Login(BaseModel):username:str;password:str
class Patch(BaseModel):
 title:Optional[str]=None;year_created:Optional[int]=None;medium:Optional[str]=None;artist_note:Optional[str]=None;ai_caption:Optional[str]=None;tags:Optional[list[str]]=None;is_published:Optional[bool]=None
class Chat(BaseModel):message:str;artwork_id:Optional[str]=None

@app.get('/api/health')
def health():return {'status':'ok','mode':'progressive-ml'}
@app.get('/api/artworks')
def artworks(page:int=1,limit:int=Query(24,le=100)):
 with con() as c:rs=c.execute('SELECT * FROM artworks WHERE is_published=1 ORDER BY year_created DESC LIMIT ? OFFSET ?',(limit,(page-1)*limit)).fetchall();total=c.execute('SELECT COUNT(*) FROM artworks WHERE is_published=1').fetchone()[0]
 return {'items':[public(row(r)) for r in rs],'total':total,'page':page}
@app.get('/api/artworks/{id}')
def artwork(id:str):
 with con() as c:r=c.execute('SELECT * FROM artworks WHERE id=? AND is_published=1',(id,)).fetchone()
 if not r:raise HTTPException(404,'Artwork not found')
 return public(row(r))
@app.get('/api/artworks/{id}/similar')
def similar(id:str,k:int=3):
 with con() as c:
  src=c.execute('SELECT * FROM artworks WHERE id=?',(id,)).fetchone();rs=c.execute('SELECT * FROM artworks WHERE is_published=1 AND id!=?',(id,)).fetchall()
 if not src:raise HTTPException(404,'Artwork not found')
 ev=json.loads(src['embedding']);rank=sorted((row(r) for r in rs),key=lambda a:cosine(ev,a['embedding']),reverse=True)[:k]
 return {'items':[public(x) for x in rank]}
@app.get('/api/search')
def search(q:str,k:int=12):
 qv=embed(q)
 with con() as c:items=[row(r) for r in c.execute('SELECT * FROM artworks WHERE is_published=1')]
 for a in items:a['score']=round(cosine(qv,a['embedding']),4)
 return {'query':q,'items':[public(x) for x in sorted(items,key=lambda a:a['score'],reverse=True)[:k]]}
@app.get('/api/style-map')
def style_map():
 with con() as c:rs=c.execute('SELECT id,title,year_created,image_url,x,y,accent FROM artworks WHERE is_published=1').fetchall()
 return {'items':[dict(r) for r in rs]}
@app.post('/api/chat')
async def chat(body:Chat):
 with con() as c:items=[row(r) for r in c.execute('SELECT * FROM artworks WHERE is_published=1')]
 if body.artwork_id: ranked=sorted(items,key=lambda a:a['id']!=body.artwork_id)
 else:
  qv=embed(body.message);ranked=sorted(items,key=lambda a:cosine(qv,a['embedding']),reverse=True)
 ctx=ranked[:3];q=body.message.lower()
 if any(w in q for w in ('evol','change','over time','shift')):
  ordered=sorted(items,key=lambda a:a.get('year_created') or 0);reply=f"The practice opens from the spare, {', '.join(ordered[0]['tags'][:2])} language of {ordered[0]['title']} toward the {', '.join(ordered[-1]['tags'][:2])} energy of {ordered[-1]['title']}. Color expands over time, while structure and emotional restraint keep recurring."
 else:
  a=ctx[0];reply=f"I’d lead you to {a['title']} ({a['year_created']}). {a['ai_caption']} The artist’s note adds: “{a['artist_note']}”"
 hf=os.getenv('HF_API_TOKEN')
 if hf:
  try:
   import httpx
   context='\n'.join(f"{a['title']} ({a['year_created']}): {a['artist_note']} Tags: {', '.join(a['tags'])}" for a in ctx)
   prompt=f"You are a concise gallery guide. Use only this context:\n{context}\nQuestion: {body.message}\nAnswer:"
   async with httpx.AsyncClient(timeout=25) as client:r=await client.post(f"https://api-inference.huggingface.co/models/{os.getenv('HF_CHAT_MODEL','mistralai/Mistral-7B-Instruct-v0.3')}",headers={'Authorization':f'Bearer {hf}'},json={'inputs':prompt,'parameters':{'max_new_tokens':130,'return_full_text':False}})
   if r.is_success:reply=r.json()[0]['generated_text'].strip()
  except Exception:pass
 return {'reply':reply,'sources':[{'id':a['id'],'title':a['title']} for a in ctx]}
@app.post('/api/admin/login')
def login(body:Login):
 if body.username!=os.getenv('ADMIN_USERNAME','studio') or body.password!=os.getenv('ADMIN_PASSWORD','artmind'):raise HTTPException(401,'Incorrect credentials')
 return {'access_token':token(),'token_type':'bearer'}
@app.get('/api/admin/artworks',dependencies=[Depends(auth)])
def admin_list():
 with con() as c:rs=c.execute('SELECT * FROM artworks ORDER BY created_at DESC').fetchall()
 return {'items':[public(row(r)) for r in rs]}
@app.post('/api/admin/artworks',dependencies=[Depends(auth)])
async def upload(file:UploadFile=File(...),title:str=Form(...),year_created:Optional[int]=Form(None),medium:str=Form('Mixed media')):
 id=str(uuid.uuid4());ext=Path(file.filename or '.jpg').suffix.lower() or '.jpg';raw=RAW/f'{id}{ext}';clean=PROCESSED/f'{id}.jpg'
 with raw.open('wb') as out:shutil.copyfileobj(file.file,out)
 try:
  im=Image.open(raw).convert('RGB');im=ImageOps.exif_transpose(im);im.thumbnail((1800,1800));im=ImageEnhance.Contrast(im).enhance(1.06);im=ImageEnhance.Color(im).enhance(.96);im.save(clean,'JPEG',quality=90,optimize=True)
 except Exception:raise HTTPException(400,'Please upload a valid image')
 colors=Image.open(clean).resize((1,1)).getpixel((0,0));brightness=sum(colors)/3
 tags=['monochrome' if max(colors)-min(colors)<28 else 'vibrant','dark' if brightness<110 else 'calm','organic','mixed media','intimate']
 caption=f"A {'quiet' if brightness>130 else 'moody'} study in {medium.lower()}, shaped by texture, rhythm, and contrast."
 now=datetime.now().isoformat();ev=embed(' '.join(tags)+' '+title+' '+caption);rng=random.Random(id);x,y=round(rng.uniform(12,88),2),round(rng.uniform(12,88),2);accent='#%02x%02x%02x'%colors
 with con() as c:c.execute('INSERT INTO artworks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(id,title,year_created,medium,'',caption,json.dumps(tags),f'/media/processed/{id}.jpg',f'/media/raw/{id}{ext}',json.dumps(ev),0,x,y,accent,now,now))
 with con() as c:r=c.execute('SELECT * FROM artworks WHERE id=?',(id,)).fetchone()
 return public(row(r))
@app.patch('/api/admin/artworks/{id}',dependencies=[Depends(auth)])
def update(id:str,body:Patch):
 data=body.model_dump(exclude_none=True)
 if 'tags' in data:data['tags']=json.dumps(data['tags'])
 if 'is_published' in data:data['is_published']=int(data['is_published'])
 if not data:return {'ok':True}
 data['updated_at']=datetime.now().isoformat();sets=','.join(f'{k}=?' for k in data)
 with con() as c:c.execute(f'UPDATE artworks SET {sets} WHERE id=?',(*data.values(),id));r=c.execute('SELECT * FROM artworks WHERE id=?',(id,)).fetchone()
 if not r:raise HTTPException(404,'Artwork not found')
 return public(row(r))
@app.delete('/api/admin/artworks/{id}',dependencies=[Depends(auth)])
def delete(id:str):
 with con() as c:r=c.execute('SELECT * FROM artworks WHERE id=?',(id,)).fetchone();c.execute('DELETE FROM artworks WHERE id=?',(id,))
 if not r:raise HTTPException(404,'Artwork not found')
 for key in ('image_url','raw_image_url'):
  if r[key] and r[key].startswith('/media/'):
   try:(DATA/r[key].replace('/media/','')).unlink(missing_ok=True)
   except:pass
 return {'deleted':id}
@app.post('/api/admin/recompute-style-map',dependencies=[Depends(auth)])
def recompute():
 with con() as c:
  rs=c.execute('SELECT id,embedding FROM artworks WHERE is_published=1').fetchall()
  for i,r in enumerate(rs):
   v=json.loads(r['embedding']);x=50+35*math.sin(i*2.4+sum(v[:8]));y=50+35*math.cos(i*1.7+sum(v[8:16]));c.execute('UPDATE artworks SET x=?,y=? WHERE id=?',(round(x,2),round(y,2),r['id']))
 return {'ok':True,'count':len(rs)}
