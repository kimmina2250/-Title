'use strict';
(() => {
  const supply = $('supply-form'), mix = $('mix-form');
  let ready = false, sv = 0, mv = 0;
  const number = id => $(id).valueAsNumber;
  const display = v => typeof v === 'number' ? fmt(Math.abs(v) < 0.00000001 ? 0 : v) : v;
  function clear(id) { $(id).replaceChildren(); }
  function rows(id, title, headings, data) {
    const box = $(id); compareTable(box,title,headings,data.map(r=>r.map(display)));
    box.lastElementChild.classList.add('scroll');
  }
  function filter(search, select, preferred) {
    const current = preferred ?? $(select).value;
    const q = $(search).value.trim().toLowerCase();
    const found = sectors.filter(s => (s.code+' '+s.name).toLowerCase().includes(q));
    options($(select), found);
    if (found.some(s=>s.code===current)) $(select).value=current;
  }
  function supplyDirty() {
    sv++; clear('supply-out');
    const chain = $('supply-mode').value === 'chain';
    $('supply-unit-label').hidden=chain; $('supply-chain-controls').hidden=!chain;
    $('supply-amount').disabled=!chain;
    $('supply-msg').textContent=ready?'조건을 정한 뒤 공급망 보기를 누르세요.':'먼저 기본부문을 불러오세요.';
  }
  function mixDirty() {
    mv++; clear('mix-out');
    const amount=number('mix-amount')*Number($('mix-unit').value), p=number('mix-share');
    $('mix-preview').textContent=Number.isFinite(amount)&&Number.isFinite(p)&&p>=0&&p<=100 ? `현재 배분: A ${display(100-p)}% (${display(amount*(1-p/100))}백만원) · B ${display(p)}% (${display(amount*p/100)}백만원)` : '';
    $('mix-msg').textContent=ready?'조건을 정한 뒤 배분 효과 비교를 누르세요.':'먼저 기본부문을 불러오세요.';
  }
  window.extraAnalysisReady = flag => {
    ready=flag;
    if (ready) {
      filter('supply-search','supply-sector','3102');
      filter('mix-search-a','mix-a','4011'); filter('mix-search-b','mix-b','4012');
    }
    $('supply-go').disabled=!ready; $('mix-go').disabled=!ready;
    supplyDirty(); mixDirty();
  };
  $('supply-search').addEventListener('input',()=>filter('supply-search','supply-sector'));
  for (const side of ['a','b']) $('mix-search-'+side).addEventListener('input',()=>filter('mix-search-'+side,'mix-'+side));
  $('mix-slider').addEventListener('input',()=>{$('mix-share').value=$('mix-slider').value;});
  $('mix-share').addEventListener('input',()=>{if(Number.isFinite(number('mix-share'))) $('mix-slider').value=$('mix-share').value;});
  supply.addEventListener('input',supplyDirty); mix.addEventListener('input',mixDirty);
  supply.onsubmit=async e=>{
    e.preventDefault(); if(!ready)return;
    const version=++sv, mode=$('supply-mode').value, code=$('supply-sector').value;
    const unit=$('supply-unit').value, amount=number('supply-amount');
    clear('supply-out'); $('supply-msg').textContent='계산 중…';
    try {
      const data=await call('supply',{mode, code, unit, amount, exclude:$('supply-exclude').checked, sort:$('supply-sort').value});
      if(version!==sv)return;
      const name=sectors.find(x=>x.code===code).name;
      if(mode==='chain') {
        rows('supply-out',`${name} · 국내 최종수요 ${display(amount)}백만원 증가`,['코드','산업','직접 (백만원)','간접 (백만원)','합계 (백만원)','직접 순위','합계 순위','오른 순위'],data);
        $('supply-msg').textContent='최초 수요 충족분을 뺀 국내 생산효과입니다. 순위 상승은 양수, 하락은 음수입니다. 공급 봉쇄 가능성이나 가격 변화를 뜻하지 않습니다.';
      } else {
        const label=unit==='money'?'2023년 거래액 · 백만원':'구매 산업 생산 100원당 · 원';
        rows('supply-out',`${name} · ${mode==='buy'?'구매 품목':'중간재로 쓰는 산업'} · ${label}`,['코드',mode==='buy'?'투입 품목':'사용 산업','국산','수입','합계'],data.rows);
        $('supply-out').prepend(text('p',`${name}의 2023년 부가가치계: ${display(data.valueAdded)}백만원 (기준연도 원표 수치)`));
        $('supply-msg').textContent='380개 상품·산업 간 중간거래입니다. 가계 소비·수출 등 최종수요는 포함하지 않습니다.';
      }
    } catch(err) {if(version===sv)$('supply-msg').textContent='조회 실패: '+err.message;}
  };
  mix.onsubmit=async e=>{
    e.preventDefault(); if(!ready)return;
    const a=$('mix-a').value,b=$('mix-b').value,total=number('mix-amount')*Number($('mix-unit').value);
    const p=number('mix-share'),base=number('mix-base'), version=++mv;
    clear('mix-out');
    if(!a||!b||a===b||!Number.isFinite(total)||total<=0||![p,base].every(x=>Number.isFinite(x)&&x>=0&&x<=100)) {
      $('mix-msg').textContent='서로 다른 두 산업과 0보다 큰 총액, 0~100% 비중을 입력하세요.';return;
    }
    const input=share=>[{code:a,amount:total*(1-share/100)},{code:b,amount:total*(share/100)}];
    $('mix-msg').textContent='계산 중…';
    try {
      const [x,y]=await Promise.all([call('simulate',input(base)),call('simulate',input(p))]);
      if(version!==mv)return;
      const labels=['지표',`기준안 (B ${base}%)`,`변경안 (B ${p}%)`,'변경 − 기준'];
      rows('mix-out',`전체 파급효과 · 총액 ${display(total)}백만원 고정`,labels,[['생산유발액','production'],['수입유발액','imports'],['부가가치유발액','valueAdded']].map(([label,k])=>[label,x[k],y[k],y[k]-x[k]]));
      const before=new Map(x.rows.map(r=>[r.code,r.production]));
      const delta=y.rows.map(r=>[r.code+' '+r.name,before.get(r.code),r.production,r.production-before.get(r.code)]).sort((u,v)=>Math.abs(v[3])-Math.abs(u[3]));
      rows('mix-out','산업별 생산유발액 변화 · 절댓값 내림차순 · 백만원',labels,delta);
      $('mix-msg').textContent='비교 완료. 수입은 수입 완제품 구매액이 아니라 생산 과정에서 유발된 수입투입액입니다.';
    } catch(err) {if(version===mv)$('mix-msg').textContent='비교 실패: '+err.message;}
  };
  window.extraAnalysisReady(false);
})();
