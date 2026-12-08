// 차량 점검 — 백그라운드 전송 (12/08)
// car.html이 "보낼 함"(IndexedDB carOutbox)에 넣어둔 점검·흠집 신고를 화면을 닫은 뒤에도 끝까지 보낸다 (안드로이드 크롬 백그라운드 동기화).
// 화면에 있는 페이지와 겹쳐 보내지 않게 같은 잠금(car-outbox)을 쓴다. 이 파일은 다른 화면의 요청은 건드리지 않는다(fetch 가로채기 없음).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
function outDb() { return new Promise((res, rej) => { const r = indexedDB.open('carOutbox', 1); r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function outTx(mode, fn) { const db = await outDb(); return new Promise((res, rej) => { const tx = db.transaction('q', mode); const out = fn(tx.objectStore('q')); tx.oncomplete = () => res(out && out.result !== undefined ? out.result : undefined); tx.onerror = () => rej(tx.error); }); }
async function sendAll() {
  let left = 0;
  for (const it of await outTx('readonly', st => st.getAll())) {
    if (it.failed) continue;
    try {
      const res = await fetch(it.url, { method: 'POST', body: it.body });
      const d = await res.json();
      if (d.ok) await outTx('readwrite', st => st.delete(it.id));
      else { it.tries = (it.tries || 0) + 1; if (it.tries >= 3) { it.failed = true; it.error = d.error || '서버 오류'; } await outTx('readwrite', st => st.put(it)); }
    } catch (e) { left++; }
  }
  const cs = await self.clients.matchAll({ includeUncontrolled: true });
  cs.forEach(c => c.postMessage({ type: 'carOutbox' }));
  if (left) throw new Error('다시 시도'); // 브라우저가 나중에 다시 sync를 불러줌
}
function locked() { return self.navigator && navigator.locks ? navigator.locks.request('car-outbox', () => sendAll()) : sendAll(); }
self.addEventListener('sync', e => { if (e.tag === 'car-outbox') e.waitUntil(locked()); });
