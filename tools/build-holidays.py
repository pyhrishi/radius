#!/usr/bin/env python3
"""Builds data/holidays/<country>.json: public holidays by date for the coming years, moving festivals included.

    pip install holidays
    python3 tools/build-holidays.py            # this year and the next five

Dates come from the open-source `holidays` library (MIT). National holidays only, except India, where the list below picks the
days that really fill roads and sights, with extra ones for Karnataka and Maharashtra. Eid and other moon-sighted days can
shift by a day, so they are marked. Run it again once a year.
"""
import datetime, json, os, re, sys
import holidays

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'data', 'holidays')
START = datetime.date.today().year
YEARS = range(START, START + 6)
MOON = re.compile(r"\b(eid|id-ul|bakrid|ramadan|muharram|ashura|mawlid|milad|prophet|islamic new year|hajj|arafat|isra)\b", re.I)

# India: library name (matched at the start of a part) -> what the app calls it
INDIA = [("New Year's Day",) * 2, ('Makar Sankranti', 'Makar Sankranti and Pongal'), ('Republic Day',) * 2, ('Maha Shivaratri',) * 2, ('Holi', 'Holi'),
         ('Ugadi', 'Ugadi and Gudi Padwa'), ('Id-ul-Fitr', 'Eid al-Fitr'), ('Ram Navami',) * 2, ('Good Friday',) * 2, ('Dr. B. R. Ambedkar', 'Ambedkar Jayanti'),
         ('Buddha Purnima',) * 2, ('Id-ul-Zuha', 'Bakrid (Eid al-Adha)'), ('Muharram',) * 2, ('Independence Day',) * 2, ('Raksha Bandhan',) * 2,
         ('Janmashtami', 'Janmashtami'), ('Ganesh Chaturthi', 'Ganesh Chaturthi'), ('Milad-un-Nabi', 'Milad-un-Nabi'), ('Onam',) * 2, ("Mahatma Gandhi", 'Gandhi Jayanti'),
         ('Dussehra (Mahanavami)', 'Maha Navami'), ('Dussehra', 'Dussehra'), ('Diwali (Deepavali)', 'Diwali'), ('Naraka Chaturdashi', 'Diwali weekend'),
         ('Govardhan Puja', 'Diwali (Bali Pratipada)'), ('Bhai Duj', 'Bhai Dooj'), ("Guru Nanak", 'Guru Nanak Jayanti'), ('Christmas Eve',) * 2, ('Christmas',) * 2]
STATE = {'KA': [('Karnataka Rajyotsava', 'Kannada Rajyotsava')], 'MH': [('Chhatrapati Shivaji', 'Shivaji Jayanti'), ('Maharashtra Day',) * 2]}


def pick(cal, table):
    """[[MM-DD, name]] for the days whose parts match the table; on a shared day the first match in table order leads."""
    rows = []
    for day, name in sorted(cal.items()):
        parts, hits = [x.strip() for x in name.split(';')], []
        for i, (start, label) in enumerate(table):
            for x in parts:
                exact = start in ('Holi', 'Christmas', 'Dussehra')
                if x == start if exact else x.startswith(start):
                    hits.append((i, label, bool(MOON.search(label) or MOON.search(x))))
        if hits:
            seen = []
            for _, label, moon in sorted(hits):
                if label.split(' ')[0] not in [s[0].split(' ')[0] for s in seen]:   # "Diwali" and "Diwali weekend" on one day is just Diwali
                    seen.append((label, moon))
            rows.append([day.strftime('%m-%d'), ' and '.join(s[0] for s in seen[:2])] + ([1] if all(s[1] for s in seen[:2]) else []))
    return rows


def india():
    cats = holidays.India.supported_categories
    out = {'y': {}, 's': {'ka': {}, 'mh': {}}}
    for y in YEARS:
        base = pick(holidays.India(years=y, categories=cats), INDIA)
        base += [['05-01', 'May Day']] if not any(r[0] == '05-01' for r in base) else []
        base.append(['12-31', "New Year's Eve"])
        # the day before Diwali only when it is a day of its own
        out['y'][str(y)] = sorted(base)
        for st, table in STATE.items():
            out['s'][st.lower()][str(y)] = pick(holidays.India(years=y, subdiv=st, categories=cats), table)
        # the last day of Ganesh Chaturthi: the immersion processions, biggest in Mumbai and Pune
        ka = holidays.India(years=y, subdiv='KA', categories=cats)
        out['s']['mh'][str(y)] = sorted(out['s']['mh'][str(y)] + [[d.strftime('%m-%d'), 'Ganesh Visarjan'] for d, n in ka.items() if 'Anant Chaturdashi' in n])
    return out


def country(code):
    out = {'y': {}}
    cls = holidays.country_holidays
    # Easter Monday and the August bank holiday differ in Scotland, so the UK list leaves them out; England's has them
    sub = {'GB': 'ENG'}.get(code)
    for y in YEARS:
        try:
            cal = cls(code, subdiv=sub, years=y, language='en_US')
        except Exception:
            cal = cls(code, subdiv=sub, years=y)
        rows = []
        for day, name in sorted(cal.items()):
            name = re.sub(r'\s*\(estimated\)', '', name, flags=re.I)
            name = re.sub(r'\s*\((observed|in lieu|observed, estimated|estimated, observed)\)', ' (day off)', name, flags=re.I)
            name = re.sub(r'(Day off|Substitute Holiday)( \(substituted from [^)]*\))?', 'Public holiday', name)
            if code != 'US':
                name = name.replace('Labor', 'Labour')
            parts = [x.strip() for x in name.split(';')]
            label = ' and '.join(dict.fromkeys(parts[:2]))
            rows.append([day.strftime('%m-%d'), label[:70]] + ([1] if MOON.search(label) else []))
        out['y'][str(y)] = rows
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        os.remove(os.path.join(OUT, f))
    known = {c for c in holidays.list_supported_countries(include_aliases=False) if len(c) == 2}
    done = []
    for code in sorted(known):
        data = india() if code == 'IN' else country(code)
        if not any(data['y'].values()):
            continue
        with open(os.path.join(OUT, code.lower() + '.json'), 'w', encoding='utf-8') as fh:
            json.dump(data, fh, ensure_ascii=False, separators=(',', ':'))
        done.append(code.lower())
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f'{len(done)} countries, {YEARS[0]} to {YEARS[-1]}, {size // 1024} KB in all, holidays {holidays.__version__}')


if __name__ == '__main__':
    sys.exit(main())
