"""Re-run with python external861.py alongside the private comparison inputs.
Only the derived report is written to the private verification directory.
"""
from collections import Counter
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from statistics import mean, median
import json
import re

ROOT = Path(__file__).resolve().parents[3]
DEST = ROOT / 'r86/verification/r86.2/external-reference.json'
DIRECTION = {'Undervalued', 'Overvalued'}
PRICE_OK = {'match', 'match_at_cents', 'half_cent_tie'}
CENT = D('.01')


def load(path):
    return json.loads((ROOT / path).read_text(), parse_float=D, parse_int=D)


def keyed(values, key):
    index = {r[key]: r for r in values}
    if len(index) != len(values):
        raise ValueError(f'Duplicate {key} in input')
    return index


def footnte():
    result = {}
    for n, line in enumerate((ROOT/'extraft86.txt').read_text().splitlines(),1):
        if not line.strip() or line.startswith('#'):
            continue
        ticker, *raw = line.split()
        if len(raw) != 5:
            raise ValueError(f'Invalid comparison row {n}')
        values = tuple(None if v in ('-', '—', 'N/A') else D(v.replace(',', '')) for v in raw)
        if any(x is not None and (not x.is_finite() or (x <= 0 and i != 1)) for i,x in enumerate(values)):
            raise ValueError(f'Invalid value for {ticker}')
        if ticker in result and result[ticker] != values:
            raise ValueError(f'Conflicting comparison rows for {ticker}')
        result[ticker] = values
    return result


def rounded(v, digits=6):
    return None if v is None else float(round(v,digits))


def diff(v,w):
    return None if v is None or w is None else v-w


def status(v,w,unit=CENT):
    if v is None or w is None:
        return 'unavailable'
    if v.quantize(unit,rounding=ROUND_HALF_UP)==w.quantize(unit,rounding=ROUND_HALF_UP):
        return 'match'
    if abs(v-w)==unit/2:
        return 'half_cent_tie' if unit==CENT else 'rounding_tie'
    return 'mismatch'


def band(v,price):
    if v is None or price is None:
        return None
    ratio = v / price
    return 'Undervalued' if ratio>D('1.1') else 'Overvalued' if ratio<D('.9') else 'Near fair value'


def opposite(v,w):
    if v not in DIRECTION or w is None:
        return None
    return w in DIRECTION and v!=w


def base(r):
    cases = r['atlas']['cases']
    return cases[1] if cases else None


def compare(t,x,before,g,y,ft):
    day,close=x['last'],x['close']
    if any(r['close']!=close or r['last']!=day or r['atlas']['price']!=close or r['atlas']['priceDate']!=day for r in [x,before]):
        raise ValueError(f'Atlas session mismatch {t}')
    if g['auditClose']!=close or g['auditDate']!=day:
        raise ValueError(f'Google session mismatch {t}')
    if y and y['pairedClose']!=close:
        raise ValueError(f'Yahoo session mismatch {t}')
    google = g['googleDate']==day and g['googlePrice'] is not None
    yahoo = y.get('yahooDate')==day and y.get('yahooPrice') is not None
    source = 'Google Finance' if google else 'Yahoo Finance' if yahoo else None
    quote = g['googlePrice'] if google else y['yahooPrice'] if yahoo else None
    s = g['status'] if google else y['status'] if yahoo else 'unavailable'
    if s in ('match_at_cents','match'):
        s='match'
    if s=='difference':
        s='mismatch'
    if quote is not None and (abs(quote-close)<=D('.005')) != (s in PRICE_OK):
        raise ValueError(f'Inconsistent source status {t}')
    if google and yahoo and abs(g['googlePrice']-y['yahooPrice'])>D('.005'):
        raise ValueError(f'Disagreeing same-day cross-checks {t}')
    f_price,f_eps,f_fair,f_target,f_pe = ft.get(t,[None]*5)
    f_status = status(f_price, close)
    aligned = f_status in PRICE_OK
    a = x.get('trailingEps') or {}
    eps = a.get('value') if a.get('currency')=='USD' else None
    m = x.get('closeMultiples') or {}
    if m and (m['date']!=day or m['close']!=close):
        raise ValueError(f'Ratio session mismatch {t}')
    pe = m.get('ntm')
    analyst = x.get('analyst') or {}
    target = analyst.get('target')
    f_band = band(f_fair,f_price) if aligned else None
    current, prior = base(x), base(before)
    def gap(v):
        return abs(v-f_fair)*100/f_fair if aligned and f_fair and v else None
    new_gap,old_gap = gap(current),gap(prior)
    def symmetric(v):
        return 200*abs(v-f_fair)/(v+f_fair) if f_fair and aligned and v else None
    def per_close(v):
        return 100*abs(v-f_fair)/close if f_fair and aligned and v else None
    current_status, old_status = x['atlas']['status'],before['atlas']['status']
    return {
        'close':rounded(close), 'closeSource':source, 'closeStatus':s,
        'closeDeltaUsd':rounded(diff(quote,close)),
        'googleDate':g['googleDate'], 'googleStatus':g['status'],
        'yahooDate':y.get('yahooDate'), 'yahooStatus':y.get('status'),
        'closeEvidence':g['evidence'] if google else y['evidence'] if yahoo else None,
        'footnteObserved':t in ft, 'footnteClose':rounded(f_price), 'footnteCloseStatus':f_status,
        'eps':rounded(eps),'epsPeriodEnd':a.get('periodEnd'), 'epsProviderStatus':a.get('status'),
        'footnteEps':rounded(f_eps),'epsDiff':rounded(diff(eps,f_eps)), 'epsStatus':status(eps,f_eps),
        'forwardPE':rounded(pe), 'footnteForwardPE':rounded(f_pe),
        'forwardPEDiff':rounded(diff(pe,f_pe)) if aligned else None,
        'forwardPEStatus':status(pe,f_pe,D('.1')) if aligned else 'unavailable',
        'analystTarget':rounded(target), 'analystAsOf':(analyst.get('asOf') or '')[:10] or None,
        'footnteTarget':rounded(f_target),'targetDiff':rounded(diff(target,f_target)), 'targetStatus':status(target,f_target),
        'atlasBase':rounded(current), 'priorBase':rounded(prior), 'footnteFair':rounded(f_fair),
        'atlasStatus':current_status, 'priorStatus':old_status, 'footnteBand':f_band,
        'opposite':opposite(current_status,f_band), 'priorOpposite':opposite(old_status,f_band),
        'gapOverClosePct':rounded(per_close(current)), 'priorGapOverClosePct':rounded(per_close(prior)),
        'symmetricGapPct':rounded(symmetric(current)), 'priorSymmetricGapPct':rounded(symmetric(prior)),
        'gapPct':rounded(new_gap), 'priorGapPct':rounded(old_gap), 'gapChangePct':rounded(diff(new_gap,old_gap))
    }


def summary(rows):
    values=list(rows.values())
    def counts(key):
        return dict(sorted(Counter((r[key] or 'unavailable') for r in values).items()))
    def error(key):
        gaps=[abs(r[key]) for r in values if r[key] is not None]
        return {'pairs':len(gaps),'medianAbs':rounded(median(gaps)) if gaps else None,
                'meanAbs':rounded(mean(gaps)) if gaps else None, 'maxAbs':max(gaps,default=None)}
    def disagreements(key):
        both=[r[key] for r in values if r[key] is not None]
        return {'eligible':len(both),'opposite':sum(both)}
    paired=[r for r in values if r['gapChangePct'] is not None]
    def overall(data):
        return {'pairs':len(data),
                'beforeMedianPct':rounded(median(r['priorGapPct'] for r in data)) if data else None,
                'afterMedianPct':rounded(median(r['gapPct'] for r in data)) if data else None,
                'beforeMeanPct':rounded(mean(r['priorGapPct'] for r in data)) if data else None,
                'afterMeanPct':rounded(mean(r['gapPct'] for r in data)) if data else None,
                'closer':sum(r['gapChangePct']<0 for r in data),
                'farther':sum(r['gapChangePct']>0 for r in data),
                'unchanged':sum(r['gapChangePct']==0 for r in data)}
    def median_shift(key,prior_key):
        return {'before':rounded(median(r[prior_key] for r in paired)) if paired else None,
                'after':rounded(median(r[key] for r in paired)) if paired else None}
    return {
        'tickers':len(rows),'closeSource':counts('closeSource'),'closeStatus':counts('closeStatus'),
        'closeExact':sum(r['closeDeltaUsd']==0 for r in values),
        'footnteRows':sum(r['footnteObserved'] for r in values),
        'footnteFairAvailable':sum(r['footnteFair'] is not None for r in values),
        'footnteCloseStatus':counts('footnteCloseStatus'),
        'epsStatus':counts('epsStatus'),'epsError':error('epsDiff'),
        'forwardPEStatus':counts('forwardPEStatus'),'forwardPEError':error('forwardPEDiff'),
        'targetStatus':counts('targetStatus'),'targetError':error('targetDiff'),
        'opposite':disagreements('opposite'),'priorOpposite':disagreements('priorOpposite'),
        'pairedDistance':overall(paired),
        'medianGapOverClosePct':median_shift('gapOverClosePct','priorGapOverClosePct'),
        'medianSymmetricGapPct':median_shift('symmetricGapPct','priorSymmetricGapPct'),
        'epsWithinOneCent':sum(r['epsDiff'] is not None and abs(r['epsDiff'])<=.01 for r in values),
        'forwardPEWithinOneTenth':sum(r['forwardPEDiff'] is not None and abs(r['forwardPEDiff'])<=.1 for r in values),
        'changedDistance':overall([r for r in paired if r['gapChangePct']!=0]),
        'oppositeBothEligible':sum(r['opposite'] is not None and r['priorOpposite'] is not None for r in values),
        'oppositeBecameNonDirectional':sum(r['priorOpposite'] is True and r['opposite'] is None for r in values)
    }


def basis_comparison(audit,ft):
    fields = ('eodhd', 'sentisense', 'fourQuarterSum')
    pairs=[]
    for ticker,row in audit.items():
        eps = row.get('trailingEps') or {}
        if ticker in ft and ft[ticker][1] is not None and eps.get('currency')=='USD' and all(
            eps.get(key) is not None for key in fields):
            pairs.append((eps,ft[ticker][1]))
    result={'pairs':len(pairs)}
    for key in fields:
        gaps=[abs(eps[key]-other) for eps,other in pairs]
        result[key]={
            'matchRoundedCents':sum(status(eps[key],other)=='match' for eps,other in pairs),
            'withinOneCent':sum(gap<=CENT for gap in gaps),
            'medianAbs':rounded(median(gaps)) if gaps else None,
            'meanAbs':rounded(mean(gaps)) if gaps else None
        }
    return result


def main():
    audit = load('audit86/audit-live250.json')
    prior = load('prior86/audit-live250.json')
    if audit['errors'] or prior['errors'] or audit['now']!=prior['now']:
        raise ValueError('Replay exports have errors or different clocks')
    old = keyed(prior['audit'],'symbol')
    current = keyed(audit['audit'],'symbol')
    google = keyed(load('google86.json')['rows'],'ticker')
    yahoo = keyed(load('yahoo861.json')['rows'],'ticker')
    ft=footnte()
    if not (len(current)==250 and current.keys()==old.keys()==google.keys() and yahoo.keys()<=current.keys() and ft.keys()<=current.keys()):
        raise ValueError('Ticker universe mismatch')
    sessions={r['last'] for r in current.values()}
    if len(sessions)!=1:
        raise ValueError('Audit sessions differ')
    rows={t:compare(t,current[t],old[t],google[t],yahoo.get(t,{}),ft) for t in sorted(current)}
    notes=[
        'Public search excerpts only. Prefer the dated Google Finance close on the audit session, otherwise the dated Yahoo Finance header or historical Close. Yahoo controls do not add tickers. Older Google dates remain separate. Exclude inferred prices. For quote headers omitting the year, December 2026 follows from context.',
        'closeDeltaUsd is external minus EODHD. Close status retains the quote checks’ cent-rounding policy and flagged half-cent ties. BNY comes from a historical row with uncertain finality. SAP and CBOE had conflicting Yahoo historical excerpts despite matching dated headers. USAR had a conflict on the prior day.',
        'Footnte observations are transcribed displayed figures. A matching price does not establish a matching observation time, fiscal period, dilution policy or analyst universe. Footnte quote timestamps and model assumptions are absent from the comparison input. Footnte is excluded from the direct public close counts.',
        'Financial differences are AURYN minus Footnte. Compare selected trailing earnings in USD to two decimals and settled-close adjusted next-12-month P/E to one. The external forward horizon is unconfirmed. Targets are analyst means, independent of both fair value models. No missing field is imputed.',
        'Only price-aligned pairs within half a cent qualify for forward P/E and valuation comparisons. footnteBand applies the same ±10% rule to Footnte fair value versus its displayed price. It is a derived comparison band. opposite requires an directional Atlas label and an opposing derived band. Null indicates an absent pair or non-directional Atlas status.',
        'gapPct = 100 × |Atlas base − Footnte fair| / Footnte fair, including sensitivity cases where a numeric base exists. Paired comparisons use identical tickers in both replays. Negative gapChangePct means closer. Distances do not measure predictive accuracy. A switch to High sensitivity changes directional eligibility without changing a base.',
        'Small comparison denominators can distort relative means. gapOverClosePct uses the settled share price as denominator. symmetricGapPct uses the mean of the two estimates and ranges from 0 to 200%. Both summaries report matched-pair medians.',
        'The EPS basis comparison uses the same tickers with all three inputs present. A simple sum of reported quarterly EPS can differ from reconciled trailing EPS because of rounding, changes in diluted shares and annual adjustments. Similarity to an external display does not establish the exact method it uses.',
        'FDX has $18.32 EODHD diluted EPS for the period ending Aug 31. SentiSense marks its Sep 30 trailing window unavailable (NO_TTM_WINDOW). Its four displayed quarters add to $16.26, as shown by Footnte, but their sum alone cannot establish a full trailing year.',
        'MU has $110.92 in annual-reconciled diluted EPS from SentiSense versus $110.80 summed across its four reported quarters. Footnte shows $110.81. These are different calculation bases. The numerical difference does not explain the full fair value divergence.',
        'No external values entered Atlas or Pace. These checks compare displayed figures, not investment outcomes.'
    ]
    report={'asOf':audit['now'],'session':sessions.pop(),'summary':summary(rows),'method':notes,'rows':rows}
    report['summary']['epsBasis']=basis_comparison(current,ft)
    tmp=DEST.with_suffix('.json.tmp')
    payload=json.dumps(report,indent=2,ensure_ascii=False,allow_nan=False)
    tmp.write_text(re.sub(r'(?<=\d)e-0(?=\d[,\n])','e-',payload)+'\n')
    tmp.replace(DEST)
    print(json.dumps(report['summary'],indent=2))


if __name__=='__main__':
    main()
