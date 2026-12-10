#!/usr/bin/env python3
"""Synchronise les fiches (type 102) liées aux films depuis l'export XML public Heurist.
Aucun accès en écriture à Heurist. Les fichiers JSON existants sont préservés en cas d'erreur.
"""
import argparse
import datetime as dt
import html
import json
from pathlib import Path
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

BASE = 'https://heurist.huma-num.fr/heurist/export/xml/flathml.php'
DB = 'GrandFichier_RB'
SCRIPT_DIR = Path(__file__).resolve().parent
APP_DIR = SCRIPT_DIR.parent

def tag(element):
    return element.tag.rsplit('}', 1)[-1]

def child(element, key):
    return next((e for e in element if tag(e) == key), None)

def text(element, key):
    found = child(element, key)
    return ''.join(found.itertext()).strip() if found is not None else ''

ALLOWED_MARKUP = {'p', 'em', 'strong', 'b', 'i', 'br', 'ul', 'ol', 'li', 'blockquote', 'sup', 'sub'}

def clean_markup(raw):
    return raw.strip()

def render_xml_markup(node):
    """Extrait les éléments éditoriaux du XML sans exposer de code HTML arbitraire."""
    def walk(el):
        name = tag(el).lower()
        allowed = name in ALLOWED_MARKUP
        out = ('<' + name + '>') if allowed else ''
        out += html.escape(el.text or '', quote=False)
        for nested in el:
            out += walk(nested)
            out += html.escape(nested.tail or '', quote=False)
        if allowed and name != 'br':
            out += '</' + name + '>'
        return out
    return html.escape(node.text or '', quote=False) + ''.join(
        walk(el) + html.escape(el.tail or '', quote=False) for el in node
    )

def fetch_related(film_id, timeout=40):
    query = urllib.parse.urlencode({
        'w': 'a', 'db': DB, 'q': f'linkedto:{film_id}', 'depth': '1'
    })
    request = urllib.request.Request(f'{BASE}?{query}', headers={
        'User-Agent': 'ArchiBarthes-Public-Sync/1.0',
        'Accept': 'application/xml,text/xml;q=0.9,*/*;q=0.5',
    })
    with urllib.request.urlopen(request, timeout=timeout) as response:
        data = response.read(10_000_001)
        content_type = response.headers.get('Content-Type', '')
        if 'xml' not in content_type.lower():
            raise RuntimeError(f'film {film_id}: réponse inattendue {content_type}')
        if len(data) > 10_000_000:
            raise RuntimeError(f'film {film_id}: réponse XML trop volumineuse')
    root = ET.fromstring(data)
    if tag(root) not in ('hml', 'records'):
        raise RuntimeError(f'film {film_id}: racine inattendue {root.tag}')
    records = [el for el in root.iter() if tag(el) == 'record']
    if not records:
        raise RuntimeError(f'film {film_id}: aucun enregistrement retourné, export à vérifier')
    output = []
    seen = set()
    for r in records:
        kind = child(r, 'type')
        if kind is None or kind.attrib.get('id') != '102':
            continue
        rid = text(r, 'id')
        if not rid.isdigit() or rid in seen:
            continue
        seen.add(rid)
        summary = ''
        for field in r.iter():
            if tag(field) != 'detail':
                continue
            concept = field.get('conceptID', '')
            if concept == '2-4' or field.get('id') == '4':
                # XML has nested formatted markup inside detail; ET serializes child tags.
                summary = render_xml_markup(field)
                break
        title = text(r, 'title') or f'Fiche {rid}'
        output.append({
            'id': rid,
            'title': title,
            'summary': clean_markup(summary),
            'url': f'https://heurist.huma-num.fr/heurist/?db={DB}&recID={rid}',
        })
    return output, len(records)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--film', help='Tester un seul film, sans modifier les données publiées')
    parser.add_argument('--output', type=Path, default=APP_DIR / 'fiches-liees.json')
    args = parser.parse_args()
    films = json.loads((APP_DIR / 'films.json').read_text(encoding='utf-8'))['records']
    if args.film:
        films = [f for f in films if str(f['id']) == args.film]
        if not films:
            parser.error('Film inconnu')
    associations = {}
    for film in films:
        fid = str(film['id'])
        rows, total = fetch_related(fid)
        associations[fid] = rows
        print(f'{fid} — {film["title"]} : {len(rows)} fiche(s) type 102 (sur {total} enregistrements XML)')
    if args.film:
        print(json.dumps(associations, ensure_ascii=False, indent=2)[:2500])
        return
    if not any(associations.values()):
        raise RuntimeError('Aucune fiche liée trouvée pour les 10 films ; synchronisation annulée par précaution')
    # Vérification témoin validée par la capture XML du 10/12/2026.
    if not any(r['id'] == '2497' for r in associations.get('3367', [])):
        raise RuntimeError('Fiche témoin 2497 absente du film 3367 : mise à jour annulée')
    payload = {
        'source': 'Heurist public XML — requêtes linkedto:ID, type 102 uniquement',
        'updated_utc': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
        'records': associations,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp = args.output.with_suffix('.json.tmp')
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    tmp.replace(args.output)
    print(f'OK — {sum(map(len, associations.values()))} fiche(s) liées, écrit : {args.output}')

if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, ET.ParseError, RuntimeError) as error:
        print(f'ERREUR : {error}', file=sys.stderr)
        sys.exit(1)
