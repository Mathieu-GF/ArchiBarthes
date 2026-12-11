#!/usr/bin/env python3
"""Catalogue et liens publics : préparation complète avant toute publication."""
import argparse
import collections
import json
import re
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from urllib.error import HTTPError
from sync_liens import APP_DIR, BASE, DB, tag, child, text
from sync_liens_v2 import fetch_related, retry_delay

TYPES = {'108':'film', '70':'book', '107':'music'}
CONCEPTS = {'1':'2-1','9':'2-9','15':'2-15','39':'2-39','38':'2-38','3':'2-3','132':'3-1009','997':'3-1013','1085':'1387-1085','986':'3-1058'}

def xml_catalog(kind, query=None):
    url = BASE+'?'+urllib.parse.urlencode({'w':'a','db':DB,'q':query if query is not None else 't:'+kind,'depth':'1','human_readable_names':'1','rev':'no','revexpand':'no','pubonly':'1'})
    for attempt in range(5):
        time.sleep(5)
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'ArchiBarthes-Public-Sync/2.2','Accept':'application/xml'}),timeout=60) as response:
                raw=response.read(30_000_001)
                if 'xml' not in response.headers.get('Content-Type','').lower() or len(raw)>30_000_000: raise ValueError('Export XML inattendu')
            root=ET.fromstring(raw)
            if tag(root) not in ('hml','records') or any(tag(e)=='error' for e in root.iter()): raise ValueError('Export XML invalide')
            return root
        except HTTPError as e:
            if e.code!=429 or attempt==4: raise
            delay=retry_delay(e,attempt)
            if delay>900: raise
            print(f'HTTP 429 : pause {delay:.0f}s',flush=True);time.sleep(delay)

def value(e): return ''.join(e.itertext()).strip() if e is not None else ''
def fields(r,k): return [e for e in r if tag(e)=='detail' and (e.get('id')==k or e.get('conceptID')==CONCEPTS[k])]
def first(r,k): return next(iter(fields(r,k)),None)
def simple(r,k): return value(first(r,k))
PERSON_CACHE = {}
def pointer(e,index):
    nested=child(e,'record')
    rid=text(nested,'id') if nested is not None else value(e)
    title=text(nested,'title') if nested is not None else ''
    if title: return title
    if rid in index: return index[rid]
    if rid in PERSON_CACHE: return PERSON_CACHE[rid]
    if not rid.isdigit(): raise ValueError('Référence auteur invalide : '+rid)
    print(f'Auteur / éditeur {rid} absent de l’export : recherche directe',flush=True)
    root=xml_catalog(None,query='ids:'+rid)
    for r in root.iter():
        if tag(r)=='record' and text(r,'id')==rid:
            title=text(r,'title')
            if title:
                PERSON_CACHE[rid]=title
                print(f'  Auteur / éditeur résolu : {title}',flush=True)
                return title
    raise ValueError('Auteur / éditeur non résolu après recherche directe : '+rid)
def date(e):
    if e is None:return ''
    raw=text(e,'raw') or value(e)
    if raw.startswith('{'):
        d=json.loads(raw); stamp=d.get('timestamp',{}); a=d.get('start',{}).get('earliest'); b=d.get('end',{}).get('latest')
        if stamp.get('in'): return ('vers ' if stamp.get('circa') else '')+str(stamp['in'])
        if a and b: return str(a)+'–'+str(b)
    if re.fullmatch(r'\d{1,4}(?:-\d\d-\d\d)?',raw): return raw
    temporal=child(e,'temporal')
    if temporal is not None:
        dates=[text(x,'year') for x in temporal if tag(x)=='date' and x.get('type') in ('DAT','PDB','PDE','TPQ','TAQ')]
        dates=list(dict.fromkeys(x for x in dates if x))
        if dates: return '–'.join(dates)
    y=text(e,'year')
    if y:return y
    raise ValueError('Date non reconnue : '+raw[:100])
def youtube(s):
    return re.findall(r'(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:embed/|shorts/|watch\?[^\s"<>]*?v=))([\w-]{11})(?![\w-])',s)
def parse_catalog(root,kind):
    records=[e for e in root.iter() if tag(e)=='record']
    index={text(r,'id'):text(r,'title') for r in records if text(r,'id') and text(r,'title')}
    output={}
    for r in records:
        t=child(r,'type')
        if t is None or t.get('id')!=kind:continue
        rid=text(r,'id');title=simple(r,'1')
        if not title or not rid.isdigit():raise ValueError('Œuvre sans titre ou ID')
        if rid in output:continue
        creators=[pointer(e,index) for e in fields(r,'15')]
        img=''
        e=first(r,'39')
        if e is not None:
            f=child(e,'file')
            if f is None:raise ValueError('Image XML non reconnue : '+rid)
            img=text(f,'nonce') or urllib.parse.parse_qs(urllib.parse.urlparse(text(f,'url')).query).get('file',[''])[0]
            if not img:raise ValueError('Identifiant image manquant : '+rid)
        videos=[]
        for e in fields(r,'38')+fields(r,'986'):videos.extend(youtube(value(e)))
        century=simple(r,'1085')
        output[rid]={'id':rid,'type':TYPES[kind],'title':title,'creator':' ; '.join(creators),'year':date(first(r,'9')),'imageId':img,'videoIds':list(dict.fromkeys(videos)),'description':simple(r,'3'),'alternateTitle':simple(r,'132'),'century':century,'editor':' ; '.join(pointer(e,index) for e in fields(r,'997'))}
    if not output:raise ValueError('Collection vide : '+kind)
    return sorted(output.values(),key=lambda x:int(x['id']))

def read(name):return json.loads((APP_DIR/name).read_text(encoding='utf-8'))['records']
def guard(old,new,label):
    before={str(x['id']):x for x in old};after={x['id']:x for x in new}
    for k in ('creator','imageId','videoIds','year'):
        loss=[i for i in before.keys() & after.keys() if before[i].get(k) and not after[i].get(k)]
        if loss:raise ValueError(f'{label} : perte de {k} pour {loss} ; vérifier avant publication')
    if len(after)<len(before)*.8:raise ValueError(f'{label} : diminution importante du catalogue')

def write(name,rows):
    path=APP_DIR/name; payload={'records':rows}; data=json.dumps(payload,ensure_ascii=False,indent=2,sort_keys=True)+'\n'
    if path.exists() and json.loads(path.read_text(encoding='utf-8')).get('records')==rows:return
    tmp=path.with_suffix('.json.tmp');tmp.write_text(data,encoding='utf-8');tmp.replace(path)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--publish',action='store_true');args=parser.parse_args()
    allworks=[]
    for k in TYPES:
        print(f"Extraction du catalogue {TYPES[k]}…",flush=True)
        rows=parse_catalog(xml_catalog(k),k);allworks+=rows
        print(f'{TYPES[k]} : {len(rows)} œuvres, {sum(bool(r["imageId"]) for r in rows)} images, {sum(bool(r["videoIds"]) for r in rows)} avec vidéo',flush=True)
        for r in rows:print(f'  {r["id"]} | {r["title"]} | {r["creator"]} | {r["year"]} | image={bool(r["imageId"])} | vidéos={len(r["videoIds"])}',flush=True)
    films=[r for r in allworks if r['type']=='film']; extra=[r for r in allworks if r['type']!='film']
    guard(read('films.json'),films,'films');guard(read('collections-v2.json'),extra,'livres/musiques')
    if not args.publish:
        print('DIAGNOSTIC OK : aucun fichier modifié.',flush=True);return
    links={}; totals=collections.Counter()
    for r in allworks:
        rows,_=fetch_related(r['id']);links[r['id']]=rows;totals[r['type']]+=len(rows)
        print(f'{r["title"]} : {len(rows)} fiche(s)',flush=True)
    if any(not totals[t] for t in TYPES.values()):raise ValueError('Une collection entière sans fiche : arrêt de sécurité')
    if '3367' in links and not any(str(r['id'])=='2497' for r in links['3367']):raise ValueError('Fiche témoin absente')
    write('films.json',films);write('collections-v2.json',extra)
    write('fiches-liees.json',{r['id']:links[r['id']] for r in films});write('fiches-liees-v2.json',{r['id']:links[r['id']] for r in extra})
    print('OK : '+str(dict(totals)),flush=True)
if __name__=='__main__':main()
