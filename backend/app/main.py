from __future__ import annotations
import hashlib, json, math, os, random, shutil, sqlite3, time, uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional
import jwt
from dotenv import load_dotenv
from fastapi import FastAPI, Depends, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from PIL import Image, ImageOps

ROOT=Path(__file__).resolve().parents[1]; load_dotenv(ROOT/'.env')
from . import curator, muse
from .forge import accent as loudest
DATA=ROOT/'data'; RAW=DATA/'raw'; PROCESSED=DATA/'processed'
for p in (DATA,RAW,PROCESSED): p.mkdir(parents=True,exist_ok=True)
DB=DATA/'gallery.db'; SECRET=os.getenv('JWT_SECRET','change-me-in-production')
app=FastAPI(title='Anamika API',version='2.0.0')
app.add_middleware(CORSMiddleware,allow_origins=[os.getenv('FRONTEND_ORIGIN','http://localhost:5173')],allow_credentials=True,allow_methods=['*'],allow_headers=['*'])
# only the cleaned pictures are public: the database and the original photos (which can carry a location) are not
app.mount('/media/processed',StaticFiles(directory=PROCESSED),name='media')

WORKS=ROOT.parent/'frontend'/'src'/'works.json' # written by app.forge
PLACEHOLDERS=[f'/art/{n}.png' for n in ('quiet-orbit','fault-lines','the-listener','after-rain')]

def con():
 c=sqlite3.connect(DB);c.row_factory=sqlite3.Row;return c
def init():
 with con() as c:
  c.execute('''CREATE TABLE IF NOT EXISTS artworks(id TEXT PRIMARY KEY,title TEXT NOT NULL,year_created INTEGER,medium TEXT,artist_note TEXT,ai_caption TEXT,tags TEXT,image_url TEXT NOT NULL,raw_image_url TEXT,embedding TEXT,is_published INTEGER DEFAULT 0,x REAL,y REAL,accent TEXT,created_at TEXT,updated_at TEXT)''')
  # Every forged work goes in once. Remembering that is what keeps a deleted work deleted.
  c.execute('CREATE TABLE IF NOT EXISTS seeded(id TEXT PRIMARY KEY)')
  known={r[0] for r in c.execute('SELECT id FROM seeded')};now=datetime.now().isoformat()
  for w in json.loads(WORKS.read_text(encoding='utf-8')) if WORKS.exists() else []:
   if w['id'] in known:continue
   ev=embed(' '.join([*w['tags'],w['title'],w['ai_caption'],w['artist_note']]))
   c.execute('INSERT OR IGNORE INTO artworks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(w['id'],w['title'],w['year_created'],w['medium'],w['artist_note'],w['ai_caption'],json.dumps(w['tags']),w['image_url'],None,json.dumps(ev),int(w['is_published']),w['x'],w['y'],w['accent'],now,now))
   c.execute('INSERT INTO seeded VALUES(?)',(w['id'],))
  # the four stock pictures from the first version no longer exist
  c.execute(f"UPDATE artworks SET is_published=0 WHERE image_url IN ({','.join('?'*4)})",PLACEHOLDERS)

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
class Ask(BaseModel):message:str=Field(min_length=1,max_length=400);here:Optional[str]=None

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
asked:dict[str,deque]=defaultdict(deque)
@app.post('/api/muse')
def guide(body:Ask,request:Request):
 # 503 tells the page to think on the visitor's own device instead
 if not curator.available():raise HTTPException(503,'No Claude credentials on this server')
 who=request.client.host if request.client else '';now=time.time();times=asked[who]
 while times and now-times[0]>600:times.popleft()
 if len(times)>=15:raise HTTPException(429,'That is a lot of questions. Give the sky a few minutes.')
 times.append(now)
 with con() as c:works=[public(row(r)) for r in c.execute('SELECT * FROM artworks WHERE is_published=1 ORDER BY id')]
 try:plan=muse.answer(body.message,body.here,works)
 except Exception as e:print(f'muse: {type(e).__name__}: {e}');plan=None
 if not plan:raise HTTPException(502,'The guide lost its way')
 return plan
@app.post('/api/admin/login')
def login(body:Login):
 if body.username!=os.getenv('ADMIN_USERNAME','studio') or body.password!=os.getenv('ADMIN_PASSWORD','artmind'):raise HTTPException(401,'Incorrect credentials')
 return {'access_token':token(),'token_type':'bearer'}
@app.get('/api/admin/artworks',dependencies=[Depends(auth)])
def admin_list():
 with con() as c:rs=c.execute('SELECT * FROM artworks ORDER BY created_at DESC').fetchall()
 return {'items':[public(row(r)) for r in rs]}
@app.post('/api/admin/artworks',dependencies=[Depends(auth)])
def upload(file:UploadFile=File(...),title:str=Form(...),year_created:Optional[int]=Form(None),medium:str=Form('')):
 id=str(uuid.uuid4());ext=Path(file.filename or '.jpg').suffix.lower() or '.jpg';raw=RAW/f'{id}{ext}';clean=PROCESSED/f'{id}.jpg'
 with raw.open('wb') as out:shutil.copyfileobj(file.file,out)
 try:
  im=ImageOps.exif_transpose(Image.open(raw)).convert('RGB');im.thumbnail((2000,2000));im.save(clean,'JPEG',quality=91,optimize=True)
 except Exception:raw.unlink(missing_ok=True);raise HTTPException(400,'Please upload a valid image')
 # Claude drafts the words when it can; otherwise they are left for the artist to write
 d=curator.draft(im);tags=d.tags if d else [];caption=d.ai_caption if d else '';medium=medium or (d.medium if d else '')
 accent=loudest(im)
 now=datetime.now().isoformat();ev=embed(' '.join(tags)+' '+title+' '+caption);rng=random.Random(id);x,y=round(rng.uniform(12,88),2),round(rng.uniform(12,88),2)
 with con() as c:c.execute('INSERT INTO artworks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(id,title,year_created,medium,'',caption,json.dumps(tags),f'/media/processed/{id}.jpg',f'/media/raw/{id}{ext}',json.dumps(ev),0,x,y,accent,now,now))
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
