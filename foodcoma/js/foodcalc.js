// 점심 식곤증 예보관 (FoodComa) — 계산 로직
// 100% 기기 안에서 도는 참고용 추정치. 의학적 진단이 아니다.
(function (root) {
  'use strict';

  var CATS = [
    { key: 'all', label: '전체' },
    { key: 'hanguk', label: '한식' },
    { key: 'bunsik', label: '양식·분식' },
    { key: 'light', label: '가벼운' },
    { key: 'travel', label: '여행지' }
  ];

  // base = 재미로 매긴 '탄수·당 부담 점수'(0~100). GI·식사량·포만감을 한 숫자로 뭉친 추정치.
  var MENUS = [
    // 한식 12
    { id: 'kimchi', name: '김치찌개', emoji: '🍲', cat: 'hanguk', base: 56 },
    { id: 'gukbap', name: '국밥', emoji: '🍜', cat: 'hanguk', base: 68 },
    { id: 'jeyuk', name: '제육덮밥', emoji: '🍛', cat: 'hanguk', base: 66 },
    { id: 'bibimbap', name: '비빔밥', emoji: '🍚', cat: 'hanguk', base: 60 },
    { id: 'naengmyeon', name: '냉면', emoji: '🍜', cat: 'hanguk', base: 58 },
    { id: 'samgyeop', name: '삼겹살', emoji: '🥓', cat: 'hanguk', base: 52 },
    { id: 'doenjang', name: '된장찌개', emoji: '🥘', cat: 'hanguk', base: 54 },
    { id: 'galbitang', name: '갈비탕', emoji: '🍖', cat: 'hanguk', base: 54 },
    { id: 'budae', name: '부대찌개', emoji: '🍲', cat: 'hanguk', base: 63 },
    { id: 'kimchibok', name: '김치볶음밥', emoji: '🍳', cat: 'hanguk', base: 68 },
    { id: 'curry', name: '카레라이스', emoji: '🍛', cat: 'hanguk', base: 70 },
    { id: 'bibimguksu', name: '비빔국수', emoji: '🍝', cat: 'hanguk', base: 64 },

    // 양식·분식·일식 11
    { id: 'donkatsu', name: '돈까스', emoji: '🍱', cat: 'bunsik', base: 72 },
    { id: 'jjajang', name: '짜장면', emoji: '🍜', cat: 'bunsik', base: 76 },
    { id: 'jjamppong', name: '짬뽕', emoji: '🦑', cat: 'bunsik', base: 55 },
    { id: 'tteokbokki', name: '떡볶이', emoji: '🌶️', cat: 'bunsik', base: 78 },
    { id: 'gimbap', name: '김밥', emoji: '🍙', cat: 'bunsik', base: 58 },
    { id: 'creampasta', name: '크림 파스타', emoji: '🍝', cat: 'bunsik', base: 66 },
    { id: 'burger', name: '버거', emoji: '🍔', cat: 'bunsik', base: 64 },
    { id: 'udon', name: '우동', emoji: '🍜', cat: 'bunsik', base: 62 },
    { id: 'sushi', name: '초밥', emoji: '🍣', cat: 'bunsik', base: 48 },
    { id: 'ramyeon', name: '라면', emoji: '🍜', cat: 'bunsik', base: 68 },
    { id: 'omurice', name: '오므라이스', emoji: '🍳', cat: 'bunsik', base: 70 },

    // 가벼운 식사 7
    { id: 'salad', name: '샐러드', emoji: '🥗', cat: 'light', base: 14 },
    { id: 'poke', name: '포케', emoji: '🥙', cat: 'light', base: 24 },
    { id: 'chickenbox', name: '닭가슴살 도시락', emoji: '🍗', cat: 'light', base: 26 },
    { id: 'brownrice', name: '현미밥 정식', emoji: '🍚', cat: 'light', base: 38 },
    { id: 'sandwich', name: '샌드위치', emoji: '🥪', cat: 'light', base: 44 },
    { id: 'yogurt', name: '요거트볼', emoji: '🥣', cat: 'light', base: 20 },
    { id: 'tofu', name: '두부·계란찜', emoji: '🥚', cat: 'light', base: 18 },

    // 여행지 인기 메뉴 5
    { id: 'pho', name: '쌀국수', emoji: '🍜', cat: 'travel', base: 52 },
    { id: 'banhmi', name: '반미', emoji: '🥖', cat: 'travel', base: 58 },
    { id: 'buncha', name: '분짜', emoji: '🥢', cat: 'travel', base: 48 },
    { id: 'padthai', name: '팟타이', emoji: '🍤', cat: 'travel', base: 62 },
    { id: 'maratang', name: '마라탕', emoji: '🥘', cat: 'travel', base: 60 }
  ];

  var PORTIONS = [
    { key: 'small', label: '적게', mult: 0.78 },
    { key: 'normal', label: '보통', mult: 1.0 },
    { key: 'large', label: '곱빼기', mult: 1.28 }
  ];

  var DRINKS = [
    { key: 'none', label: '없음', name: '없음', mod: 0 },
    { key: 'americano', label: '아아', name: '아아', mod: -3 },
    { key: 'sweet', label: '달달한 라떼·에이드', name: '달달한 라떼·에이드', mod: 13 }
  ];

  var DEFAULT_MENU = 'donkatsu';
  var DEFAULT_PORTION = 'normal';
  var DEFAULT_DRINK = 'none';
  var DEFAULT_TIME = 12 * 60 + 30; // 12:30 프리셋

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(n) { return Number(n).toLocaleString('ko-KR'); }

  function menuById(id) {
    for (var i = 0; i < MENUS.length; i++) if (MENUS[i].id === id) return MENUS[i];
    return null;
  }
  function portionByKey(key) {
    for (var i = 0; i < PORTIONS.length; i++) if (PORTIONS[i].key === key) return PORTIONS[i];
    return PORTIONS[1];
  }
  function drinkByKey(key) {
    for (var i = 0; i < DRINKS.length; i++) if (DRINKS[i].key === key) return DRINKS[i];
    return DRINKS[0];
  }
  function catLabel(key) {
    for (var i = 0; i < CATS.length; i++) if (CATS[i].key === key) return CATS[i].label;
    return '';
  }

  function clock(mins) {
    var m = ((Math.round(mins) % 1440) + 1440) % 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }

  // "오후 2시 14분"
  function korean12(mins) {
    var m = ((Math.round(mins) % 1440) + 1440) % 1440;
    var h = Math.floor(m / 60), mm = m % 60;
    var ampm = h < 12 ? '오전' : '오후';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return ampm + ' ' + h12 + '시 ' + mm + '분';
  }

  function offsetLabel(mins) {
    var h = Math.floor(mins / 60), m = mins % 60;
    if (h > 0) return h + '시간' + (m > 0 ? ' ' + m + '분' : '');
    return m + '분';
  }

  function gradeFor(load) {
    if (load >= 65) {
      return { key: 'shutdown', label: '셧다운 확정', sub: '눈꺼풀 셧다운 확정',
        line: '눈꺼풀 셧다운 확정 — 점심이 오후를 먹었어요.' };
    }
    if (load >= 50) {
      return { key: 'warn', label: '경보', sub: '집중력 흔들림 경보',
        line: '집중력 흔들림 경보 — 모니터가 흐려지기 시작해요.' };
    }
    if (load >= 30) {
      return { key: 'watch', label: '주의보', sub: '하품 주의',
        line: '하품 주의 — 조금만 방심하면 가렵고 졸려요.' };
    }
    return { key: 'safe', label: '안전', sub: '눈꺼풀 정상 가동',
      line: '눈꺼풀 정상 가동 — 오후가 멀쩡해요.' };
  }

  function spikeStatus(p) {
    if (p >= 75) return '매우 높음';
    if (p >= 55) return '높음';
    if (p >= 30) return '보통';
    return '낮음';
  }

  // 졸음 곡선: 식사 완료(t=0) → 240분 뒤까지. 정점은 offset, 폭은 강도에 비례.
  function sleepAt(t, load, peakMin) {
    var w = 34 + load * 0.18;
    var d = (t - peakMin) / w;
    return load * Math.exp(-0.5 * d * d);
  }

  function buildCurve(load, peakMin) {
    var pts = [];
    for (var t = 0; t <= 240; t += 4) {
      pts.push({ t: t, v: clamp(Math.round(sleepAt(t, load, peakMin)), 0, 100) });
    }
    return pts;
  }

  function reasonFor(menu, portion, drink, load, offsetStr, gradeKey) {
    var head = menu.name + ' ' + portion.label + (drink.key === 'none' ? '' : ' + ' + drink.name);
    if (gradeKey === 'shutdown') {
      return head + ' — 탄수·당 부담 ' + load + '점. 식후 ' + offsetStr + ' 뒤에 눈꺼풀이 내려앉아요.';
    }
    if (gradeKey === 'warn') {
      return head + ' — 탄수·당 부담 ' + load + '점. 식후 ' + offsetStr + '쯤 집중력이 흔들려요.';
    }
    if (gradeKey === 'watch') {
      return head + ' — 탄수 부담 ' + load + '점. 식후 ' + offsetStr + '쯤 하품이 나와요.';
    }
    return head + ' — 탄수 부담 ' + load + '점. 졸음 없이 오후를 보낼 수 있어요.';
  }

  function defenseLine(load, walkLoad, g, gw) {
    if (g.key === 'safe') {
      return '이미 가벼운 점심 — 10분 걸으면 강도 ' + load + ' → ' + walkLoad + '점.';
    }
    if (gw.key !== g.key) {
      return '식후 10분 걷기 → 졸음 강도 ' + load + ' → ' + walkLoad + '점 · ‘' + gw.label + '’ 단계로 완화';
    }
    return '식후 10분 걷기 → 졸음 강도 ' + load + ' → ' + walkLoad + '점 · 그래도 ‘' + gw.label + '’ (급하면 낮잠 15분)';
  }

  // 지금이 점심 직후면 지금 시각(5분 단위 내림), 아니면 12:30 프리셋
  function defaultMealMinutes(now) {
    var d = now || new Date();
    var m = d.getHours() * 60 + d.getMinutes();
    if (m >= 10 * 60 && m <= 16 * 60 + 59) return Math.floor(m / 5) * 5;
    return DEFAULT_TIME;
  }

  function compute(input) {
    input = input || {};
    var menu = menuById(input.menuId) || menuById(DEFAULT_MENU);
    var portion = portionByKey(input.portionKey || DEFAULT_PORTION);
    var drink = drinkByKey(input.drinkKey || DEFAULT_DRINK);
    var mealMinutes = (typeof input.mealMinutes === 'number' && !isNaN(input.mealMinutes))
      ? ((Math.round(input.mealMinutes) % 1440) + 1440) % 1440
      : DEFAULT_TIME;

    var raw = menu.base * portion.mult + drink.mod;
    var load = clamp(Math.round(raw), 0, 100);
    var offset = Math.round(38 + load * 0.92);          // 72점 → 104분 (12:30 → 14:14)
    var peakMinutes = (mealMinutes + offset) % 1440;
    var spike = clamp(Math.round(10 + load * 0.97), 0, 100);
    var walkLoad = clamp(Math.round(load * 0.78), 0, 100);

    var g = gradeFor(load);
    var gw = gradeFor(walkLoad);
    var offsetStr = offsetLabel(offset);

    return {
      menuId: menu.id, menuName: menu.name, menuEmoji: menu.emoji, menuCat: menu.cat,
      portionKey: portion.key, portionLabel: portion.label,
      drinkKey: drink.key, drinkLabel: drink.label, drinkName: drink.name,
      mealMinutes: mealMinutes,
      mealClock: clock(mealMinutes),
      mealLabel: korean12(mealMinutes),
      load: load,
      offset: offset,
      offsetLabel: offsetStr,
      peakMinutes: peakMinutes,
      peakClock: clock(peakMinutes),
      peakLabel: korean12(peakMinutes),
      spike: spike,
      spikeLabel: spikeStatus(spike),
      walkLoad: walkLoad,
      walkDelta: load - walkLoad,
      gradeKey: g.key, gradeLabel: g.label, gradeSub: g.sub, gradeLine: g.line,
      walkGradeKey: gw.key, walkGradeLabel: gw.label,
      reason: reasonFor(menu, portion, drink, load, offsetStr, g.key),
      defenseLine: defenseLine(load, walkLoad, g, gw),
      curve: buildCurve(load, offset),
      walkCurve: buildCurve(walkLoad, offset)
    };
  }

  root.FoodComaCalc = {
    CATS: CATS,
    MENUS: MENUS,
    PORTIONS: PORTIONS,
    DRINKS: DRINKS,
    DEFAULT_MENU: DEFAULT_MENU,
    DEFAULT_PORTION: DEFAULT_PORTION,
    DEFAULT_DRINK: DEFAULT_DRINK,
    DEFAULT_TIME: DEFAULT_TIME,
    clamp: clamp,
    pad2: pad2,
    fmt: fmt,
    menuById: menuById,
    portionByKey: portionByKey,
    drinkByKey: drinkByKey,
    catLabel: catLabel,
    clock: clock,
    korean12: korean12,
    offsetLabel: offsetLabel,
    gradeFor: gradeFor,
    spikeStatus: spikeStatus,
    defaultMealMinutes: defaultMealMinutes,
    compute: compute
  };
})(typeof window !== 'undefined' ? window : globalThis);
