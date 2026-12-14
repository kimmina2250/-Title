import json, io
import numpy as np
import openpyxl
book = None

def emit(x):
    return json.dumps(x, ensure_ascii=False, allow_nan=False)

def initialize(raw):
    global book, codes, names, L, M, V, sheets, valid, ad, am, v
    wb = openpyxl.load_workbook(io.BytesIO(bytes(raw)), read_only=True, data_only=True)
    book = {s: list(wb[s].values) for s in wb.sheetnames}
    wb.close()
    sheets = list(book)
    base = book['국산투입계수(Ad)']
    codes = [str(c) for c in base[4][2:] if c is not None and str(c).isdigit() and int(str(c)) < 9000]
    if len(codes) != 380 or len(set(codes)) != len(codes):
        raise ValueError('이 버전은 첨부된 2023년 380부문 워크북 구조만 지원합니다.')
    nm = {str(r[0]): str(r[1]) for r in base[6:]}
    names = [nm[c] for c in codes]
    def matrix(s):
        rows = book[s]
        ri = {str(r[0]): i for i,r in enumerate(rows) if r}
        ci = {str(c): i for i,c in enumerate(rows[4])}
        a = np.array([[rows[ri[c]][ci[k]] for k in codes] for c in codes], dtype=float)
        if not np.isfinite(a).all(): raise ValueError(s + ': 비수치 또는 결측 데이터')
        return a
    L = matrix('생산유발계수'); M = matrix('수입유발계수'); V = matrix('부가가치유발계수')
    ad = matrix('국산투입계수(Ad)'); am = matrix('수입투입계수(Am)')
    rows=book['총투입계수(A)']; ci={str(c):i for i,c in enumerate(rows[4])}
    vr=next(r for r in rows if str(r[0])=='9690')
    v=np.array([vr[ci[c]] for c in codes],dtype=float)
    residuals = {'생산':float(np.max(np.abs((np.eye(len(codes))-ad)@L-np.eye(len(codes))))),
                 '수입':float(np.max(np.abs(am@L-M))),
                 '부가가치':float(np.max(np.abs(v[:,None]*L-V)))}
    valid = max(residuals.values()) < 1e-8
    if not valid: raise ValueError('계수 검증 실패: '+str(residuals))
    return emit({'sectors':[{'code':c,'name':n} for c,n in zip(codes,names)],
                 'sheets':sheets,'residuals':residuals})

def explore(sheet, rowcode):
    rows=book[sheet]
    choices=[{'code':str(r[0]),'name':str(r[1])} for r in rows[6:] if len(r)>1 and r[0] is not None and r[1] is not None]
    chosen=next((r for r in rows[6:] if str(r[0])==rowcode),None)
    if chosen is None: chosen=next(r for r in rows[6:] if r[0] is not None and r[1] is not None)
    cells=[]
    for i in range(2,len(rows[4])):
        if rows[4][i] is None: continue
        val=chosen[i] if i<len(chosen) else None
        if isinstance(val,(float,int)): val=float(val)
        elif val is not None: val=str(val)
        cells.append({'code':str(rows[4][i]),'name':str(rows[5][i] or ''),'value':val})
    return emit({'rows':choices,'selected':str(chosen[0]),'name':str(chosen[1]),
                 'unit':str(rows[3][0] or '係数').replace('係数','계수 / 비율: 행·열 명칭 확인'), 'cells':cells})

def simulate(payload):
    if not valid: raise ValueError('검증된 데이터가 없습니다.')
    shocks=json.loads(payload); f=np.zeros(len(codes))
    for s in shocks:
        a=float(s['amount'])
        if not np.isfinite(a) or a<0: raise ValueError('수요 증가액은 유한한 0 이상의 수여야 합니다.')
        f[codes.index(s['code'])]+=a
    if not f.sum()>0: raise ValueError('한 산업 이상의 양의 수요 증가액을 입력하세요.')
    x=L@f; m=M@f; v=V@f
    result=[{'code':c,'name':n,'production':float(a),'imports':float(b),'valueAdded':float(d)}
            for c,n,a,b,d in zip(codes,names,x,m,v)]
    result.sort(key=lambda r:r['production'],reverse=True)
    return emit({'demand':float(f.sum()),'production':float(x.sum()),'imports':float(m.sum()),
                 'valueAdded':float(v.sum()),'multiplier':float(x.sum()/f.sum()),'rows':result})


def supply_analysis(payload):
    q = json.loads(payload)
    k = codes.index(q['code'])
    mode = q['mode']
    if mode == 'chain':
        amount = float(q['amount'])
        if not np.isfinite(amount) or amount <= 0:
            raise ValueError('0보다 큰 수요 증가액을 입력하세요.')
        first = np.zeros(len(codes)); first[k] = 1
        direct = ad[:, k] * amount
        total = (L[:, k] - first) * amount
        indirect = total - direct
        ids = [j for j in range(len(codes)) if not q['exclude'] or j != k]
        def ranks(values):
            order = sorted(ids, key=lambda j: (-round(float(values[j]/amount), 12), codes[j]))
            out = {}; prev = None
            for pos, j in enumerate(order, 1):
                val = round(float(values[j]/amount), 12)
                if val != prev: rank = pos
                out[j] = rank; prev = val
            return out
        dr, tr = ranks(direct), ranks(total)
        sort = q['sort']
        ids.sort(key=lambda j: ((tr[j] if sort == 'overall' else dr[j] if sort == 'direct' else tr[j]-dr[j]), tr[j], codes[j]))
        return emit([[codes[j],names[j],float(direct[j]),float(indirect[j]),float(total[j]),dr[j],tr[j],dr[j]-tr[j]] for j in ids])
    if mode not in ('buy','sell'):
        raise ValueError('알 수 없는 분석 모드입니다.')
    def trade(sheet):
        r = book[sheet]
        cols = {str(x): i for i,x in enumerate(r[4])}
        rows = {str(x[0]): x for x in r if x}
        if mode == 'buy': return [float(rows[c][cols[codes[k]]] or 0) for c in codes]
        return [float(rows[codes[k]][cols[c]] or 0) for c in codes]
    if q['unit'] == 'ratio':
        d,m = (ad[:,k]*100,am[:,k]*100) if mode == 'buy' else (ad[k,:]*100,am[k,:]*100)
    else:
        d = trade('A표_국산거래표(생산자)'); m = trade('A표_수입거래표(생산자)')
    out = [[c,n,float(d[j]),float(m[j]),float(d[j]+m[j])] for j,(c,n) in enumerate(zip(codes,names))]
    out.sort(key=lambda row: (-row[4],row[0]))
    actual = book['A표_총거래표(생산자)']
    col = next(i for i,x in enumerate(actual[4]) if str(x)==codes[k])
    added = next(row[col] for row in actual if row and str(row[0])=='9690')
    return emit({'rows':out,'valueAdded':float(added)})
