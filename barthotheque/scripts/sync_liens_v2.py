#!/usr/bin/env python3
"""Synchronisation des livres et musiques, indépendante du flux films."""
import argparse
import collections
import json
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
from sync_liens import APP_DIR, fetch_related as fetch_related_strict

def fetch_related(work_id):
    """Accept an empty, structurally valid XML response for V2 only."""
    try:
        return fetch_related_strict(work_id)
    except RuntimeError as error:
        if str(error) == f"film {work_id}: aucun enregistrement retourné, export à vérifier":
            return [], 0
        raise


def synchronize(source, destination, only=None, fetch=fetch_related):
    works = json.loads(source.read_text(encoding='utf-8'))['records']
    ids = [str(w['id']) for w in works]
    if not ids or len(ids) != len(set(ids)) or not all(i.isdigit() for i in ids):
        raise ValueError('Identifiants absents, invalides ou dupliqués')
    counts = collections.Counter(w['type'] for w in works)
    if set(counts) != {'book', 'music'}:
        raise ValueError('Les deux collections livres et musiques sont attendues')
    if only:
        works = [w for w in works if str(w['id']) == only]
        if not works:
            raise ValueError('Œuvre inconnue')
    result = {}
    totals = collections.Counter()
    for work in works:
        wid = str(work['id'])
        rows, total = fetch(wid)
        result[wid] = rows
        totals[work['type']] += len(rows)
        print(f'{work["type"]} | {wid} | {work["title"]} : {len(rows)} fiche(s) type 102 (XML : {total})', flush=True)
    if only:
        return result
    if not all(totals[t] > 0 for t in counts):
        raise RuntimeError('Une collection entière sans fiche : publication annulée par précaution')
    payload = {'source': 'Heurist public XML — linkedto:ID, type 102', 'records': result}
    content = json.dumps(payload, ensure_ascii=False, indent=2) + '\n'
    if not destination.exists() or destination.read_text(encoding='utf-8') != content:
        temp = destination.with_suffix('.json.tmp')
        temp.write_text(content, encoding='utf-8')
        temp.replace(destination)
    print(f'OK — {len(result)} œuvres ; {dict(totals)} ; {sum(totals.values())} associations.', flush=True)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--oeuvre', help='Tester une œuvre sans publier')
    args = parser.parse_args()
    synchronize(APP_DIR / 'collections-v2.json', APP_DIR / 'fiches-liees-v2.json', args.oeuvre)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, ET.ParseError, RuntimeError) as error:
        print(f'ERREUR : {error}', file=sys.stderr)
        sys.exit(1)
