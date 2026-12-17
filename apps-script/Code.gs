/**
 * EV·충전·배터리 3D 지식 성운 — 일일 자동 동기화 Google Apps Script
 *
 * 포함 대상:
 * - Google 알리미 및 자동 생성 뉴스레터 (전기차, EV, 배터리, 충전기, ev fire 등)
 * - 업무 관련 정보성 메일 (산업 웨비나, 전시회 안내, 충전 프로토콜 교육, 정책/규제 브리핑, 기술/파트너 정보 등)
 * 제외 대상(절대 미수집·미삭제):
 * - 성운과 무관한 개인 메일, 영수증/청구서/결제완료, 항공/숙소 예약, 인증번호(OTP) 등
 *
 * 동작 순서:
 * 1. Gmail에서 최근 미처리 EV/충전/배터리 뉴스레터 및 업무 정보성 메일 검색
 * 2. 본문 내 Google Redirect URL(google.com/url?url=...)을 디코딩하여 실제 원문 URL(articleUrl) 추출
 * 3. 출처 유형(alert / newsletter / work_info) 태깅, 6개 클러스터 자동 분류, 기존 GitHub data/nodes.json 병합
 * 4. LanguageApp.translate()로 제목/요약을 EN, TH, MY, VI, MS 5개 언어로 자동 번역
 * 5. GitHub REST API (PUT /repos/{owner}/{repo}/contents/data/nodes.json)로 커밋
 * 6. HTTP 200/201 커밋 성공이 검증된 경우에만 성운에 포함된 모든 스레드를 쓰레기통(moveToTrash)으로 이동
 *
 * 필수 Script Properties (프로젝트 설정 > 스크립트 속성):
 * - GITHUB_TOKEN : GitHub Fine-grained PAT (Contents: Read & write 권한)
 * - GITHUB_OWNER : GitHub 계정명 또는 조직명
 * - GITHUB_REPO  : 저장소 이름 (예: ev-nebula)
 * - GITHUB_BRANCH: 브랜치명 (기본값: main)
 * - DATA_PATH    : JSON 경로 (기본값: data/nodes.json)
 */

const CONFIG = {
  GMAIL_QUERY: [
    '(',
    '  from:googlealerts-noreply@google.com',
    '  OR subject:(전기차 OR 배터리 OR 충전기 OR 충전인프라 OR "electric vehicle" OR "ev fire" OR "EV" OR ESS OR LFP OR 전고체 OR 인터배터리 OR InterBattery OR 스마트에너지플러스 OR "EV charging" OR "battery")',
    '  OR (from:(un.org OR kita.net OR coex.co.kr OR inflearn.com) (전기차 OR 배터리 OR 충전 OR EV OR battery OR energy OR 에너지 OR 프로토콜))',
    ')',
    '-in:trash -in:spam',
    '-subject:(영수증 OR 청구서 OR 결제완료 OR 인증번호 OR 배송 OR 항공권 OR 예약확인 OR 비밀번호 OR invoice OR receipt OR "verification code" OR OTP OR "password reset")'
  ].join(' '),
  MAX_THREADS_PER_RUN: 50,
  // 성운과 무관한 결제/예약/보안 메일만 안전 차단 (정보성 업무 메일은 정상 수집 및 포함 후 쓰레기통 이동)
  NON_NEBULA_SUBJECT_GUARD: /(영수증|청구서|결제완료|인증번호|비밀번호|항공권|숙소|예약확인|배송완료|invoice|receipt|verification code|security alert|password reset|\botp\b)/i,
  TARGET_LANGS: ['en', 'th', 'my', 'vi', 'ms'],
  CLUSTERS: [
    { name: '정책·보조금·통상', color: '#38bdf8', kw: ['보조금', '정책', '세액공제', '관세', '통상', '232조', '국회', '정부', '규제', '웨비나', '법규', 'mandate', 'subsidy', 'tariff', 'policy', 'tax', 'webinar', 'unep'] },
    { name: '배터리·차세대기술·ESS', color: '#a855f7', kw: ['배터리', 'lfp', 'ncm', 'ess', '전고체', '고체전해질', '소듐', '재활용', '리튬', 'lg엔솔', '삼성sdi', 'sk온', 'catl', '인터배터리', 'battery', 'solid-state', 'recycling', 'interbattery'] },
    { name: '충전인프라·충전기·규격', color: '#22d3ee', kw: ['충전', '충전기', 'e-pit', 'ccs', 'nacs', 'v2h', 'v2g', 'hpc', '메가와트', '플러그', '교체', '프로토콜', '어댑터', 'charger', 'charging', 'swap', 'protocol', 'gbt'] },
    { name: '화재·안전·리콜·대응', color: '#f43f5e', kw: ['화재', '폭발', '리콜', '안전', '소방', '진압', '열폭주', '주의보', '위험', 'fire', 'recall', 'safety', 'thermal', 'fsri', 'hazard'] },
    { name: '자율주행·SW·이색·특이점', color: '#10b981', kw: ['자율주행', 'fsd', '로봇', '무인', '휴머노이드', '잠수함', '여객기', 'ai', '소프트웨어', 'sw', 'autonomous', 'robotaxi', 'software', 'submarine'] },
    { name: '완성차·신차·글로벌시장', color: '#f59e0b', kw: ['전기차', '현대', '기아', '제네시스', '테슬라', 'byd', 'bmw', '벤츠', '렉서스', '볼보', '리비안', '출시', '판매', '전시회', 'ev', 'tesla', 'hyundai', 'kia'] }
  ]
};

/**
 * 일일 자동 실행 엔트리포인트 (시간 기반 트리거에 연결)
 */
function syncEvNebulaDaily() {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty('GITHUB_TOKEN');
  const owner = props.getProperty('GITHUB_OWNER');
  const repo = props.getProperty('GITHUB_REPO');
  const branch = props.getProperty('GITHUB_BRANCH') || 'main';
  const dataPath = props.getProperty('DATA_PATH') || 'data/nodes.json';

  if (!token || !owner || !repo) {
    throw new Error('Script Properties(GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO)가 설정되지 않았습니다.');
  }

  // 1. 기존 GitHub data/nodes.json 가져오기
  const existing = fetchGitHubFile_(owner, repo, dataPath, branch, token);
  const graphData = existing.json || { meta: {}, nodes: [], edges: [] };
  const existingIds = new Set((graphData.nodes || []).map(n => n.threadId));

  // 2. Gmail 검색 (뉴스레터 + 업무 관련 정보성 메일 포함)
  const threads = GmailApp.search(CONFIG.GMAIL_QUERY, 0, CONFIG.MAX_THREADS_PER_RUN);
  const newNodes = [];
  const processedThreads = [];

  for (const thread of threads) {
    const threadId = thread.getId();
    if (existingIds.has(threadId)) continue;

    const rawSubject = thread.getFirstMessageSubject() || '';
    if (CONFIG.NON_NEBULA_SUBJECT_GUARD.test(rawSubject)) {
      Logger.log('비성운 개인/결제/보안 메일 제외: ' + rawSubject);
      continue;
    }

    const msgs = thread.getMessages();
    const lastMsg = msgs[msgs.length - 1];
    const fromRaw = lastMsg.getFrom() || '';
    const htmlBody = lastMsg.getBody() || '';
    const plainBody = lastMsg.getPlainBody() || '';
    const subject = cleanSubject_(rawSubject || 'EV 정보');
    const dateStr = Utilities.formatDate(lastMsg.getDate(), 'Asia/Seoul', 'yyyy-MM-dd');
    const gmailUrl = 'https://mail.google.com/mail/u/0/#all/' + threadId;
    const sourceType = detectSourceType_(fromRaw);

    // Google Redirect URL 해제하여 실제 뉴스/정보 원문 URL 추출
    const extractedLinks = extractCleanArticleUrls_(htmlBody, plainBody);
    const articleUrl = extractedLinks.length > 0 ? extractedLinks[0].url : '';
    const summary = buildSummary_(plainBody, subject);
    const cluster = classifyCluster_(subject + ' ' + summary);
    const entities = extractEntities_(subject + ' ' + summary);

    // 5개 언어 자동 번역 (EN, TH, MY, VI, MS)
    const translations = translateNodeContent_(subject, summary);

    const pos = computeClusterPosition_(cluster.name, graphData.nodes.length + newNodes.length);
    const nodeId = graphData.nodes.length + newNodes.length;

    const node = {
      id: nodeId,
      threadId: threadId,
      date: dateStr,
      sender: fromRaw.replace(/<.*?>/g, '').trim(),
      sourceType: sourceType,
      includedInNebula: true,
      trashPolicy: 'trash_after_commit',
      subject: subject,
      summary: summary,
      viewUrl: gmailUrl,
      gmailUrl: gmailUrl,
      articleUrl: articleUrl,
      hasDirectUrl: Boolean(articleUrl),
      relatedArticles: extractedLinks.slice(1, 5),
      category: cluster.name,
      color: cluster.color,
      entities: entities,
      fullRead: true,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      degree: 1,
      crossDegree: 0,
      strength: 0.25,
      betweenness: 0.0,
      outlierScore: 0.0,
      isBridge: false,
      isOutlier: false,
      notableNote: '',
      size: 1.0,
      translations: translations
    };

    newNodes.push(node);
    processedThreads.push(thread);
  }

  if (newNodes.length === 0) {
    Logger.log('신규 EV 뉴스·업무 정보성 메일이 없습니다.');
    return;
  }

  // 3. 노드 병합 및 엣지 재연결
  graphData.nodes = graphData.nodes.concat(newNodes);
  appendEdgesForNewNodes_(graphData, newNodes);

  // 메타데이터 갱신
  const dates = graphData.nodes.map(n => n.date).sort();
  graphData.meta = graphData.meta || {};
  graphData.meta.totalNodes = graphData.nodes.length;
  graphData.meta.totalEdges = graphData.edges.length;
  graphData.meta.crossEdges = graphData.edges.filter(e => e.cross).length;
  graphData.meta.dateRange = dates[0] + ' ~ ' + dates[dates.length - 1];
  graphData.meta.updatedAt = Utilities.formatDate(new Date(), 'Asia/Seoul', "yyyy-MM-dd'T'HH:mm:ss+09:00");
  graphData.meta.verifiedArticleUrls = graphData.nodes.filter(n => n.articleUrl).length;

  const catCounts = {};
  graphData.nodes.forEach(n => { catCounts[n.category] = (catCounts[n.category] || 0) + 1; });
  if (Array.isArray(graphData.meta.categories)) {
    graphData.meta.categories.forEach(c => { c.count = catCounts[c.name] || 0; });
  }

  // 4. GitHub REST API 커밋
  const contentStr = JSON.stringify(graphData, null, 2);
  const commitMsg = 'chore: auto-sync ' + newNodes.length + ' EV nodes (' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd') + ')';
  const statusCode = commitGitHubFile_(owner, repo, dataPath, branch, token, contentStr, existing.sha, commitMsg);

  // 5. GitHub 커밋 성공(HTTP 200 또는 201) 검증 후에만 성운에 포함된 모든 스레드를 쓰레기통 이동
  if (statusCode === 200 || statusCode === 201) {
    let trashed = 0;
    processedThreads.forEach(thread => {
      try {
        thread.moveToTrash();
        trashed++;
      } catch (e) {
        Logger.log('쓰레기통 이동 실패: ' + thread.getId() + ' | ' + e.message);
      }
    });
    Logger.log('성공: ' + newNodes.length + '건 GitHub 커밋(HTTP ' + statusCode + ') 및 ' + trashed + '건 쓰레기통 이동 완료.');
  } else {
    throw new Error('GitHub 커밋 실패(HTTP ' + statusCode + '). 안전을 위해 지메일은 이동하지 않았습니다.');
  }
}

function detectSourceType_(fromRaw) {
  const f = (fromRaw || '').toLowerCase();
  if (f.includes('googlealerts')) return 'alert';
  if (f.includes('kita') || f.includes('newsletter') || f.includes('news')) return 'newsletter';
  return 'work_info';
}

function extractCleanArticleUrls_(htmlBody, plainBody) {
  const seen = new Set();
  const results = [];
  const skipHosts = ['google.com/alerts', 'accounts.google.com', 'support.google.com', 'mail.google.com', 'policies.google.com', 'myaccount.google.com'];

  const anchorRegex = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = anchorRegex.exec(htmlBody)) !== null) {
    const cleanUrl = unwindGoogleUrl_(m[1]);
    const anchorText = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!cleanUrl || !cleanUrl.startsWith('http')) continue;
    if (skipHosts.some(h => cleanUrl.includes(h))) continue;
    if (anchorText.length < 4 || /수신거부|알리미 수정|더보기|unsubscribe|edit/i.test(anchorText)) continue;
    if (seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);
    results.push({ title: anchorText.slice(0, 80), url: cleanUrl });
  }

  if (results.length === 0) {
    const urlRegex = /https?:\/\/[^\s<>"')\]]+/gi;
    while ((m = urlRegex.exec(plainBody)) !== null) {
      const cleanUrl = unwindGoogleUrl_(m[0]);
      if (!cleanUrl || skipHosts.some(h => cleanUrl.includes(h))) continue;
      if (seen.has(cleanUrl)) continue;
      seen.add(cleanUrl);
      results.push({ title: '원문 링크', url: cleanUrl });
      if (results.length >= 5) break;
    }
  }
  return results;
}

function unwindGoogleUrl_(rawUrl) {
  if (!rawUrl) return '';
  let url = rawUrl.replace(/&amp;/g, '&').trim();
  const googleRedirect = url.match(/^https?:\/\/(?:www\.)?google\.[a-z.]+\/url\?(.*)$/i);
  if (googleRedirect) {
    const params = googleRedirect[1].split('&');
    for (const p of params) {
      const [k, v] = p.split('=');
      if ((k === 'url' || k === 'q') && v) {
        return decodeURIComponent(v);
      }
    }
  }
  return url;
}

function cleanSubject_(subj) {
  return subj.replace(/^Google 알리미\s*[-–:]\s*/i, '').replace(/\s+/g, ' ').trim();
}

function buildSummary_(plainBody, fallback) {
  const cleaned = (plainBody || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/Google 알리미.*$/i, '')
    .trim();
  return cleaned ? cleaned.slice(0, 220) : fallback;
}

function classifyCluster_(text) {
  const lower = (text || '').toLowerCase();
  let best = CONFIG.CLUSTERS[CONFIG.CLUSTERS.length - 1];
  let bestScore = 0;
  for (const c of CONFIG.CLUSTERS) {
    const score = c.kw.reduce((acc, k) => acc + (lower.includes(k) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

function extractEntities_(text) {
  const dict = ['현대차', '기아', '제네시스', '테슬라', 'BYD', 'BMW', '렉서스', '볼보', '리비안', 'LG엔솔', '삼성SDI', 'SK온', 'CATL', 'LFP', 'NCM', 'ESS', 'CCS1', 'NACS', 'V2H', 'FSD', '전고체', '보조금', '화재', '리콜', '유럽', '미국', '중국', '웨비나', '프로토콜', '인터배터리'];
  const found = dict.filter(k => text.toLowerCase().includes(k.toLowerCase()));
  return found.length > 0 ? found.slice(0, 8) : ['EV'];
}

function translateNodeContent_(subject, summary) {
  const out = {};
  for (const lang of CONFIG.TARGET_LANGS) {
    try {
      out[lang] = {
        subject: LanguageApp.translate(subject, 'ko', lang),
        summary: LanguageApp.translate(summary.slice(0, 180), 'ko', lang)
      };
    } catch (e) {
      Logger.log('번역 경고(' + lang + '): ' + e.message);
      out[lang] = { subject: subject, summary: summary };
    }
  }
  return out;
}

function computeClusterPosition_(clusterName, seed) {
  const anchors = {
    '정책·보조금·통상': [-14, 10, -6],
    '배터리·차세대기술·ESS': [14, 10, -4],
    '충전인프라·충전기·규격': [-2, -16, 4],
    '완성차·신차·글로벌시장': [4, 2, 12],
    '화재·안전·리콜·대응': [-15, -6, 12],
    '자율주행·SW·이색·특이점': [16, -6, -12]
  };
  const a = anchors[clusterName] || [0, 0, 0];
  const jitter = (offset) => ((Math.sin(seed * 12.9898 + offset) * 43758.5453 % 1) * 8) - 4;
  return {
    x: Number((a[0] + jitter(1)).toFixed(2)),
    y: Number((a[1] + jitter(2)).toFixed(2)),
    z: Number((a[2] + jitter(3)).toFixed(2))
  };
}

function appendEdgesForNewNodes_(graphData, newNodes) {
  const nodes = graphData.nodes;
  for (const nn of newNodes) {
    const s1 = new Set(nn.entities);
    for (let i = Math.max(0, nodes.length - 80); i < nodes.length; i++) {
      const other = nodes[i];
      if (other.id === nn.id) continue;
      const shared = other.entities.filter(e => s1.has(e));
      if (shared.length >= 2) {
        const w = Number((shared.length / Math.max(s1.size, other.entities.length)).toFixed(3));
        const cross = other.category !== nn.category;
        graphData.edges.push({ source: nn.id, target: other.id, weight: w, cross: cross, shared: shared.slice(0, 4) });
        nn.degree++;
        other.degree++;
        if (cross) { nn.crossDegree++; other.crossDegree++; }
      }
    }
  }
}

function fetchGitHubFile_(owner, repo, path, branch, token) {
  const url = 'https://api.github.com/repos/' + owner + '/' + repo + '/contents/' + path + '?ref=' + encodeURIComponent(branch);
  const res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json' },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() === 200) {
    const body = JSON.parse(res.getContentText());
    const decoded = Utilities.newBlob(Utilities.base64Decode(body.content.replace(/\n/g, ''))).getDataAsString('utf-8');
    return { sha: body.sha, json: JSON.parse(decoded) };
  }
  return { sha: null, json: null };
}

function commitGitHubFile_(owner, repo, path, branch, token, contentStr, sha, message) {
  const url = 'https://api.github.com/repos/' + owner + '/' + repo + '/contents/' + path;
  const payload = {
    message: message,
    content: Utilities.base64Encode(contentStr, Utilities.Charset.UTF_8),
    branch: branch
  };
  if (sha) payload.sha = sha;
  const res = UrlFetchApp.fetch(url, {
    method: 'put',
    contentType: 'application/json',
    headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json' },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  return res.getResponseCode();
}
