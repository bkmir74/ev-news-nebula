# EV 뉴스 성운 (EV News Nebula)

EV·충전·배터리 뉴스와 뉴스레터를 3D 성운으로 보여주는 EVALL 뷰어입니다.

- 라이브: https://bkmir74.github.io/ev-news-nebula/
- 홈페이지(evall.xyz, 임웹)에는 GitHub Pages 주소를 iframe으로 임베드합니다. raw HTML은 text/plain으로 서빙되어 브라우저가 페이지로 렌더링하지 않으므로, 임베드는 Pages iframe 방식을 사용합니다.

## 구성

- `index.html` — three.js 3D 뷰어. `./data.json` → raw GitHub `data.json` → `./data/nodes.json` 순서로 fetch하고, 데이터가 커져(731노드, 약 2.7MB) 임베디드 폴백은 제거했고, 세 경로 모두 실패하면 오류를 표시합니다. 검색(키워드·기업·날짜), 카테고리, 브리지/특이점 모드, 6개 국어 전환 포함.
- `data.json` — 성운 데이터 정본. `{ meta, nodes[], edges[] }` 구조.
  - `meta`: 제목, dateRange, totalNodes, totalEdges, categories(색상·i18n), updatedAt 등
  - `nodes[]`: id, date, sender, subject, summary, category, color, entities, x/y/z 좌표, degree/crossDegree, isBridge/isOutlier, articleUrl, translations 등
  - `edges[]`: source, target, weight, cosine, shared(공유 엔티티), cross(교차 클러스터 여부)
- `data/nodes.json` — 기존 Apps Script 자동화(`apps-script/Code.gs`) 호환용 사본. `data.json`과 동일 내용으로 함께 갱신합니다.
- `SETUP_GUIDE.md`, `apps-script/` — 기존 설치·자동화 가이드와 Apps Script 수집기.

## 갱신 방법

평일 08:30 EV 뉴스 만화 루틴(cron `evall-daily-news-comic-0830`)에 합쳐져 있습니다.

1. 웹 뉴스 조사 + Gmail 뉴스레터/알리미를 소스로 분석합니다.
2. 만화 제작·게시 후 새 노드를 `data.json`에 추가하고 엣지·meta를 재계산합니다.
3. `data.json`과 `data/nodes.json`(동일 내용)을 이 저장소 main에 push합니다.
4. 소스로 쓴 Gmail 목록을 대표님께 보고하고, 휴지통 이동은 대표님 확인 후에만 합니다(초기 운영).

링크 규칙(2026-12-18 대표님 지시): Gmail 원본 링크는 넣지 않습니다. 노드에는 직접 뉴스 링크(articleUrl/relatedArticles)만 남기고, gmailUrl·viewUrl·threadId는 공개 데이터에 포함하지 않습니다.

수동 갱신 시에도 같은 규칙을 따릅니다: 데이터 파일만 교체하면 뷰어와 홈페이지 임베드에 자동 반영되며, `index.html`은 뷰어 로직이 바뀔 때만 수정합니다.

## 데이터 현황

- 2026-12-18: 최근 6개월(2026-07-01~) Google Alerts 729건을 읽어 기존 142노드와 합쳤습니다(중복 140건 제외, 신규 589노드). 총 731노드, 4,129개 연결선, 직접 뉴스 링크 보유 609노드. 소스 메일 휴지통 이동은 대표님 확인 후에만 합니다.
- 다음 확장 후보: 2026년 상반기(약 758건) → 2025년(약 1,501건) → 2019~2024년 순으로 거슬러 올라갑니다.

## 사건사고·화재 카테고리 (2026-12-23)
전기차·충전기·배터리의 실제 사고·화재·폭발·발화·열폭주·감전·충돌·전복 사건은
`사건사고·화재` 카테고리(빨강 #ef4444)로 따로 분류한다. 예방·대응·훈련·솔루션·
리콜·안전 기준 같은 비사건 기사는 기존 `화재·안전·리콜·대응`에 남긴다.
일일 업데이트도 같은 규칙을 적용한다.
