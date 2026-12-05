"""Marked demo data for دفتري: June–6 November 2026, two income sources (Fajr Group salary, nomu).
Writes seed/all.json (for local tests) and one file per database document (for ArtifactData)."""
import json, random, pathlib, datetime as dt

random.seed(7)
OUT = pathlib.Path(__file__).parent / 'seed'
(OUT / 'months').mkdir(parents=True, exist_ok=True)

RATE = {6: 1430, 7: 1435, 8: 1440, 9: 1455, 10: 1460, 11: 1450}   # IQD per 1 USD in each month
LAST_DAY = {6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 5}            # November runs to yesterday, so today starts empty

months = {}
seq = [0]

def tx(m, day, k, a, time='12:00', **kw):
    if day > LAST_DAY[m]:
        return
    seq[0] += 1
    ym = f'2026-{m:02d}'
    d = f'{ym}-{day:02d}'
    hh, mm = map(int, time.split(':'))
    at = int(dt.datetime(2026, m, day, hh, mm, tzinfo=dt.timezone(dt.timedelta(hours=3))).timestamp() * 1000)
    t = {'k': k, 'a': a, 'c': kw.pop('c', 'IQD'), 'd': d, 't': time, 'at': at}
    if t['c'] == 'USD':
        t['r'] = RATE[m]
    for key, val in kw.items():
        if val is not None:
            t[key] = val
    months.setdefault(ym, {'ym': ym, 'plan': {}, 'tx': {}})['tx'][f'x{seq[0]:04d}'] = t

PLAN = {6: (1500000, 800000), 7: (1500000, 900000), 8: (1500000, 1200000), 9: (1500000, 1000000), 10: (1500000, 1000000), 11: (1500000, 1000000)}
NOMU = {
    6: [(12, 400000, 'دفعة إعلان مطعم'), (24, 250000, 'مونتاج فيديوهات')],
    7: [(9, 500000, 'تصوير منتجات'), (22, 400000, 'دفعة إعلان')],
    8: [(5, 450000, 'حملة رمضان مقدماً'), (16, 500000, 'فيديو موشن'), (27, 400000, 'تصوير فعالية')],
    9: [(11, 350000, 'دفعة أولى مشروع'), (26, 250000, 'مونتاج')],
    10: [(19, 250000, 'دفعة متأخرة من زبون')],
    11: [(4, 300000, 'دفعة إعلان')],
}
GEN = {6: 90000, 7: 120000, 8: 120000, 9: 90000, 10: 60000, 11: 50000}

for m in range(6, 12):
    ym = f'2026-{m:02d}'
    months.setdefault(ym, {'ym': ym, 'plan': {}, 'tx': {}})
    months[ym]['plan'] = {'fajr': PLAN[m][0], 'nomu': PLAN[m][1]}
    # income
    if m == 11:
        tx(m, 1, 'inc', 750000, '10:30', src='fajr', n='نص الراتب')
    else:
        tx(m, 1, 'inc', 1500000, '10:30', src='fajr', n='الراتب')
    # the work جمعية: 250,000 taken from the salary on the 1st (fixed id per month, like the app posts it)
    jd = f'2026-{m:02d}-01'
    months[ym]['tx'][f'jm-work-2026-{m:02d}'] = {'k': 'jam', 'a': 250000, 'c': 'IQD', 'jam': 'work', 'd': jd, 't': '08:00', 'at': int(dt.datetime(2026, m, 1, 8, 0, tzinfo=dt.timezone(dt.timedelta(hours=3))).timestamp() * 1000), 'auto': True}
    for day, amt, note in NOMU[m]:
        tx(m, day, 'inc', amt, '16:00', src='nomu', n=note)
    # bills
    tx(m, 1, 'exp', GEN[m], '18:00', cat='bills-home', n='المولدة', bill='gen')
    tx(m, 9, 'exp', 35000, '19:10', cat='bills-home', n='انترنت البيت', bill='net')
    tx(m, 15, 'exp', 23, '09:00', c='USD', cat='bills-personal', n='اشتراك Adobe', bill='adobe')
    if m in (6, 8, 10):
        tx(m, 18, 'exp', 25000, '11:00', cat='bills-home', n='الكهرباء الوطنية', bill='power')
    tx(m, 3, 'exp', 15000, '13:00', cat='bills-personal', n='رصيد وباقة')
    tx(m, 20, 'exp', 10000, '13:00', cat='bills-personal', n='رصيد')
    tx(m, 2, 'exp', 250000, '20:00', cat='family', n='مصرف للأهل')
    tx(m, 6, 'exp', 100000, '14:00', cat='work', n='إعلانات ممولة لـ nomu')
    tx(m, 11, 'exp', 30000, '14:00', cat='work', n='برامج وبلگنات')
    tx(m, 7, 'exp', random.choice([10000, 15000, 20000]), '21:00', cat='charity', n='صدقة')
    # daily life
    for day in range(1, 31):
        wd = dt.date(2026, m, min(day, 28)).weekday()
        if wd < 6 and random.random() < 0.8:
            tx(m, day, 'exp', random.choice([6000, 7000, 8000, 10000, 12000]), '13:40', cat='daily', n=random.choice(['غداء', 'غداء بالشغل', 'سندويج', 'غداء ويا الشباب']))
        if random.random() < 0.55:
            tx(m, day, 'exp', random.choice([3000, 3500, 4000, 5000]), '09:20', cat='daily', n='قهوة')
        if random.random() < 0.18:
            tx(m, day, 'exp', random.choice([4000, 5000, 6000]), '17:30', cat='daily', n='تكسي')
    for day in (4, 12, 20, 28):
        tx(m, day, 'exp', random.choice([25000, 30000, 35000]), '08:15', cat='car', n='بانزين')
    tx(m, 14, 'exp', 5000, '10:00', cat='car', n='غسل السيارة')
    for day in random.sample(range(2, 29), 6):
        tx(m, day, 'exp', random.choice([25000, 32000, 40000, 48000, 55000]), '19:30', cat='groceries', n=random.choice(['مواد للبيت', 'خضرة وفواكه', 'منظفات', 'سوق']))
    for day in random.sample(range(3, 29), 4):
        tx(m, day, 'exp', random.choice([20000, 25000, 35000, 45000]), '22:00', cat='fun', n=random.choice(['طلعة ويا الشباب', 'سينما', 'كافيه', 'عشاء برا']))

# one-offs that shape the story
tx(6, 21, 'exp', 60000, '18:00', cat='clothes', n='ملابس صيفية')
tx(6, 26, 'exp', 30000, '20:00', cat='occasions', n='هدية')
tx(7, 8, 'exp', 45000, '15:00', cat='work', n='كرت ذاكرة')
tx(7, 17, 'exp', 35000, '12:00', cat='health', n='صيدلية')
tx(8, 10, 'exp', 95000, '18:00', cat='clothes', n='ملابس')
tx(8, 22, 'exp', 250000, '07:00', cat='travel', n='سفرة أربيل')
tx(8, 23, 'exp', 60000, '23:00', cat='fun', n='عشاء بأربيل')
tx(9, 6, 'exp', 180000, '17:00', cat='work', n='هارد خارجي')
tx(9, 19, 'exp', 20000, '12:00', cat='health', n='طبيب')
tx(10, 9, 'exp', 350000, '11:00', cat='car', n='تصليح السيارة (كير)')
tx(10, 16, 'exp', 150000, '21:00', cat='occasions', n='هدية عرس')
tx(10, 21, 'exp', 80000, '18:30', cat='clothes', n='جاكيت')
tx(10, 24, 'exp', 45000, '23:30', cat='fun', n='سهرة')
tx(10, 30, 'exp', 40000, '22:00', cat='fun', n='طلعة')
tx(11, 5, 'exp', 45000, '19:00', cat='clothes', n='قميص وبنطرون')
tx(11, 5, 'exp', 25000, '21:30', cat='fun', n='كافيه')

# savings
tx(6, 2, 'save', 200000, '11:00', jar='emergency', n='أول الشهر')
tx(7, 2, 'save', 100000, '11:00', jar='emergency')
tx(7, 2, 'save', 150, '11:05', c='USD', jar='camera', n='اشتريت دولار')
tx(8, 2, 'save', 300000, '11:00', jar='emergency')
tx(8, 17, 'save', 200, '12:00', c='USD', jar='camera', n='من دفعة nomu')
tx(9, 2, 'save', 100000, '11:00', jar='emergency')
tx(11, 2, 'save', 100, '11:00', c='USD', jar='camera')

# debts: two people owe me, I owe one person, and a laptop on installments
debts = {
    'ahmed': {'person': 'أحمد', 'dir': 'owed', 'amount': 200000, 'due': '2026-11-15', 'created': '2026-09-10', 'note': 'سلفة'},
    'mustafa': {'person': 'مصطفى', 'dir': 'owed', 'amount': 50000, 'due': '', 'created': '2026-10-28'},
    'haider': {'person': 'حيدر', 'dir': 'owe', 'amount': 100000, 'due': '2026-11-30', 'created': '2026-10-15', 'note': 'استلفت بالعجز'},
    'laptop': {'person': 'قسط اللابتوب', 'dir': 'owe', 'amount': 900000, 'monthly': 150000, 'due': '2026-12-01', 'created': '2026-08-01', 'icon': 'laptop'},
}
tx(9, 10, 'lend', 200000, '17:00', debt='ahmed', n='سلفة لأحمد')
tx(10, 20, 'repay', 50000, '18:00', debt='ahmed')
tx(10, 28, 'lend', 50000, '20:00', debt='mustafa')
tx(10, 15, 'borrow', 100000, '13:00', debt='haider')
tx(11, 2, 'repay', 25000, '12:00', debt='haider')
for m in (8, 9, 10, 11):
    tx(m, 1, 'repay', 150000, '12:30', debt='laptop', n='قسط')

cats = {
    'daily': {'name': 'مصاريف يومية', 'icon': 'cup', 'kind': 'want', 'order': 1, 'budget': 250000},
    'bills-personal': {'name': 'فواتير شخصية', 'icon': 'receipt', 'kind': 'need', 'order': 2},
    'bills-home': {'name': 'فواتير البيت', 'icon': 'house-bolt', 'kind': 'need', 'order': 3},
    'car': {'name': 'السيارة', 'icon': 'car', 'kind': 'need', 'order': 4, 'budget': 150000},
    'clothes': {'name': 'ملابس', 'icon': 'shirt', 'kind': 'want', 'order': 5, 'budget': 60000},
    'fun': {'name': 'ترفيه', 'icon': 'ticket', 'kind': 'want', 'order': 6, 'budget': 100000},
    'groceries': {'name': 'مشتريات البيت', 'icon': 'basket', 'kind': 'need', 'order': 7},
    'health': {'name': 'صحة', 'icon': 'pill', 'kind': 'need', 'order': 8},
    'work': {'name': 'شغل ومعدات', 'icon': 'camera', 'kind': 'need', 'order': 9},
    'occasions': {'name': 'مناسبات وهدايا', 'icon': 'gift', 'kind': 'want', 'order': 10},
    'family': {'name': 'العائلة', 'icon': 'people', 'kind': 'need', 'order': 11},
    'travel': {'name': 'سفر', 'icon': 'suitcase', 'kind': 'want', 'order': 12},
    'charity': {'name': 'صدقات', 'icon': 'heart', 'kind': 'need', 'order': 13},
    'other': {'name': 'أخرى', 'icon': 'dots', 'kind': 'want', 'order': 14},
}
profile = {
    'v': 1, 'onboarded': True, 'demo': True,
    'name': '', 'title': 'مؤسس nomu · Fajr Group', 'since': '2026-06-01',
    'savingsTarget': 20, 'budget': 1500000, 'usdPer100': 145000,
    'rateLog': {'2026-06-01': 143000, '2026-07-01': 143500, '2026-08-01': 144000, '2026-09-01': 145500, '2026-10-01': 146000, '2026-11-05': 145000},
    'monthStart': 1, 'digits': 'latn', 'hideOnOpen': False, 'opening': 250000,
    'split': {'needs': 50, 'wants': 30},
    'sources': {
        'fajr': {'name': 'Fajr Group', 'kind': 'salary', 'expected': 1500000, 'day': 1, 'order': 1, 'note': 'الراتب'},
        'nomu': {'name': 'nomu', 'kind': 'business', 'expected': 1000000, 'day': 10, 'order': 2, 'note': 'شركتي'},
    },
    'categories': cats,
    'jars': {
        'emergency': {'name': 'صندوق الطوارئ', 'icon': 'shield', 'cur': 'IQD', 'target': 4500000, 'order': 1},
        'camera': {'name': 'كاميرا جديدة', 'icon': 'camera', 'cur': 'USD', 'target': 1800, 'order': 2, 'deadline': '2027-06'},
    },
    'bills': {
        'gen': {'name': 'المولدة', 'cat': 'bills-home', 'amount': 50000, 'day': 1, 'icon': 'bolt'},
        'net': {'name': 'انترنت البيت', 'cat': 'bills-home', 'amount': 35000, 'day': 9, 'icon': 'wifi'},
        'adobe': {'name': 'اشتراك Adobe', 'cat': 'bills-personal', 'amount': 23, 'cur': 'USD', 'day': 15, 'icon': 'repeat'},
        'power': {'name': 'الكهرباء الوطنية', 'cat': 'bills-home', 'amount': 25000, 'day': 18, 'every': 2, 'icon': 'house-bolt'},
    },
    'jamiyas': {
        'work': {'name': 'جمعية الشغل', 'amount': 250000, 'members': 10, 'start': '2026-06', 'turn': 8, 'src': 'fajr', 'day': 1, 'auto': True,
                 'since': '2026-06', 'paidBefore': 0, 'receivedBefore': False, 'organizer': '', 'order': 1, 'created': '2026-06-01'},
    },
    'alertsSeen': {}, 'advisorNotes': '',
    'notify': {k: True for k in ['income', 'spending', 'budget', 'savings', 'records', 'debts', 'bills', 'jam', 'rate']},
}

(OUT / 'profile.json').write_text(json.dumps(profile, ensure_ascii=False), encoding='utf-8')
(OUT / 'debts.json').write_text(json.dumps({'items': debts}, ensure_ascii=False), encoding='utf-8')
for ym, doc in months.items():
    (OUT / 'months' / f'{ym}.json').write_text(json.dumps(doc, ensure_ascii=False), encoding='utf-8')
(OUT / 'all.json').write_text(json.dumps({'profile': profile, 'months': months, 'debts': debts}, ensure_ascii=False), encoding='utf-8')
for ym, doc in sorted(months.items()):
    txs = doc['tx'].values()
    rate = RATE[int(ym[5:])]
    iqd = lambda t: t['a'] * rate if t['c'] == 'USD' else t['a']
    inc = sum(iqd(t) for t in txs if t['k'] == 'inc'); exp = sum(iqd(t) for t in txs if t['k'] == 'exp')
    sav = sum(iqd(t) for t in txs if t['k'] == 'save')
    print(ym, 'tx', len(doc['tx']), 'inc', inc, 'exp', round(exp), 'save', round(sav), 'net', round(inc - exp - sav), 'bytes', len(json.dumps(doc, ensure_ascii=False).encode()))
