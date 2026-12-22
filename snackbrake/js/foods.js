/* 야식 브레이크 (SnackBrake) — 한국인 인기 야식 로컬 DB (120종) + 키워드 추정 fallback
 * 외부 API 0 · 로그인 0 · 전부 브라우저에 내장. 칼로리(kcal)는 1인분/1개 기준, 소화시간(시간)은 보수적 추정치.
 */
(function (root) {
  'use strict';

  var FOODS = [
    // ---- 치킨·튀김 (12) ----
    { name: '치킨 반마리', kcal: 920, digest: 4.5, cat: '치킨·튀김', kw: ['후라이드', '프라이드', '치킨'] },
    { name: '치킨 한마리', kcal: 1750, digest: 5.5, cat: '치킨·튀김', kw: ['후라이드', '치킨'] },
    { name: '양념치킨 반마리', kcal: 980, digest: 4.6, cat: '치킨·튀김', kw: ['양념', '치킨'] },
    { name: '간장치킨 반마리', kcal: 930, digest: 4.5, cat: '치킨·튀김', kw: ['간장', '치킨'] },
    { name: '닭강정 1컵', kcal: 480, digest: 3.0, cat: '치킨·튀김', kw: ['닭강정', '치킨'] },
    { name: '돈까스 1인분', kcal: 760, digest: 4.2, cat: '치킨·튀김', kw: ['까스', '돈가스'] },
    { name: '치즈돈까스 1인분', kcal: 850, digest: 4.4, cat: '치킨·튀김', kw: ['까스', '치즈'] },
    { name: '탕수육 1인분', kcal: 780, digest: 4.0, cat: '치킨·튀김', kw: ['탕수육'] },
    { name: '감자튀김 L', kcal: 520, digest: 3.2, cat: '치킨·튀김', kw: ['감자', '튀김', '포테이토'] },
    { name: '핫도그 1개', kcal: 420, digest: 2.9, cat: '치킨·튀김', kw: ['핫도그'] },
    { name: '치킨텐더 4개', kcal: 360, digest: 2.8, cat: '치킨·튀김', kw: ['텐더', '치킨'] },
    { name: '새우튀김 4개', kcal: 300, digest: 2.5, cat: '치킨·튀김', kw: ['새우', '튀김'] },

    // ---- 면·라면 (22) ----
    { name: '봉지라면 1개', kcal: 500, digest: 3.0, cat: '면·라면', kw: ['라면', '인스턴트'] },
    { name: '컵라면 1개', kcal: 480, digest: 3.0, cat: '면·라면', kw: ['라면', '편의점'] },
    { name: '짜파게티 1개', kcal: 610, digest: 3.4, cat: '면·라면', kw: ['짜장', '라면'] },
    { name: '불닭볶음면 1개', kcal: 530, digest: 3.2, cat: '면·라면', kw: ['불닭', '매운', '라면'] },
    { name: '우동 1그릇', kcal: 450, digest: 3.0, cat: '면·라면', kw: ['우동'] },
    { name: '잔치국수 1그릇', kcal: 420, digest: 2.8, cat: '면·라면', kw: ['국수'] },
    { name: '비빔국수 1그릇', kcal: 520, digest: 3.1, cat: '면·라면', kw: ['국수', '비빔'] },
    { name: '짜장면 1그릇', kcal: 720, digest: 3.8, cat: '면·라면', kw: ['짜장'] },
    { name: '짬뽕 1그릇', kcal: 690, digest: 3.8, cat: '면·라면', kw: ['짬뽕'] },
    { name: '파스타 1접시', kcal: 650, digest: 3.4, cat: '면·라면', kw: ['파스타', '스파게티'] },
    { name: '로제파스타 1접시', kcal: 780, digest: 3.7, cat: '면·라면', kw: ['파스타', '로제'] },
    { name: '크림파스타 1접시', kcal: 820, digest: 3.8, cat: '면·라면', kw: ['파스타', '크림'] },
    { name: '쫄면 1그릇', kcal: 520, digest: 3.1, cat: '면·라면', kw: ['쫄면'] },
    { name: '냉면 1그릇', kcal: 480, digest: 3.0, cat: '면·라면', kw: ['냉면'] },
    { name: '막국수 1그릇', kcal: 520, digest: 3.1, cat: '면·라면', kw: ['국수'] },
    { name: '칼국수 1그릇', kcal: 500, digest: 3.1, cat: '면·라면', kw: ['국수'] },
    { name: '쌀국수 1그릇', kcal: 480, digest: 2.9, cat: '면·라면', kw: ['국수', '쌀국수'] },
    { name: '마라탕 1인분', kcal: 780, digest: 4.0, cat: '면·라면', kw: ['마라', '탕'] },
    { name: '마라샹궈 1인분', kcal: 820, digest: 4.2, cat: '면·라면', kw: ['마라'] },
    { name: '라면밥 1세트', kcal: 800, digest: 3.8, cat: '면·라면', kw: ['라면', '밥'] },
    { name: '떡라면 1그릇', kcal: 600, digest: 3.3, cat: '면·라면', kw: ['라면', '떡'] },
    { name: '짜파게티+계란 1그릇', kcal: 700, digest: 3.6, cat: '면·라면', kw: ['짜장', '라면', '계란'] },

    // ---- 국·탕·찌개 (13) ----
    { name: '김치찌개 1인분', kcal: 480, digest: 3.2, cat: '국·탕·찌개', kw: ['찌개', '김치'] },
    { name: '된장찌개 1인분', kcal: 400, digest: 3.0, cat: '국·탕·찌개', kw: ['찌개'] },
    { name: '부대찌개 1인분', kcal: 620, digest: 3.6, cat: '국·탕·찌개', kw: ['찌개'] },
    { name: '육개장 1인분', kcal: 480, digest: 3.3, cat: '국·탕·찌개', kw: ['국', '육개장'] },
    { name: '감자탕 1인분', kcal: 780, digest: 4.2, cat: '국·탕·찌개', kw: ['탕'] },
    { name: '돼지국밥 1그릇', kcal: 620, digest: 3.6, cat: '국·탕·찌개', kw: ['국밥'] },
    { name: '설렁탕 1그릇', kcal: 520, digest: 3.4, cat: '국·탕·찌개', kw: ['탕'] },
    { name: '삼계탕 1마리', kcal: 900, digest: 4.5, cat: '국·탕·찌개', kw: ['탕', '닭'] },
    { name: '닭도리탕 1인분', kcal: 720, digest: 4.0, cat: '국·탕·찌개', kw: ['탕', '닭'] },
    { name: '찜닭 1인분', kcal: 780, digest: 4.1, cat: '국·탕·찌개', kw: ['찜', '닭'] },
    { name: '아구찜 1인분', kcal: 560, digest: 3.6, cat: '국·탕·찌개', kw: ['찜'] },
    { name: '떡만둣국 1그릇', kcal: 520, digest: 3.2, cat: '국·탕·찌개', kw: ['만두', '국'] },
    { name: '어묵탕 1인분', kcal: 320, digest: 2.4, cat: '국·탕·찌개', kw: ['어묵', '탕'] },

    // ---- 밥·덮밥 (11) ----
    { name: '김밥 1줄', kcal: 480, digest: 2.9, cat: '밥·덮밥', kw: ['김밥'] },
    { name: '참치김밥 1줄', kcal: 560, digest: 3.1, cat: '밥·덮밥', kw: ['김밥'] },
    { name: '삼각김밥 1개', kcal: 200, digest: 2.2, cat: '밥·덮밥', kw: ['김밥', '편의점'] },
    { name: '컵밥 1개', kcal: 420, digest: 2.9, cat: '밥·덮밥', kw: ['밥', '편의점'] },
    { name: '제육덮밥 1그릇', kcal: 680, digest: 3.6, cat: '밥·덮밥', kw: ['덮밥'] },
    { name: '불고기덮밥 1그릇', kcal: 650, digest: 3.5, cat: '밥·덮밥', kw: ['덮밥'] },
    { name: '오므라이스 1접시', kcal: 680, digest: 3.6, cat: '밥·덮밥', kw: ['밥'] },
    { name: '김치볶음밥 1그릇', kcal: 580, digest: 3.3, cat: '밥·덮밥', kw: ['볶음밥'] },
    { name: '비빔밥 1그릇', kcal: 560, digest: 3.2, cat: '밥·덮밥', kw: ['밥'] },
    { name: '카레라이스 1그릇', kcal: 650, digest: 3.5, cat: '밥·덮밥', kw: ['카레', '밥'] },
    { name: '편의점 도시락 1개', kcal: 680, digest: 3.5, cat: '밥·덮밥', kw: ['편의점', '도시락'] },

    // ---- 고기·구이 (15) ----
    { name: '삼겹살 1인분', kcal: 640, digest: 4.0, cat: '고기·구이', kw: ['고기', '구이'] },
    { name: '목살 1인분', kcal: 560, digest: 3.8, cat: '고기·구이', kw: ['고기', '구이'] },
    { name: '족발 1인분', kcal: 720, digest: 4.2, cat: '고기·구이', kw: ['족발'] },
    { name: '불족발 1인분', kcal: 760, digest: 4.3, cat: '고기·구이', kw: ['족발', '매운'] },
    { name: '보쌈 1인분', kcal: 680, digest: 4.1, cat: '고기·구이', kw: ['보쌈'] },
    { name: '곱창 1인분', kcal: 780, digest: 4.4, cat: '고기·구이', kw: ['곱창', '구이'] },
    { name: '막창 1인분', kcal: 760, digest: 4.3, cat: '고기·구이', kw: ['막창', '구이'] },
    { name: '닭발 1인분', kcal: 520, digest: 3.5, cat: '고기·구이', kw: ['닭발'] },
    { name: '불닭발 1인분', kcal: 560, digest: 3.6, cat: '고기·구이', kw: ['닭발', '매운'] },
    { name: '육회 1인분', kcal: 380, digest: 2.8, cat: '고기·구이', kw: ['육회'] },
    { name: '소고기구이 1인분', kcal: 620, digest: 4.0, cat: '고기·구이', kw: ['고기', '구이'] },
    { name: '양갈비 1인분', kcal: 680, digest: 4.2, cat: '고기·구이', kw: ['양고기', '구이'] },
    { name: '닭갈비 1인분', kcal: 620, digest: 3.8, cat: '고기·구이', kw: ['닭', '구이'] },
    { name: '스테이크 1인분', kcal: 600, digest: 4.0, cat: '고기·구이', kw: ['고기'] },
    { name: '편의점 닭가슴살 1팩', kcal: 120, digest: 1.6, cat: '고기·구이', kw: ['편의점', '닭가슴살'] },

    // ---- 빵·피자·버거 (13) ----
    { name: '피자 2조각', kcal: 620, digest: 3.5, cat: '빵·피자·버거', kw: ['피자'] },
    { name: '피자 한판', kcal: 1600, digest: 5.0, cat: '빵·피자·버거', kw: ['피자'] },
    { name: '빅맥 1개', kcal: 580, digest: 3.4, cat: '빵·피자·버거', kw: ['버거', '맥도날드'] },
    { name: '불고기버거 1개', kcal: 480, digest: 3.1, cat: '빵·피자·버거', kw: ['버거'] },
    { name: '치즈버거 1개', kcal: 420, digest: 3.0, cat: '빵·피자·버거', kw: ['버거'] },
    { name: '새우버거 1개', kcal: 400, digest: 2.9, cat: '빵·피자·버거', kw: ['버거'] },
    { name: '치킨버거 1개', kcal: 520, digest: 3.2, cat: '빵·피자·버거', kw: ['버거'] },
    { name: '샌드위치 1개', kcal: 380, digest: 2.6, cat: '빵·피자·버거', kw: ['빵', '편의점'] },
    { name: '크루아상 1개', kcal: 280, digest: 2.2, cat: '빵·피자·버거', kw: ['빵'] },
    { name: '도넛 1개', kcal: 320, digest: 2.4, cat: '빵·피자·버거', kw: ['빵', '디저트'] },
    { name: '케이크 1조각', kcal: 380, digest: 2.5, cat: '빵·피자·버거', kw: ['케이크', '디저트'] },
    { name: '와플 1개', kcal: 350, digest: 2.4, cat: '빵·피자·버거', kw: ['와플', '디저트'] },
    { name: '베이글 1개', kcal: 280, digest: 2.3, cat: '빵·피자·버거', kw: ['빵'] },

    // ---- 떡·분식 (6) ----
    { name: '떡볶이 1인분', kcal: 680, digest: 3.5, cat: '떡·분식', kw: ['떡볶이', '분식'] },
    { name: '로제떡볶이 1인분', kcal: 760, digest: 3.7, cat: '떡·분식', kw: ['떡볶이', '로제'] },
    { name: '치즈떡볶이 1인분', kcal: 780, digest: 3.8, cat: '떡·분식', kw: ['떡볶이', '치즈'] },
    { name: '라볶이 1인분', kcal: 720, digest: 3.6, cat: '떡·분식', kw: ['떡볶이', '라면'] },
    { name: '순대 1인분', kcal: 480, digest: 3.3, cat: '떡·분식', kw: ['순대', '분식'] },
    { name: '어묵 2꼬치', kcal: 180, digest: 1.8, cat: '떡·분식', kw: ['어묵', '분식'] },

    // ---- 회·초밥 (6) ----
    { name: '초밥 8피스', kcal: 480, digest: 2.8, cat: '회·초밥', kw: ['초밥', '스시'] },
    { name: '초밥 10피스', kcal: 600, digest: 3.0, cat: '회·초밥', kw: ['초밥', '스시'] },
    { name: '연어초밥 5피스', kcal: 320, digest: 2.5, cat: '회·초밥', kw: ['초밥', '연어'] },
    { name: '사시미 1인분', kcal: 360, digest: 2.6, cat: '회·초밥', kw: ['회', '사시미'] },
    { name: '조개구이 1인분', kcal: 320, digest: 2.8, cat: '회·초밥', kw: ['조개', '구이'] },
    { name: '새우장 1인분', kcal: 220, digest: 2.2, cat: '회·초밥', kw: ['새우'] },

    // ---- 디저트·과자 (11) ----
    { name: '아이스크림 1통', kcal: 460, digest: 2.0, cat: '디저트·과자', kw: ['아이스크림', '디저트'] },
    { name: '탕후루 1개', kcal: 260, digest: 1.8, cat: '디저트·과자', kw: ['탕후루', '디저트'] },
    { name: '빙수 1그릇', kcal: 480, digest: 2.4, cat: '디저트·과자', kw: ['빙수', '디저트'] },
    { name: '마카롱 1개', kcal: 110, digest: 1.5, cat: '디저트·과자', kw: ['마카롱', '디저트'] },
    { name: '젤리 1봉', kcal: 150, digest: 1.2, cat: '디저트·과자', kw: ['젤리'] },
    { name: '감자칩 1봉', kcal: 340, digest: 2.2, cat: '디저트·과자', kw: ['과자', '스낵'] },
    { name: '초콜릿 1개', kcal: 180, digest: 1.6, cat: '디저트·과자', kw: ['초콜릿'] },
    { name: '쿠키 2개', kcal: 220, digest: 1.8, cat: '디저트·과자', kw: ['쿠키'] },
    { name: '호떡 1개', kcal: 230, digest: 2.0, cat: '디저트·과자', kw: ['호떡'] },
    { name: '붕어빵 2개', kcal: 260, digest: 2.0, cat: '디저트·과자', kw: ['붕어빵'] },
    { name: '편의점 아이스크림 1개', kcal: 250, digest: 1.8, cat: '디저트·과자', kw: ['편의점', '아이스크림'] },

    // ---- 술 (11) ----
    { name: '맥주 1캔(500ml)', kcal: 210, digest: 1.6, cat: '술', kw: ['맥주', '술'] },
    { name: '맥주 1병(330ml)', kcal: 140, digest: 1.4, cat: '술', kw: ['맥주', '술'] },
    { name: '소주 1병', kcal: 350, digest: 2.0, cat: '술', kw: ['소주', '술'] },
    { name: '하이볼 1잔', kcal: 180, digest: 1.4, cat: '술', kw: ['하이볼', '술'] },
    { name: '막걸리 1사발', kcal: 250, digest: 1.8, cat: '술', kw: ['막걸리', '술'] },
    { name: '와인 1잔', kcal: 120, digest: 1.2, cat: '술', kw: ['와인', '술'] },
    { name: '위스키 1잔', kcal: 105, digest: 1.2, cat: '술', kw: ['위스키', '술'] },
    { name: '칵테일 1잔', kcal: 200, digest: 1.4, cat: '술', kw: ['칵테일', '술'] },
    { name: '청하 1병', kcal: 300, digest: 1.8, cat: '술', kw: ['청하', '술'] },
    { name: '사케 1잔', kcal: 130, digest: 1.2, cat: '술', kw: ['사케', '술'] },
    { name: '편의점 맥주 1캔', kcal: 210, digest: 1.6, cat: '술', kw: ['편의점', '맥주', '술'] }
  ];

  // ---- 검색에 없을 때 키워드/카테고리 추정 (음식명에 포함된 키워드 순서대로 매칭) ----
  var FALLBACK_RULES = [
    { cat: '치킨·튀김', kcal: 820, digest: 4.3, kw: ['치킨', '튀김', '까스', '돈가스', '후라이드', '너겟', '탕수육', '핫도그', '텐더', '윙', '스트립', '닭'] },
    { cat: '면·라면', kcal: 520, digest: 3.2, kw: ['라면', '국수', '파스타', '스파게티', '우동', '쫄면', '냉면', '짬뽕', '짜장', '마라', '면'] },
    { cat: '디저트·과자', kcal: 400, digest: 2.0, kw: ['탕후루', '아이스크림', '빙수', '마카롱', '젤리', '초콜릿', '쿠키', '와플', '도넛', '호떡', '붕어빵', '과자', '스낵', '디저트', '라떼', '케이크'] },
    { cat: '빵·피자·버거', kcal: 620, digest: 3.5, kw: ['빵', '피자', '버거', '샌드위치', '베이글', '크루아상', '토스트', '브런치'] },
    { cat: '떡·분식', kcal: 620, digest: 3.5, kw: ['떡볶이', '떡', '분식', '순대', '어묵', '라볶이', '핫바', '김말이'] },
    { cat: '회·초밥', kcal: 480, digest: 2.8, kw: ['초밥', '사시미', '회', '해산물', '조개', '새우', '연어', '참치', '오징어', '문어', '굴'] },
    { cat: '고기·구이', kcal: 850, digest: 4.5, kw: ['족발', '보쌈', '삼겹', '곱창', '막창', '닭발', '육회', '갈비', '스테이크', '오리', '닭갈비', '바비큐', '훈제', '폭립', '차돌', '고기', '구이'] },
    { cat: '국·탕·찌개', kcal: 560, digest: 3.5, kw: ['탕', '찌개', '국밥', '국', '찜', '전골', '만두국', '해장국', '육개장', '도가니'] },
    { cat: '밥·덮밥', kcal: 620, digest: 3.3, kw: ['밥', '김밥', '도시락', '죽', '리조또', '필라프'] },
    { cat: '술', kcal: 280, digest: 1.6, kw: ['술', '맥주', '소주', '하이볼', '막걸리', '와인', '위스키', '칵테일', '청하', '사케', '보드카', '진토닉'] }
  ];

  var DEFAULT_ESTIMATE = { cat: '기타 야식', kcal: 500, digest: 3.0 };

  function norm(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, '').trim();
  }

  /** 이름·키워드·카테고리 부분일치 검색 → 점수순 최대 limit개 */
  function search(query, limit) {
    var q = norm(query);
    if (!q) return [];
    limit = limit || 8;
    var scored = [];
    for (var i = 0; i < FOODS.length; i++) {
      var f = FOODS[i];
      var n = norm(f.name);
      var score = 0;
      if (n === q) score = 100;
      else if (n.indexOf(q) === 0) score = 90;
      else if (n.indexOf(q) !== -1) score = 80;
      if (score === 0) {
        for (var k = 0; k < f.kw.length; k++) {
          var kw = norm(f.kw[k]);
          if (kw === q) { score = Math.max(score, 70); break; }
          if (kw.indexOf(q) === 0) score = Math.max(score, 60);
          else if (kw.indexOf(q) !== -1) score = Math.max(score, 50);
        }
      }
      if (score === 0 && norm(f.cat).indexOf(q) !== -1) score = 40;
      if (score > 0) scored.push({ food: f, score: score, idx: i });
    }
    scored.sort(function (a, b) { return b.score - a.score || a.idx - b.idx; });
    return scored.slice(0, limit).map(function (s) { return s.food; });
  }

  function exact(query) {
    var q = norm(query);
    for (var i = 0; i < FOODS.length; i++) {
      if (norm(FOODS[i].name) === q) return FOODS[i];
    }
    return null;
  }

  /** 검색 결과에 없는 음식 → 카테고리/키워드로 대략 kcal·소화시간 추정 (항상 estimated: true) */
  function estimate(name) {
    var raw = String(name || '').trim() || '야식';
    var n = norm(raw);
    for (var r = 0; r < FALLBACK_RULES.length; r++) {
      var rule = FALLBACK_RULES[r];
      for (var k = 0; k < rule.kw.length; k++) {
        if (n.indexOf(norm(rule.kw[k])) !== -1) {
          return { name: raw, kcal: rule.kcal, digest: rule.digest, cat: rule.cat, matched: rule.kw[k], estimated: true };
        }
      }
    }
    return { name: raw, kcal: DEFAULT_ESTIMATE.kcal, digest: DEFAULT_ESTIMATE.digest, cat: DEFAULT_ESTIMATE.cat, matched: '', estimated: true };
  }

  root.SnackBrakeFoods = {
    FOODS: FOODS,
    FALLBACK_RULES: FALLBACK_RULES,
    DEFAULT_ESTIMATE: DEFAULT_ESTIMATE,
    search: search,
    exact: exact,
    estimate: estimate,
    norm: norm
  };
})(typeof window !== 'undefined' ? window : globalThis);
