/*
 * 표준 MIDI 파일(.mid) 해석기.
 * 외부 라이브러리 없이 파일을 읽어서 음표 목록(시작·끝 시각은 초 단위)을 만든다.
 */
(function (global) {
  'use strict';

  function parseMidi(buffer) {
    const bytes = new Uint8Array(buffer);
    const n = bytes.length;
    const u16 = (p) => (bytes[p] << 8) | bytes[p + 1];
    const u32 = (p) => ((bytes[p] << 24) >>> 0) + (bytes[p + 1] << 16) + (bytes[p + 2] << 8) + bytes[p + 3];
    const tag = (p) => String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);

    // 헤더 찾기 (RIFF로 감싼 .rmi 파일도 지원하려고 앞부분을 훑는다)
    let pos = -1;
    for (let i = 0; i + 14 <= n && i < 4096; i++) {
      if (bytes[i] === 0x4d && tag(i) === 'MThd') { pos = i; break; }
    }
    if (pos < 0) throw new Error('MIDI 파일이 아니에요. .mid 파일을 골라 주세요.');

    const headerLen = u32(pos + 4);
    const trackTotal = u16(pos + 10);
    const division = u16(pos + 12);
    pos += 8 + headerLen;

    let tpq = 480;
    let smpteSecPerTick = 0;
    if (division & 0x8000) {
      const fps = 256 - (division >> 8);
      const ticksPerFrame = division & 0xff;
      smpteSecPerTick = 1 / (fps * ticksPerFrame);
    } else {
      tpq = division || 480;
    }

    const tempos = [];
    const raw = [];
    let track = 0;

    function readTrack(p, end, trackIndex) {
      let tick = 0;
      let running = 0;
      const open = new Map();

      const readVar = () => {
        let v = 0;
        for (let i = 0; i < 4 && p < end; i++) {
          const b = bytes[p++];
          v = (v << 7) | (b & 0x7f);
          if (!(b & 0x80)) break;
        }
        return v;
      };

      while (p < end) {
        tick += readVar();
        if (p >= end) break;

        let status = bytes[p];
        if (status & 0x80) {
          p++;
        } else if (running) {
          status = running;
        } else {
          p++; // 손상된 데이터는 건너뛴다
          continue;
        }

        if (status === 0xff) {
          const type = bytes[p++];
          const len = readVar();
          if (type === 0x51 && len >= 3) {
            tempos.push({ tick, uspq: (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2] });
          }
          p += len;
          running = 0;
          if (type === 0x2f) break;
          continue;
        }
        if (status === 0xf0 || status === 0xf7) {
          p += readVar();
          running = 0;
          continue;
        }
        if (status > 0xf0) {
          running = 0;
          continue;
        }

        running = status;
        const type = status & 0xf0;
        const ch = status & 0x0f;
        const d1 = bytes[p++];
        const d2 = (type === 0xc0 || type === 0xd0) ? 0 : bytes[p++];
        if (d1 === undefined || d2 === undefined || p > end) break;

        const key = ch * 128 + d1;
        if (type === 0x90 && d2 > 0) {
          if (!open.has(key)) open.set(key, []);
          open.get(key).push({ tick, vel: d2 });
        } else if (type === 0x80 || type === 0x90) {
          const list = open.get(key);
          if (list && list.length) {
            const on = list.shift();
            raw.push({ track: trackIndex, channel: ch, pitch: d1, velocity: on.vel, startTick: on.tick, endTick: tick });
          }
        }
      }

      // 끝나지 않은 음은 트랙 끝에서 닫는다
      open.forEach((list, key) => {
        list.forEach((on) => {
          raw.push({
            track: trackIndex,
            channel: Math.floor(key / 128),
            pitch: key % 128,
            velocity: on.vel,
            startTick: on.tick,
            endTick: Math.max(tick, on.tick + tpq / 4),
          });
        });
      });
    }

    while (pos + 8 <= n && track < trackTotal) {
      const id = tag(pos);
      const len = u32(pos + 4);
      const start = pos + 8;
      const end = Math.min(start + len, n);
      pos = start + len;
      if (id !== 'MTrk') continue;
      readTrack(start, end, track);
      track++;
    }

    // 템포 지도: 틱 → 초
    tempos.sort((a, b) => a.tick - b.tick);
    const segs = [{ tick: 0, sec: 0, uspq: 500000 }];
    for (const t of tempos) {
      const last = segs[segs.length - 1];
      if (t.tick === last.tick) {
        last.uspq = t.uspq;
      } else {
        const sec = last.sec + (t.tick - last.tick) * last.uspq / 1e6 / tpq;
        segs.push({ tick: t.tick, sec, uspq: t.uspq });
      }
    }
    const toSec = smpteSecPerTick
      ? (tick) => tick * smpteSecPerTick
      : (tick) => {
        let lo = 0;
        let hi = segs.length - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (segs[mid].tick <= tick) lo = mid; else hi = mid - 1;
        }
        const s = segs[lo];
        return s.sec + (tick - s.tick) * s.uspq / 1e6 / tpq;
      };

    const notes = raw
      .filter((r) => r.channel !== 9) // 10번 채널은 드럼이라 뺀다
      .map((r) => {
        const start = toSec(r.startTick);
        let end = toSec(r.endTick);
        if (end - start < 0.05) end = start + 0.05;
        return { pitch: r.pitch, start, end, velocity: r.velocity, track: r.track, channel: r.channel };
      })
      .sort((a, b) => a.start - b.start || a.pitch - b.pitch);

    const duration = notes.reduce((m, x) => Math.max(m, x.end), 0);
    return { notes, trackCount: track, duration };
  }

  global.parseMidi = parseMidi;
  if (typeof module !== 'undefined' && module.exports) module.exports = { parseMidi };
})(typeof window !== 'undefined' ? window : globalThis);
