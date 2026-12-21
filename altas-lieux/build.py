import json,sys,re,collections,xml.etree.ElementTree as ET
from pathlib import Path
# Usage : python build.py lieux.xml fiches.xml (export XML public, ou copie du navigateur)
def read(p):
 s=Path(p).read_text(); s=s[s.index('<hml'):s.rindex('</hml>')+6]; return s
s=read(sys.argv[1]); root=ET.fromstring(s); ns={'h':root.tag.split('}')[0][1:]}; out=[]
for r in root.findall('h:records/h:record',ns):
 if r.get('visibility')!='public':continue
 def ds(k):return [d for d in r.findall('h:detail',ns) if d.get('conceptID')==k]
 def val(k):return next((d.text or '' for d in ds(k)), '')
 # Nature de l'espace : champ 1120, concept 1387-1120.
 # Le termConceptID est conservé tel que fourni par Heurist ; le lecteur TEI
 # V2.9.1 accepte également l'identifiant local (termID) si nécessaire.
 nature=next(iter(ds('1387-1120')),None)
 nature_id=(nature.get('termConceptID') or nature.get('termID') or '') if nature is not None else ''
 nature_label=(nature.text or '').strip() if nature is not None else ''
 g=[d.findtext('h:geo/h:wkt',default='',namespaces=ns) for d in ds('2-28')]; images=[d.findtext('h:file/h:url',default='',namespaces=ns) for d in ds('1375-1058')];
 out.append(dict(id=r.findtext('h:id',namespaces=ns),title=r.findtext('h:title',namespaces=ns),description=val('2-3'),extended=val('2-4'),category=val('3-1068'),categoryId=next((d.get('termConceptID') for d in ds('3-1068')),''),natureEspace=nature_label,natureEspaceId=nature_id,country=val('1125-129'),city=val('1375-1072'),address=val('1387-1081'),district=val('1387-1117'),geometry=g,images=images, fiches=[]))
by={x['id']:x for x in out}; seen=set()
if len(sys.argv)>2:
 s=read(sys.argv[2]);
 # Browser copy may contain unescaped ampersands; use record delimiters and strictly scoped pointer tags, not HTML contents.
 for b in re.findall(r'<record\b[^>]*>.*?</record>',s,re.S):
  if not re.match(r'<record\b[^>]*visibility="public"',b):continue
  if not re.search(r'<type\s+id="102"',b):continue
  m=re.search(r'<id>(\d+)</id>',b); t=re.search(r'<title>(.*?)</title>',b,re.S)
  if not m or not t:continue
  import html
  fid=m[1]; title=html.unescape(t[1]);
  for lid in set(re.findall(r'<detail\s+conceptID="9-78"\s+isRecordPointer="true">(\d+)</detail>',b)):
   if lid in by and (lid,fid) not in seen:by[lid]['fiches'].append(dict(id=fid,title=title));seen.add((lid,fid))
for x in out:x['fiches'].sort(key=lambda f:f['title'])
Path(__file__).with_name('lieux.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')))
print(len(out),'notices',len(seen),'relations',sum(bool(x['fiches']) for x in out),'lieux liés')

# Contrôle de l'enrichissement sans modifier la publication des autres données.
nature_counts=collections.Counter(x['natureEspaceId'] for x in out if x['natureEspaceId'])
print('Nature de l’espace (1387-1120) :',sum(nature_counts.values()),'notices avec ID de terme',dict(nature_counts))
missing_ids=sum(bool(x['natureEspace']) and not x['natureEspaceId'] for x in out)
if missing_ids:print('ATTENTION :',missing_ids,'notices ont un libellé de nature mais aucun ID de terme dans le XML')
