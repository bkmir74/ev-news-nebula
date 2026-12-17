# EV·충전·배터리 3D 지식 성운 — 설치 및 자동화 가이드

아임웹(`www.evall.xyz`)에 **CSS 충돌 없이 100% 격리**하여 삽입하고, 매일 새벽 지메일 뉴스레터 및 업무 관련 정보성 메일이 자동으로 GitHub에 반영·번역(6개 국어)·정리되도록 구성하는 가이드입니다.

## 1. 패키지 구성
- `index.html`: GitHub Pages용 독립형 3D 지식 성운 앱 (`./data/nodes.json` 실시간 로드, 6개 국어 전환 및 원문 바로 열기 지원)
- `data/nodes.json`: 초기 142개 노드(Google 알리미 130건, 뉴스레터 6건, 업무 정보성 메일 6건), 570개 연결선, 6개 국어 메타데이터, 검증된 뉴스 원문 `articleUrl` 포함
- `apps-script/Code.gs`: 일일 자동 수집·Google Redirect URL 해제·EN/TH/MY/VI/MS 자동 번역·GitHub 커밋·검증 후 지메일 쓰레기통 이동 스크립트

## 2. 수집 및 쓰레기통 이동 기준
- **포함 대상**: Google 알리미, 자동 생성 뉴스레터, 업무 관련 정보성 메일(산업 웨비나, 전시회 안내, EV/충전 프로토콜 교육, 정책/규제 브리핑, 기술/파트너 정보 등)
- **정리 원칙**: 성운에 실제로 포함(인덱싱)된 모든 메일은 **GitHub 커밋 HTTP 200/201 성공 검증 후** 동일하게 쓰레기통으로 이동(`thread.moveToTrash()`)됩니다.
- **보호(제외) 대상**: 성운과 무관한 개인 메일, 영수증·청구서·결제완료, 항공/숙소 예약, 인증번호(OTP) 등은 검색 쿼리 및 `NON_NEBULA_SUBJECT_GUARD`로 자동 제외됩니다.

## 3. GitHub 저장소 생성 및 Pages 활성화
1. GitHub에서 새 저장소(예: `ev-nebula`, Public 권장)를 생성합니다.
2. 이 폴더의 `index.html`, `data/nodes.json`, `apps-script/Code.gs`를 저장소 루트 구조 그대로 업로드(또는 push)합니다.
3. 저장소 **Settings → Pages → Build and deployment**에서 Source를 `Deploy from a branch`, Branch를 `main` / `/ (root)`로 지정하고 저장합니다.
4. 배포 URL 예시: `https://<GITHUB_OWNER>.github.io/ev-nebula/`

## 4. GitHub 토큰 발급 및 Google Apps Script 설정
1. GitHub **Settings → Developer settings → Personal access tokens → Fine-grained tokens**에서 토큰을 발급합니다.
   - Repository access: `ev-nebula` 선택 / Permissions: **Contents → Read and write**
2. [script.google.com](https://script.google.com)에서 새 프로젝트를 만들고 `apps-script/Code.gs` 내용을 붙여넣어 저장합니다.
3. **프로젝트 설정 → 스크립트 속성**에 다음 항목을 추가합니다.
   - `GITHUB_TOKEN`: 발급받은 Fine-grained PAT
   - `GITHUB_OWNER`: 본인 GitHub 아이디
   - `GITHUB_REPO`: `ev-nebula`
   - `GITHUB_BRANCH`: `main` (기본값)
   - `DATA_PATH`: `data/nodes.json` (기본값)
4. 상단에서 `syncEvNebulaDaily`를 1회 실행해 권한을 승인하고, **트리거 → 시간 기반 → 일 타이머**(예: 오전 6~7시)로 설정합니다.

## 5. 아임웹(`www.evall.xyz`) 임베드 코드
아임웹 디자인 모드에서 **코드 위젯**을 추가하고 아래 코드를 붙여넣으세요. `<GITHUB_OWNER>`와 `<GITHUB_REPO>`를 실제 주소로 변경하면 됩니다.

```html
<div style="width:100%;max-width:100%;margin:0 auto;border-radius:14px;overflow:hidden;background:#050811;border:1px solid rgba(56,189,248,0.2);">
  <iframe
    src="https://<GITHUB_OWNER>.github.io/<GITHUB_REPO>/"
    title="EV·충전·배터리 3D 지식 성운"
    style="width:100%;height:78vh;min-height:640px;max-height:920px;border:0;display:block;background:#050811;"
    loading="lazy"
    allow="fullscreen; clipboard-write"
    sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    referrerpolicy="no-referrer-when-downgrade"
  ></iframe>
</div>
```

> **참고**: `<iframe>` 방식은 아임웹 CSS와 100% 격리되어 기존 사이트 레이아웃·폰트·버튼 스타일에 전혀 영향을 주지 않습니다. 직접 DOM 삽입이 필요하다면 `attachShadow({ mode: 'open' })` 기반 Shadow DOM 래퍼로 대체할 수 있으나, 3D WebGL과 외부 스크립트 충돌 방지를 위해 `<iframe>` 방식을 권장합니다.
