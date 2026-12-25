/*
 * 기본 공유 곡(songs/*.mid)과 목록(songs/index.json)을 만든다.
 * 모두 저작권 보호 기간이 끝난 클래식 곡이고, 편곡은 이 저장소에서 직접 만든 쉬운 편곡이다.
 *
 * 실행:  node tools/make-songs.js
 *
 * 표기법: "음이름옥타브:박자"  예) C4:1  F#5:0.5  화음 C3+E3+G3:2  쉼표 R:1  마디줄 | 는 무시
 * bpm은 1박(위 표기의 1)이 1분에 몇 번인지다.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { writeMidi, parseMidi } = require('../js/midi-file.js');

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function pitchOf(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error('잘못된 음 이름: ' + name);
  return NOTE_INDEX[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (parseInt(m[3], 10) + 1) * 12;
}

function parseLine(text, hand, secPerBeat, legato) {
  const notes = [];
  let beat = 0;
  for (const token of text.split(/\s+/)) {
    if (!token || token === '|') continue;
    const [names, len] = token.split(':');
    const beats = parseFloat(len);
    if (!Number.isFinite(beats)) throw new Error('잘못된 박자: ' + token);
    if (names !== 'R') {
      for (const nm of names.split('+')) {
        notes.push({
          pitch: pitchOf(nm),
          start: beat * secPerBeat,
          end: (beat + beats * (legato || 0.92)) * secPerBeat,
          velocity: hand === 'R' ? 88 : 72,
          hand,
        });
      }
    }
    beat += beats;
  }
  return { notes, beats: beat };
}

const rep = (s, n) => Array(n).fill(s).join(' | ');

const SONGS = [
  {
    file: 'minuet-in-g.mid',
    title: '미뉴에트 G장조',
    composer: '바흐 (페촐트)',
    note: '쉬운 편곡',
    bpm: 100,
    meta: { bpm: 100, timeSig: [3, 4], keySig: 1 },
    right: [
      'D5:1 G4:0.5 A4:0.5 B4:0.5 C5:0.5 | D5:1 G4:1 G4:1 | E5:1 C5:0.5 D5:0.5 E5:0.5 F#5:0.5 | G5:1 G4:1 G4:1',
      'C5:1 D5:0.5 C5:0.5 B4:0.5 A4:0.5 | B4:1 C5:0.5 B4:0.5 A4:0.5 G4:0.5 | F#4:1 G4:0.5 A4:0.5 B4:0.5 G4:0.5 | A4:3',
      'D5:1 G4:0.5 A4:0.5 B4:0.5 C5:0.5 | D5:1 G4:1 G4:1 | E5:1 C5:0.5 D5:0.5 E5:0.5 F#5:0.5 | G5:1 G4:1 G4:1',
      'C5:1 D5:0.5 C5:0.5 B4:0.5 A4:0.5 | B4:1 C5:0.5 B4:0.5 A4:0.5 G4:0.5 | A4:1 B4:0.5 A4:0.5 G4:0.5 F#4:0.5 | G4:3',
    ].join(' | '),
    left: [
      'G3+B3+D4:2 A3:1 | B3:3 | C4:3 | B3:3',
      'A3:3 | G3:3 | D3:3 | D3:3',
      'G3+B3+D4:2 A3:1 | B3:3 | C4:3 | B3:3',
      'A3:3 | G3:3 | D3:3 | G2+G3:3',
    ].join(' | '),
  },
  {
    file: 'fur-elise.mid',
    title: '엘리제를 위하여 (도입부)',
    composer: '베토벤',
    note: '원곡 첫 부분',
    bpm: 330, // 16분음표 기준
    // 8분의 3박자. 못갖춘마디(16분음표 2개)로 시작하니 앞에 16분음표 4개만큼 쉼을 넣어 마디를 맞춘다
    meta: { bpm: 82.5, timeSig: [3, 8], keySig: 0 },
    pickupRest: 4,
    right:
      'E5:1 D#5:1 | E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 | A4:2 R:1 C4:1 E4:1 A4:1 | B4:2 R:1 E4:1 G#4:1 B4:1 | ' +
      'C5:2 R:1 E4:1 E5:1 D#5:1 | E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 | A4:2 R:1 C4:1 E4:1 A4:1 | B4:2 R:1 E4:1 C5:1 B4:1 | A4:6',
    left:
      'R:2 | R:6 | A2:1 E3:1 A3:1 R:3 | E2:1 E3:1 G#3:1 R:3 | ' +
      'A2:1 E3:1 A3:1 R:3 | R:6 | A2:1 E3:1 A3:1 R:3 | E2:1 E3:1 G#3:1 R:3 | A2:1 E3:1 A3:1 R:3',
  },
  {
    file: 'canon-in-d.mid',
    title: '캐논 D장조',
    composer: '파헬벨',
    note: '쉬운 편곡',
    bpm: 84,
    meta: { bpm: 84, timeSig: [4, 4], keySig: 2 },
    right: [
      'F#5:2 E5:2 | D5:2 C#5:2 | B4:2 A4:2 | B4:2 C#5:2',
      'D5:2 C#5:2 | B4:2 A4:2 | G4:2 F#4:2 | G4:2 E4:2',
      'F#5:2 E5:2 | D5:2 C#5:2 | B4:2 A4:2 | B4:2 C#5:2',
      'D5:4',
    ].join(' | '),
    left: [
      rep('D3:2 A2:2 | B2:2 F#2:2 | G2:2 D2:2 | G2:2 A2:2', 3),
      'D2+D3:4',
    ].join(' | '),
  },
];

// 프렐류드 C장조 (BWV 846) 앞부분 1~11마디 + 마무리 화음. 16분음표 기준.
(function addPrelude() {
  const bars = [
    ['C4', 'E4', 'G4', 'C5', 'E5'],
    ['C4', 'D4', 'A4', 'D5', 'F5'],
    ['B3', 'D4', 'G4', 'D5', 'F5'],
    ['C4', 'E4', 'G4', 'C5', 'E5'],
    ['C4', 'E4', 'A4', 'E5', 'A5'],
    ['C4', 'D4', 'F#4', 'A4', 'D5'],
    ['B3', 'D4', 'G4', 'D5', 'G5'],
    ['B3', 'C4', 'E4', 'G4', 'C5'],
    ['A3', 'C4', 'E4', 'G4', 'C5'],
    ['D3', 'A3', 'D4', 'F#4', 'C5'],
    ['G3', 'B3', 'D4', 'G4', 'B4'],
  ];
  let left = '';
  let right = '';
  for (const [l1, l2, r1, r2, r3] of bars) {
    for (let half = 0; half < 2; half++) {
      left += ` ${l1}:1 ${l2}:7 `; // 실제로는 첫 음이 반 마디 동안 울리지만, 연습하기 쉽게 차례로 친다
      right += ` R:2 ${r1}:1 ${r2}:1 ${r3}:1 ${r1}:1 ${r2}:1 ${r3}:1 `;
    }
  }
  left += ' C3+C4:16';
  right += ' E4+G4+C5:16';
  SONGS.push({
    file: 'prelude-in-c.mid',
    title: '프렐류드 C장조 (앞부분)',
    composer: '바흐',
    note: '1~11마디와 마무리 화음',
    bpm: 300,
    meta: { bpm: 75, timeSig: [4, 4], keySig: 0 },
    right,
    left,
    legato: 0.97,
  });
})();

const outDir = path.join(__dirname, '..', 'songs');
fs.mkdirSync(outDir, { recursive: true });

// 기존 목록(손으로 추가한 곡, repo 설정)은 남기고 이 도구가 만드는 곡만 바꾼다
const indexPath = path.join(outDir, 'index.json');
const index = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath, 'utf8')) : { songs: [] };
const upsert = (entry) => {
  const i = index.songs.findIndex((x) => x.file === entry.file);
  if (i >= 0) index.songs[i] = Object.assign(index.songs[i], entry); else index.songs.push(entry);
};
for (const s of SONGS) {
  const spb = 60 / s.bpm;
  const r = parseLine(s.right, 'R', spb, s.legato);
  const l = parseLine(s.left, 'L', spb, s.legato);
  if (Math.abs(r.beats - l.beats) > 0.001) {
    throw new Error(`${s.title}: 오른손(${r.beats}박)과 왼손(${l.beats}박) 길이가 달라요`);
  }
  const notes = r.notes.concat(l.notes).sort((a, b) => a.start - b.start || a.pitch - b.pitch);
  if (s.pickupRest) notes.forEach((n) => { n.start += s.pickupRest * spb; n.end += s.pickupRest * spb; });
  const bin = writeMidi(notes, s.title, null, s.meta);

  // 다시 읽어서 확인
  const back = parseMidi(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  if (back.notes.length !== notes.length) throw new Error(`${s.title}: 음표 수가 맞지 않아요`);

  fs.writeFileSync(path.join(outDir, s.file), Buffer.from(bin));
  upsert({ file: s.file, title: s.title, composer: s.composer, note: s.note });
  console.log(`${s.file}  ${s.title}  음표 ${notes.length}개  ${back.duration.toFixed(1)}초`);
}

fs.writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n');
console.log('songs/index.json 저장');
