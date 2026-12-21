#!/usr/bin/env python3
"""ArchiBarthes — diagnostic intégral. Aucune écriture dans le dépôt."""
import argparse, collections, copy, html, json, os, re, time
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlencode, urlparse, parse_qs
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
import xml.etree.ElementTree as ET

BASE = "https://heurist.huma-num.fr/heurist/export/xml/flathml.php"
DB = "GrandFichier_RB"
TYPES = {"102":"Fiches", "10":"Personnes", "12":"Lieux", "108":"Films", "70":"Livres", "107":"Musiques", "116":"Ensembles de fiches"}
WORKS = {"108":"film","70":"book","107":"music"}
ROOT=Path(__file__).resolve().parents[1]
# Heurist GrandFichier_RB : vocabulaire « Nature de l'espace », validé le 21/12/2026.
SPACE_FIELD = "1387-1120"
SPACE_TERMS = {"7600":"Lieu fixe", "7601":"Déplacement", "7602":"Espace de transport"}
def tag(e): return e.tag.rsplit("}",1)[-1]
def child(e,k): return next((x for x in e if tag(x)==k),None)
def txt(e,k):
    x=child(e,k)
    return (x.text or "").strip() if x is not None else ""
def value(e): return html.unescape("".join(e.itertext()).strip()) if e is not None else ""
def ds(r,k): return [d for d in r if tag(d)=="detail" and d.get("conceptID")==k]
def first(r,k): return next(iter(ds(r,k)),None)
def val(r,k): return value(first(r,k))
def vals(r,k): return list(dict.fromkeys(value(d) for d in ds(r,k) if value(d)))
def rid(r): return txt(r,"id")
def kind(r): 
    t=child(r,"type")
    return t.get("id","") if t is not None else ""
def refs(r, fields):
    return list(dict.fromkeys((txt(child(d,"record"),"id") if child(d,"record") is not None else value(d)) for k in fields for d in ds(r,k) if d.get("isRecordPointer","").lower()=="true"))
class Export(list):
    def __init__(self,rows,relations,excluded=0,excluded_relations=0):
        super().__init__(rows);self.relations=relations;self.excluded=excluded;self.excluded_relations=excluded_relations
def records(raw, typ):
    root=ET.fromstring(raw)
    if tag(root)!="hml" or any(tag(e).lower()=="error" for e in root.iter()): raise ValueError(f"{typ}: XML inattendu")
    db=child(root,"database"); query=child(root,"query")
    if db is None or value(db)!=DB or db.get("id")!="1387" or query is None or query.get("q")!="t:"+typ or query.get("pubonly")!="1":
        raise ValueError(f"{typ}: enveloppe export non conforme")
    count=txt(root,"resultCount")
    if not count.isdigit(): raise ValueError(f"{typ}: resultCount absent")
    container=child(root,"records")
    allrows=[] if container is None else [x for x in container if tag(x)=="record"]
    rows=[r for r in allrows if kind(r)==typ]
    relations=[r for r in allrows if kind(r)=="1"]
    # Heurist sépare resultCount (notices demandées) et recordCount
    # (notices + enregistrements natifs de relation, depth=0.5).
    if len(rows)!=int(count): raise ValueError(f"{typ}: export incomplet ({len(rows)}/{count} notices du type demandé ; {len(allrows)} enregistrements au total)")
    if not rows and typ!="116": raise ValueError(f"{typ}: collection vide — arrêt de sécurité")
    rc=txt(root,"recordCount")
    if rc and (not rc.isdigit() or int(rc)!=len(allrows)): raise ValueError(f"{typ}: recordCount incohérent")
    if len(rows)+len(relations)!=len(allrows):
        raise ValueError(f"{typ}: types supplémentaires inattendus : {dict(collections.Counter(kind(r) for r in allrows if kind(r) not in (typ,'1')))}")
    # La présence d'un enregistrement dans le XML ne vaut pas autorisation
    # de le publier. N'utiliser EXCLUSIVEMENT que visibility="public".
    # Une visibilité non renseignée sur une notice principale reste bloquante.
    vis=collections.Counter((kind(r),r.get("visibility") or "(absente)") for r in allrows)
    print(f"{TYPES[typ]} : répartition type/visibilité {dict(vis)}",flush=True)
    if any(not rid(r).isdigit() for r in allrows):
        raise ValueError(f"{typ}: identifiants non conformes")
    if len({rid(r) for r in allrows})!=len(allrows): raise ValueError(f"{typ}: doublons")
    if any(not r.get("visibility") for r in rows):
        raise ValueError(f"{typ}: visibilité non attestée pour une notice principale")
    public_rows=[r for r in rows if r.get("visibility")=="public"]
    public_relations=[r for r in relations if r.get("visibility")=="public"]
    if not public_rows and typ!="116":raise ValueError(f"{typ}: aucune notice publique — arrêt de sécurité")
    return Export(public_rows,public_relations,len(rows)-len(public_rows),len(relations)-len(public_relations))
def fetch_xml(query):
    typ=query
    q=urlencode({"w":"a","db":DB,"q":query,"depth":"0","pubonly":"1","human_readable_names":"1","rev":"no","revexpand":"no"})
    req=Request(BASE+"?"+q,headers={"User-Agent":"ArchiBarthes-Public-Sync/3.0","Accept":"application/xml,text/xml"})
    for n in range(3):
        try:
            with urlopen(req, timeout=90) as r: raw=r.read(50_000_001)
            if len(raw)>50_000_000: raise ValueError("XML trop volumineux")
            return raw
        except HTTPError as e:
            if e.code not in (429,502,503,504) or n==2: raise RuntimeError(f"{typ}: HTTP {e.code}") from None
            wait=60; retry=e.headers.get("Retry-After","")
            if retry.isdigit(): wait=max(wait,int(retry))
            elif retry:
                from email.utils import parsedate_to_datetime
                try: wait=max(wait,int(parsedate_to_datetime(retry).timestamp()-time.time()))
                except (ValueError,TypeError,OverflowError): pass
            if wait>300: raise RuntimeError("Heurist demande de différer la synchronisation")
            time.sleep(wait)
        except (URLError,TimeoutError):
            if n==2: raise RuntimeError(f"{typ}: connexion impossible") from None
            time.sleep(20)


def fetch(typ):return records(fetch_xml("t:"+typ),typ)

def auxiliary_records(ids):
    """Fetch the explicit public intermediate items referenced by bibliographic fields."""
    ret=[]
    for start in range(0,len(ids),20):
        batch=ids[start:start+20]; q="ids:"+",".join(batch)
        time.sleep(5)
        root=ET.fromstring(fetch_xml(q))
        db,query=child(root,"database"),child(root,"query")
        if tag(root)!="hml" or any(tag(e).lower()=="error" for e in root.iter()) or db is None or value(db)!=DB or db.get("id")!="1387" or query is None or query.get("q")!=q or query.get("pubonly")!="1":
            raise ValueError("Enveloppe XML des références intermédiaires non conforme")
        count=txt(root,"resultCount");rc=txt(root,"recordCount"); container=child(root,"records")
        allrows=[r for r in container if tag(r)=="record"] if container is not None else []
        direct=[r for r in allrows if rid(r) in batch]
        extra=[r for r in allrows if rid(r) not in batch]
        if not count.isdigit() or len(direct)!=int(count) or (rc and (not rc.isdigit() or int(rc)!=len(allrows))) or any(kind(r)!="1" for r in extra):
            raise ValueError("Export incomplet ou inattendu pour les références intermédiaires")
        if len({rid(r) for r in allrows})!=len(allrows) or any(not r.get("visibility") for r in direct):raise ValueError("Identifiants ou visibilité intermédiaires non conformes")
        ret.extend(r for r in direct if r.get("visibility")=="public")
        ret.extend(r for r in extra if r.get("visibility")=="public")
    print(f"Références intermédiaires : {len(ids)} IDs demandés ; {len(ret)} enregistrements publics réutilisables",flush=True)
    return ret

def bibliographic_intermediates(data):
    ids=set()
    workids={rid(r) for typ in WORKS for r in data[typ]}
    for r in data["102"]:
        ids.update(refs(r,["1387-1075","1387-1079","1387-1086","1387-1109"]))
    return sorted((i for i in ids-workids if i.isdigit()),key=int)


ALLOWED=set("p br em i strong b u sup sub ul ol li blockquote hr table tbody thead tr td th span a div".split())
VOID={"br","hr"}
class Clean(HTMLParser):
    def __init__(self): super().__init__(convert_charrefs=True); self.out=[]; self.plain=[]; self.skip=0
    def handle_starttag(self,t,attrs):
        if t in {"script","style","iframe","object","svg","template"}: self.skip+=1; return
        if self.skip or t not in ALLOWED: return
        a=[]
        for k,v in attrs:
            if v is None: continue
            if t=="a" and k in {"id","name"} and re.fullmatch(r"[\w:.-]+",v): a.append((k,v))
            if t=="a" and k=="href" and (v.startswith("#") or v.startswith("https://") or v.startswith("http://")): a.append((k,v))
            if k=="style":
                styles=[]
                for x in v.split(";"):
                    if re.fullmatch(r"\s*(?:text-align|font-size|font-weight|font-style|text-decoration|vertical-align)\s*:\s*[\w. %+-]+\s*",x): styles.append(x.strip())
                if styles: a.append((k,"; ".join(styles)+";"))
        self.out.append("<"+t+"".join(" "+k+'="'+html.escape(v,quote=True)+'"' for k,v in a)+">")
        if t in {"p","br","div","li","tr"}: self.plain.append(" ")
    def handle_endtag(self,t):
        if t in {"script","style","iframe","object","svg","template"}: self.skip=max(0,self.skip-1); return
        if not self.skip and t in ALLOWED and t not in VOID:
            self.out.append("</"+t+">")
            if t in {"p","div","li","tr","blockquote"}:self.plain.append(" ")
    def handle_data(self,d):
        if not self.skip: self.out.append(html.escape(d,quote=False)); self.plain.append(d)
def rawmarkup(e):
    if e is None:return ""
    def walk(x):
        name=tag(x)
        return "<"+name+"".join(" "+k+'="'+html.escape(v,quote=True)+'"' for k,v in x.attrib.items() if not k.startswith("{"))+">"+html.escape(x.text or "",quote=False)+"".join(walk(c)+html.escape(c.tail or "",quote=False) for c in x)+(("</"+name+">") if name not in VOID else "")
    if list(e): return html.escape(e.text or "",quote=False)+"".join(walk(c)+html.escape(c.tail or "",quote=False) for c in e)
    return e.text or ""
def markup(e):
    c=Clean(); c.feed(rawmarkup(e)); c.close(); return "".join(c.out).strip(),re.sub(r"\s+"," ","".join(c.plain)).strip()
def date(r,k):
    e=first(r,k)
    if e is None:return ""
    return txt(e,"raw") or (e.text or "").strip()
def worksdate(r):
    raw=date(r,"2-9")
    if not raw:return ""
    if re.fullmatch(r"\d{1,4}(?:-\d\d-\d\d)?",raw):return raw
    if raw.startswith("{"):
        d=json.loads(raw); stamp=d.get("timestamp",{}); a=d.get("start",{}).get("earliest"); b=d.get("end",{}).get("latest")
        if stamp.get("in"):return ("vers " if stamp.get("circa") else "")+str(stamp["in"])
        if a and b:return str(a)+"–"+str(b)
    e=first(r,"2-9")
    y=txt(e,"year")
    if y:return y
    raise ValueError("Date d’œuvre non reconnue : ID "+rid(r))
def files(r,k):
    result=[]
    for d in ds(r,k):
        f=child(d,"file")
        if f is None: raise ValueError(f"{rid(r)}: référence fichier non reconnue")
        url=txt(f,"url"); nonce=txt(f,"nonce") or parse_qs(urlparse(url).query).get("file",[""])[0]
        if not url and nonce: url="https://heurist.huma-num.fr/heurist/?db="+DB+"&file="+nonce
        url=html.unescape(url)
        if not url.startswith(("https://","http://")):raise ValueError(f"{rid(r)}: URL fichier manquante")
        result.append((url,nonce))
    return list(dict.fromkeys(result))
def images(r,k):return [url for url,_ in files(r,k)]
def single_value(r,concept):
    names=vals(r,concept)
    if len(names)>1:raise ValueError(f"{rid(r)}: plusieurs valeurs pour {concept}")
    return names[0] if names else ""

def archive_id(r):
    ids=refs(r,["3-1006"])
    if len(ids)>1:raise ValueError(f"{rid(r)}: plusieurs cotes d'origine")
    return ids[0] if ids and ids[0].isdigit() else ""

def documentary_nature(r):
    return single_value(r,"1387-1118")

def fiche(r,archives=None):
    archives=archives or {}
    aid=archive_id(r)
    archive=archives.get(aid)
    atitle=txt(archive,"title") if archive is not None else ""
    number=val(r,"1375-1056")
    if not number:raise ValueError("Numéro de fiche manquant : "+rid(r))
    d=date(r,"2-9")
    m=re.fullmatch(r"(\d{4})(?:-(\d{2})(?:-\d{2})?)?",d)
    h,p=markup(first(r,"2-4"))
    return dict(id=rid(r),number=number,title=txt(r,"title"),date=d,year=int(m[1]) if m and 1968<=int(m[1])<=1980 else None,month=int(m[2]) if m and m[2] and 1968<=int(m[1])<=1980 else None,nature=documentary_nature(r),dateOrigin=single_value(r,"1387-1119"),alternativeNumber=single_value(r,"1387-1087"),archiveId=aid if atitle else "",archiveTitle=atitle,html=h,plain=p,images=images(r,"1375-1071"),genres=vals(r,"1375-1073"),themes=vals(r,"1375-1074"))
PERSON_CATEGORIES={'2-5433': 'ÉCRIVAIN.E.S', '1375-6965': 'PERSONNAGES HISTORIQUES', '1387-7562': 'CERCLE DOMESTIQUE', '1375-6962': 'ARTISTES.musicien', '2-5434': 'INTELLECTUEL.LE.S, UNIVERSITAIRES', '1387-7318': "THÉOLOGIEN, HOMME D'ÉGLISE", '1375-7237': 'ÉTUDIANT.E.S', '1375-6963': 'ARTISTES.chanteur, chanteuse, artistes lyriques', '1387-7561': 'CERCLE FAMILIAL.frère et belle-famille', '1375-6967': 'AMI.E.S', '1375-6960': 'ARTISTES.peintre', '2-5436': 'MONDE POLITIQUE', '1387-7555': 'CERCLE FAMILIAL.parents', '1387-7556': 'CERCLE FAMILIAL.grands-parents', '1387-7557': 'CERCLE FAMILIAL.oncles et tantes', '1375-6961': 'ARTISTES.acteur, comédien', '1375-6930': 'GARÇONS.gigolos', '1375-6959': 'ARTISTES.cinéaste', '1387-7560': 'GARÇONS.amants', '2-5435': 'JOURNALISTES', '1375-6964': 'PERSONNALITÉS MÉDIATIQUES', '1387-7553': 'PHILOSOPHES', '1387-7554': 'GERANTS ET PATRONS (bars, discothèques, théâtres, etc.)', '1375-6929': 'ARTISTES', '1387-7558': 'GARÇONS', '1387-7559': 'GARÇONS.anonymes'}
def person_categories(r):
    return list(dict.fromkeys(PERSON_CATEGORIES.get(d.get("termConceptID"),value(d)) for d in ds(r,"2-263") if value(d)))
def person_date(r,k):
    raw=date(r,k)
    if raw.startswith("{"):
        d=json.loads(raw); stamp=d.get("timestamp",{}); a=d.get("start",{}).get("earliest"); b=d.get("end",{}).get("latest")
        if stamp.get("in"):return ("vers " if stamp.get("circa") else "")+str(stamp["in"])
        if a and b:return str(a)+"–"+str(b)
    return raw
def person(r):
    surname=val(r,"2-1"); given=val(r,"2-18")
    name=" ".join(x for x in [given,surname] if x) or txt(r,"title")
    birth,death=person_date(r,"2-10"),person_date(r,"2-11")
    dates=birth+" — "+death if birth and death else "Né(e) : "+birth if birth else "Décès : "+death if death else ""
    return dict(id=rid(r),name=name,surname=surname or name,initials="".join(x[0].upper() for x in [given,surname] if x) or name[:1],bio=markup(first(r,"2-3"))[0],image=next(("https://heurist.huma-num.fr/heurist/?db="+DB+"&file="+n if n else u for u,n in files(r,"2-39")),""),dates=dates,categories=person_categories(r),gender=val(r,"2-20"),aliases=vals(r,"3-1009"))
def place(r):
    cat=first(r,"3-1068")
    nature=first(r,SPACE_FIELD)
    row=dict(id=rid(r),title=txt(r,"title"),description=markup(first(r,"2-3"))[1],extended=markup(first(r,"2-4"))[1],category=value(cat),categoryId=cat.get("termConceptID","") if cat is not None else "",country=val(r,"1125-129"),city=val(r,"1375-1072"),address=val(r,"1387-1081"),district=val(r,"1387-1117"),geometry=[w for d in ds(r,"2-28") for w in [txt(child(d,"geo"),"wkt") if child(d,"geo") is not None else txt(d,"wkt") or value(d)] if re.match(r"^(?:POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON)\s*\(",w,re.I)],images=images(r,"1375-1058"),fiches=[])
    # Ne pas ajouter de clés vides aux lieux non renseignés : seuls les lieux
    # effectivement enrichis doivent apparaître comme modifiés.
    if nature is not None:
        label=value(nature)
        term=(nature.get("termConceptID") or nature.get("termID") or "").strip()
        if label or term:
            row["natureEspace"]=label
            row["natureEspaceId"]=term
    return row

def space_term_local(term):
    term=str(term or "").strip()
    if term.startswith("1387-"):
        return term.split("-",1)[1]
    return term

def space_report(places):
    counts=collections.Counter()
    issues=[]
    blank=0
    for p in places:
        term=space_term_local(p.get("natureEspaceId"))
        label=p.get("natureEspace","")
        if not term and not label:
            blank+=1
        elif term in SPACE_TERMS:
            counts[term]+=1
            if label and label!=SPACE_TERMS[term]:
                issues.append(f"{p['id']} : libellé {label!r} inattendu pour le terme {term}")
        else:
            issues.append(f"{p['id']} : nature {label!r}, identifiant de terme absent ou inattendu ({term or 'vide'})")
    lines=["","### Nature de l’espace (champ Heurist 1120)"]
    lines.extend(f"- {label} ({term}) : {counts[term]}" for term,label in SPACE_TERMS.items())
    lines.append(f"- Non renseigné : {blank}")
    lines.append(f"- Total identifié par les termes validés : {sum(counts.values())} / {len(places)}")
    if not sum(counts.values()):
        issues.append("Aucune nature de l’espace reconnue ; vérifier le champ 1387-1120 dans l’export XML.")
    return lines,issues

# Ensemble documentaire : champs locaux 1121–1125 (concepts 1387).
# Une seule source de rattachement : le pointeur porté par la fiche.
# Les autres JSON restent intacts ; l'interface retrouve le groupe en
# indexant fiches/fiches.json par ensemble.id puis en triant par ensembleRank.
def attach_ensembles(rawf, rawgroups, fiches):
    groups={}
    for r in rawgroups:
        if kind(r)!="116" or r.get("visibility")!="public":
            continue
        i=rid(r)
        title=single_value(r,"1387-1121")
        if not title:raise ValueError(f"Ensemble public {i} : intitulé absent")
        terms=ds(r,"1387-1122")
        if len(terms)>1:raise ValueError(f"Ensemble public {i} : nature multiple")
        term=terms[0] if terms else None
        desc=ds(r,"1387-1123")
        if len(desc)>1:raise ValueError(f"Ensemble public {i} : description multiple")
        groups[i]={"id":i,"title":title,"nature":value(term),
                   "natureId":(term.get("termConceptID") or term.get("termID") or "") if term is not None else "",
                   "description":markup(desc[0])[1] if desc else ""}
    fd={f["id"]:f for f in fiches}
    members=collections.defaultdict(dict)
    excluded=0
    orphan_ranks=0
    for r in rawf:
        i=rid(r)
        if r.get("visibility")!="public" or i not in fd:continue
        pointers=ds(r,"1387-1124")
        rank_text=single_value(r,"1387-1125")
        if not pointers:
            if rank_text:orphan_ranks+=1
            continue
        ids=refs(r,["1387-1124"])
        if len(pointers)!=1 or len(ids)!=1 or not re.fullmatch(r"[1-9][0-9]*",ids[0]):
            raise ValueError(f"Fiche publique {i} : rattachement illisible ou multiple")
        gid=ids[0]
        if gid not in groups:
            # Ne jamais réinjecter l'ID ou le titre d'une cible non publique.
            excluded+=1
            continue
        if not re.fullmatch(r"[1-9][0-9]*(?:\.0+)?",rank_text):
            raise ValueError(f"Fiche publique {i} : rang positif entier obligatoire dans son ensemble public")
        rank=int(rank_text.split(".")[0])
        if rank in members[gid]:
            raise ValueError(f"Ensemble public {gid} : rang {rank} en double")
        members[gid][rank]=i
        fd[i]["ensemble"]=dict(groups[gid])
        fd[i]["ensembleRank"]=rank
    report=["","### Ensembles de fiches (type 116 ; champs 1121–1125)",
            f"- Ensembles publics exportés : {len(groups)}",
            f"- Ensembles publics avec fiches publiques rattachées : {len(members)}",
            f"- Fiches publiques rattachées : {sum(len(m) for m in members.values())}",
            f"- Rattachements écartés (cible absente ou non publique) : {excluded}",
            f"- Rangs sans rattachement (non exportés) : {orphan_ranks}"]
    for gid,order in sorted(members.items(),key=lambda x:int(x[0])):
        ordered=sorted(order.items())
        labels=" ; ".join(f"rang {rank} : fiche {fd[i]['number']} (H-ID {i})" for rank,i in ordered)
        report.append(f"- Ensemble public {gid} — {labels}")
        if len(order)<2:report.append(f"  - À examiner : ensemble {gid}, une seule fiche publique.")
        if sorted(order)!=list(range(1,len(order)+1)):
            report.append(f"  - À examiner : ensemble {gid}, rangs publics non consécutifs (aucun rang inventé).")
    # Témoins informatifs, sans imposer leur maintien si la base évolue.
    for i,expected_rank in (("2169",1),("2170",2)):
        f=fd.get(i,{})
        if f.get("ensemble",{}).get("id")=="5347" and f.get("ensembleRank")==expected_rank:
            report.append(f"- Témoin fiche {i} : ensemble 5347, rang {expected_rank} — OK.")
        else:report.append(f"- Témoin fiche {i} : rattachement attendu non confirmé (à examiner).")
    return report

def work(r,people,unresolved):
    def names(k):
        a=[]
        for id in refs(r,[k]):
            if id in people:a.append(people[id])
            else:unresolved.add((rid(r),k,id))
        return " ; ".join(a)
    fs=files(r,"2-39")
    video=[]
    for k in ("2-38","3-1058"):
        for d in ds(r,k):
            video.extend(re.findall(r"(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:embed/|shorts/|watch\?[^\s\"<>]*?v=))([\w-]{11})(?![\w-])",rawmarkup(d)))
    return dict(id=rid(r),type=WORKS[kind(r)],title=val(r,"2-1") or txt(r,"title"),creator=names("2-15"),year=worksdate(r),imageId=fs[0][1] if fs else "",videoIds=list(dict.fromkeys(video)),description=markup(first(r,"2-3"))[0],alternateTitle=val(r,"3-1009"),century=val(r,"1387-1085"),editor=names("3-1013"))
def convert(data):
    archives={rid(r):r for r in data.get("aux",[]) if kind(r)!="1" and r.get("visibility")=="public"}
    rawf=data["102"]; f=[fiche(r,archives) for r in rawf]; f.sort(key=lambda x:(int(re.match(r"\d+",x["number"])[0]) if re.match(r"\d+",x["number"]) else 999999,x["number"],int(x["id"])))
    p=[person(r) for r in data["10"]]; p.sort(key=lambda x:(x["surname"].casefold(),x["name"].casefold()))
    l=[place(r) for r in data["12"]]; l.sort(key=lambda x:x["title"].casefold())
    pd={x["id"]:x for x in p}; ld={x["id"]:x for x in l}; fd={x["id"]:x for x in f}
    names={rid(r):txt(r,"title") for r in data["10"]}
    unresolved=set(); works=[work(r,names,unresolved) for typ in WORKS for r in data[typ]]
    wd={w["id"]:w for w in works}
    rel=collections.defaultdict(list); byfiche=collections.defaultdict(list); links={k:[] for k in wd}
    selected={"book":["1387-1075","1387-1109"],"film":["1387-1077"],"music":["1387-1078"]}
    for r in rawf:
        i=rid(r); row=fd[i]
        for j in refs(r,["2-16","2-15"]):
            if j in pd:rel[j].append(i);byfiche[i].append(j)
        for j in refs(r,["9-78"]):
            if j in ld:ld[j]["fiches"].append({"id":i,"title":row["title"]})
        for typ,fields in selected.items():
            for j in refs(r,fields):
                if j in wd and wd[j]["type"]==typ:links[j].append({"id":i,"title":row["title"],"number":row["number"],"date":row["date"],"nature":row["nature"],"dateOrigin":row["dateOrigin"],"alternativeNumber":row["alternativeNumber"],"archiveId":row["archiveId"],"archiveTitle":row["archiveTitle"],"summary":row["html"],"url":"https://heurist.huma-num.fr/heurist/?db="+DB+"&recID="+i})
    # Les relations natives (type 1) sont parfois jointes aux exports.
    # Ne retenir que les liens dont les DEUX notices sont publiques.
    native={rid(r):r for typ,rows in data.items() if typ!="116" for r in getattr(rows,"relations",[])}
    for r in native.values():
        a=refs(r,["2-7"]);b=refs(r,["2-5"])
        if len(a)!=1 or len(b)!=1:continue
        i,j=a[0],b[0]
        if i not in fd and j in fd:i,j=j,i
        if i not in fd:continue
        row=fd[i]
        if j in pd and i not in rel[j]:
            rel[j].append(i);byfiche[i].append(j)
        if j in ld and not any(x["id"]==i for x in ld[j]["fiches"]):
            ld[j]["fiches"].append({"id":i,"title":row["title"]})
        if j in wd and not any(x["id"]==i for x in links[j]):
            links[j].append({"id":i,"title":row["title"],"number":row["number"],"date":row["date"],"nature":row["nature"],"dateOrigin":row["dateOrigin"],"alternativeNumber":row["alternativeNumber"],"archiveId":row["archiveId"],"archiveTitle":row["archiveTitle"],"summary":row["html"],"url":"https://heurist.huma-num.fr/heurist/?db="+DB+"&recID="+i})
    # Les fiches peuvent pointer vers une partie d'œuvre (lettre, chapitre...)
    # plutôt que vers le livre lui-même. Retrouver son livre public parent par
    # les pointeurs explicites du record intermédiaire.
    aux={rid(r):r for r in data.get("aux",[]) if kind(r)!="1"}
    for r in rawf:
        i=rid(r); row=fd[i]
        for j in refs(r,["1387-1075","1387-1079","1387-1086","1387-1109"]):
            if j not in aux:continue
            rec=aux[j]
            fields=[d.get("conceptID") for d in rec if tag(d)=="detail" and d.get("isRecordPointer","").lower()=="true"]
            parents={k for k in refs(rec,fields) if k in wd and wd[k]["type"]=="book"}
            if len(parents)!=1:continue
            k=next(iter(parents))
            if not any(x["id"]==i for x in links[k]):
                links[k].append({"id":i,"title":row["title"],"number":row["number"],"date":row["date"],"nature":row["nature"],"dateOrigin":row["dateOrigin"],"alternativeNumber":row["alternativeNumber"],"archiveId":row["archiveId"],"archiveTitle":row["archiveTitle"],"summary":row["html"],"url":"https://heurist.huma-num.fr/heurist/?db="+DB+"&recID="+i})
    for x in l:x["fiches"].sort(key=lambda y:y["title"])
    index={k:dict(**{a:pd[k][a] for a in ["name","surname","aliases","dates","bio"]},fiches=v) for k,v in rel.items()}
    fperson={k:{a:fd[k][a] for a in ["number","title","date","nature","dateOrigin","alternativeNumber","archiveId","archiveTitle","html","images"]} for k in byfiche}
    films=[w for w in works if w["type"]=="film"]; extra=[w for w in works if w["type"]!="film"]
    def wl(rows):return {"source":"Heurist public — liens reconstruits depuis les fiches","records":{w["id"]:links[w["id"]] for w in rows}}
    payload={"fiches/fiches.json":f,"fiches/personnes-index.json":{"people":index,"byFiche":dict(byfiche)},"personnes/personnes.json":p,"personnes/relations.json":dict(rel),"personnes/fiches.json":fperson,"altas-lieux/lieux.json":l,"barthotheque/films.json":{"records":films},"barthotheque/collections-v2.json":{"records":extra},"barthotheque/fiches-liees.json":wl(films),"barthotheque/fiches-liees-v2.json":wl(extra)}
    return payload,unresolved
def rows_for(path,payload):
    if isinstance(payload,list):return {str(x["id"]):x for x in payload}
    if path.endswith(("films.json","collections-v2.json")):return {str(x["id"]):x for x in payload["records"]}
    if path=="fiches/personnes-index.json":return payload["people"]
    if "fiches-liees" in path:return payload["records"]
    return payload
def summarize(payload,unresolved,root,out,ensemble_report=None):
    report=["## Synchronisation intégrale — simulation", "", "| Fichier | Avant | Candidat | Ajouts | Retraits | Modifiés |","| --- | ---: | ---: | ---: | ---: | ---: |"]
    warnings=[]
    for path,new in payload.items():
        old=json.loads((root/path).read_text()); a=rows_for(path,old); b=rows_for(path,new); added=set(b)-set(a); removed=set(a)-set(b); changed={k for k in a.keys()&b.keys() if a[k]!=b[k]}
        report.append(f"| {path} | {len(a)} | {len(b)} | {len(added)} | {len(removed)} | {len(changed)} |")
        if len(removed)>max(3,len(a)*.1):warnings.append(f"{path}: retraits nombreux, vérifier l’export")
        if isinstance(new,list) or path.endswith(("films.json","collections-v2.json")):
            for field in ("html","bio","description","images","image","imageId","creator","year","videoIds","genres","themes","geometry","nature","dateOrigin","alternativeNumber","archiveTitle","natureEspace","natureEspaceId","ensemble","ensembleRank"):
                loss=[k for k in a.keys()&b.keys() if isinstance(a[k],dict) and a[k].get(field) and not b[k].get(field)]
                if loss:warnings.append(f"{path} : {len(loss)} pertes de champ {field} (IDs {', '.join(sorted(loss)[:12])})")
        d=out/path;d.parent.mkdir(parents=True,exist_ok=True);d.write_text(json.dumps(new,ensure_ascii=False,indent=2)+"\n")
    report+=["","### Relations recalculées"]
    for path in ["personnes/relations.json","barthotheque/fiches-liees.json","barthotheque/fiches-liees-v2.json"]:
        a=rows_for(path,json.loads((root/path).read_text()));b=rows_for(path,payload[path])
        def edges(m):return {(k,str(v.get("id")) if isinstance(v,dict) else str(v)) for k,vs in m.items() for v in vs}
        ae,be=edges(a),edges(b)
        report.append(f"- {path} : {len(ae)} → {len(be)} liens (+{len(be-ae)}, −{len(ae-be)}).")
    ap=json.loads((root/"altas-lieux/lieux.json").read_text())
    ae={(x["id"],f["id"]) for x in ap for f in x["fiches"]};be={(x["id"],f["id"]) for x in payload["altas-lieux/lieux.json"] for f in x["fiches"]}
    report.append(f"- Lieux : {len(ae)} → {len(be)} liens (+{len(be-ae)}, −{len(ae-be)}).")
    hierarchy=(root/"fiches/hierarchie.js").read_text()
    vocab=json.loads(hierarchy.split("window.ArchiHierarchy=",1)[1].strip().rstrip(";"))
    for key,k in [("genre","genres"),("theme","themes")]:
        known={x["raw"] for x in vocab[key]["nodes"]}
        used={v for f in payload["fiches/fiches.json"] for v in f[k]}
        unknown=used-known
        report.append(f"- Taxonomie {key} : {len(used)} libellés utilisés, {len(unknown)} absents du vocabulaire local (contrôle requis).")
    space_lines, space_warnings=space_report(payload["altas-lieux/lieux.json"])
    report+=space_lines
    warnings+=space_warnings
    if ensemble_report:report+=ensemble_report
    report+=["","### Nature documentaire"]
    counts=collections.Counter(f["nature"] or "(non renseignée)" for f in payload["fiches/fiches.json"])
    for label,n in sorted(counts.items()):report.append(f"- {label} : {n}")
    if len(counts)==1 and "(non renseignée)" in counts:report.append("- Attention : aucune nature documentaire exportée ; vérifier le concept du champ 1118.")
    report+=["","### Origine de la datation et classement archivistique"]
    fs=payload["fiches/fiches.json"]
    for field in ("dateOrigin","archiveTitle","alternativeNumber"):
        report.append(f"**{field}**")
        for label,n in sorted(collections.Counter(f[field] or "(non renseigné)" for f in fs).items()):
            report.append(f"- {label} : {n}")
    report.append(f"- Fiches datées sans origine : {sum(bool(f['date']) and not f['dateOrigin'] for f in fs)}")
    report.append(f"- Fiches sans date mais avec origine : {sum(not f['date'] and bool(f['dateOrigin']) for f in fs)}")
    report+=["","### Témoins"]
    for path,i in [("altas-lieux/lieux.json","2621"),("personnes/personnes.json","2791"),("barthotheque/films.json","3367")]:
        old=rows_for(path,json.loads((root/path).read_text())); new=rows_for(path,payload[path])
        relevant=["description"] if i=="2621" else ["image"] if i=="2791" else []
        state="absent" if i not in new else "présent"
        diff=", ".join(k for k in relevant if old.get(i,{}).get(k)!=new.get(i,{}).get(k))
        report.append(f"- {i} : {state}"+(f" ; modification : {diff}" if diff else ""))
    report+=["","### Contrôles à examiner",f"- {len(unresolved)} références d’auteur/éditeur hors des personnes publiques (nom non réinjecté)."]
    report += ["- "+w for w in warnings] or ["- Aucune perte de champ détectée."]
    report+=["","Aucun fichier source du dépôt n’a été modifié. Les candidats sont locaux au runner."]
    return "\n".join(report)+"\n"
def main():
    parser=argparse.ArgumentParser();parser.add_argument("--root",type=Path,default=ROOT);parser.add_argument("--output",type=Path,required=True);args=parser.parse_args()
    root=args.root.resolve();out=args.output.resolve()
    if out==root or root in out.parents:raise ValueError("Sortie hors du dépôt obligatoire")
    data={}
    for typ,label in TYPES.items():
        if data:time.sleep(5)
        data[typ]=fetch(typ);print(f"{label} : {len(data[typ])} notices publiques + {len(data[typ].relations)} relations natives publiques, {data[typ].excluded} notices et {data[typ].excluded_relations} relations non publiques écartées, export complet",flush=True)
    archive_ids={archive_id(r) for r in data["102"]}-{""}
    data["aux"]=auxiliary_records(sorted(set(bibliographic_intermediates(data))|archive_ids,key=int))
    payload,unresolved=convert(data)
    ensemble_report=attach_ensembles(data["102"],data["116"],payload["fiches/fiches.json"])
    report=summarize(payload,unresolved,root,out,ensemble_report)
    visibility_report="\n### Visibilité des exports\n" + "\n".join(f"- {TYPES[typ]} : {len(rows)} notices publiques ; {rows.excluded} notices non publiques écartées, {rows.excluded_relations} relations non publiques écartées." for typ,rows in data.items() if typ in TYPES) + "\n"
    report+=visibility_report
    (out/"rapport-sync.md").write_text(report,encoding="utf-8")
    print(report,flush=True)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"],"a",encoding="utf-8") as f:f.write(report)
    # Garde-fou : le nettoyage éditorial a renseigné la quasi-totalité des
    # datations. Une extraction défectueuse ne doit pas écraser ce travail.
    if os.environ.get("PUBLISH","").lower()=="true":
        fs=payload["fiches/fiches.json"]
        dated=[f for f in fs if f["date"]]
        if not any(f["archiveTitle"] for f in fs) or not any(f["nature"] for f in fs) or not any(f["alternativeNumber"] for f in fs):
            raise ValueError("Publication bloquée : un champ archivistique attendu est absent de tout l’export.")
        if dated and sum(bool(f["dateOrigin"]) for f in dated)<.9*len(dated):
            raise ValueError("Publication bloquée : moins de 90 % des fiches datées ont une origine renseignée. Examiner la simulation.")

if __name__=="__main__":main()
