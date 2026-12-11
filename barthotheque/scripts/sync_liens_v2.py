#!/usr/bin/env python3
"""Synchronisation des livres et musiques, indépendante du flux films."""
import argparse
import collections
import json
from pathlib import Path
import sys
import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.error import HTTPError
import xml.etree.ElementTree as ET
from sync_liens import APP_DIR, fetch_related as fetch_related_strict

REQUEST_INTERVAL = 5
MAX_ATTEMPTS = 5


def retry_delay(error, attempt):
    delay = 60 * (2 ** attempt)
    raw = error.headers.get('Retry-After') if error.headers else None
    if raw:
        try:
            seconds = float(raw)
        except ValueError:
            try:
                seconds = (parsedate_to_datetime(raw) - datetime.now(timezone.utc)).total_seconds()
            except (ValueError, TypeError, OverflowError):
                seconds = 0
        delay = max(delay, seconds)
    return delay


def fetch_related(work_id):
    """Pace requests and respect server throttling; accept valid empty XML."""
    time.sleep(REQUEST_INTERVAL)
    for attempt in range(MAX_ATTEMPTS):
        try:
            return fetch_related_strict(work_id)
        except HTTPError as error:
            if error.code != 429 or attempt == MAX_ATTEMPTS - 1:
                raise
            delay = retry_delay(error, attempt)
            if delay > 900:
                raise RuntimeError(f'{work_id}: Retry-After trop long ({delay:.0f}s) ; synchronisation reportée') from error
            print(f'{work_id}: HTTP 429 ; pause de {delay:.0f}s avant nouvelle tentative', flush=True)
            time.sleep(delay)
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
