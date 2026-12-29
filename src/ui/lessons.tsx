/* ============================================================
   LESSONS — a three-step picture guide to each way of getting art.
   Each has a small looping demonstration of the minigame itself.
   ============================================================ */
import type { ReactNode } from 'react';
import { markLesson, useBeat } from './calm';

export type LessonId = 'auction' | 'charm' | 'dig' | 'build' | 'hang' | 'gallery' | 'show';
const LESSON_STEPS: Record<LessonId, [string, string][]> = {
  auction: [['🙋', 'Bid when it is worth it'], ['😰', 'Watch faces: sweat means nearly out'], ['🔨', 'Lead at the third knock to win']],
  charm: [['👆', 'Tap as the needle meets the green'], ['⭐', 'Gold centre is worth 2 points'], ['🎁', '5 points: yours. 3: lent for 20 days']],
  build: [['🚻', 'Pick a room: bathroom, café, gallery…'], ['🔲', 'Drag its size on the floor'], ['🚽', 'Pick its furniture, tap where it goes, press Place']],
  hang: [['🖼️', 'Pick a picture, tap a place, press Place'], ['✨', 'Neighbours with the same maker, time or tradition lift each other'], ['👑', 'With five up, one with an empty place on both sides counts ×4']],
  gallery: [['🖼️', 'Pick a piece, tap a wall or a stand, press Place'], ['✨', 'Within a metre, the same maker, time or tradition lift each other'], ['👑', 'With five up, one with over a metre clear all round counts ×4']],
  show: [['💡', 'Pick one of three ideas'], ['🖼️', 'Five days to hang it: any piece, any time, free'], ['📰', 'Seven days open, marked every evening, then the review']],
  dig: [['⛏️', 'Dig a square, read the number'], ['🔢', 'It is the steps to the nearest find'], ['🏺', 'Reach the relic before digs run out']],
};
const TITLE: Record<LessonId, string> = { auction: 'How bidding works', charm: 'How to win a donor over', dig: 'How digging works', build: 'How to make a room', hang: 'How to hang a room', gallery: 'How to hang a show', show: 'How shows work' };

function AuctionDemo() {
  const i = useBeat(7, 900);
  const bid = ['$120', '$140', '$160', '$180', '$180', '$180', '$180'][i], you = i === 1 || i >= 3;
  return (
    <div className="demo demo-auction">
      <span className={'demo-face' + (i === 0 || i === 2 ? ' up' : '')}>{i < 2 ? '😎' : i === 2 ? '😰' : '🏳️'}</span>
      <span className="demo-mid">
        <b key={bid} className="bump">{bid}</b>
        <small>{i < 4 ? (you ? 'You lead' : 'Rival leads') : ['Once…', 'Twice…', 'Sold to you!'][i - 4]}</small>
      </span>
      <span className={'demo-face' + (you ? ' up' : '')}>🙋</span>
      <span key={'g' + (i >= 4 ? i : 0)} className={'demo-gavel' + (i >= 4 ? ' hit' : '')}>🔨</span>
    </div>
  );
}
function CharmDemo() {
  const i = useBeat(3, 1000);
  return (
    <div className="demo demo-charm">
      <div className="meter small"><div className="meter-zone" style={{ left: '52%', width: '26%' }} /><div className="meter-gold" style={{ left: '60.5%', width: '9%' }} />
        <div className="meter-needle glide" style={{ left: ['8%', '65%', '65%'][i] }} /></div>
      <span className={'demo-tap' + (i === 1 ? ' down' : '')}>👆</span>
      <b className={i === 2 ? 'bump good-text' : 'hide'}>+2 perfect</b>
    </div>
  );
}
function DigDemo() {
  const i = useBeat(5, 850);
  const cells: Record<number, [number, string]> = { 0: [0, '3'], 5: [1, '2'], 6: [2, '1'], 7: [3, '🏺'] };
  return (
    <div className="demo demo-dig">
      {Array.from({ length: 8 }, (_, c) => {
        const d = cells[c], on = d && i >= d[0];
        return <span key={c} className={'dig-cell' + (on ? (d[1] === '🏺' ? ' relic bump' : ' dug bump') : '')}>{on ? d[1] : ''}</span>;
      })}
    </div>
  );
}
function BuildDemo() {
  const i = useBeat(6, 850);
  return (
    <div className="demo demo-build">
      <span className={'demo-floor s' + Math.min(i, 3)}>
        <i className="demo-room">{i >= 3 && <b key={i > 3 ? 'open' : 'ask'} className="bump">{i === 3 ? '🚻' : '🚽'}</b>}{i === 5 && <em className="bump">✓ Open</em>}</i>
        <span className="demo-finger">👆</span>
      </span>
    </div>
  );
}
function HangDemo() {
  const i = useBeat(6, 800);
  return (
    <div className="demo demo-hang">
      <span className="pic" style={{ background: '#7fb3a6' }}>{i >= 2 && <i className="cord bump" style={{ borderColor: '#ffc233' }} />}</span>
      {i >= 1 ? <span className="pic bump" style={{ background: '#5f8f9f' }}>{i >= 2 && <b className="tag bump">+27</b>}</span> : <span className="gap" />}
      <span className="gap" />
      {i >= 3 ? <span className="pic bump" style={{ background: '#a8493a' }}>{i >= 4 && <b className="tag bump">👑 ×4</b>}</span> : <span className="gap" />}
      <span className="gap" />
    </div>
  );
}
function ShowDemo() {
  const i = useBeat(6, 850);
  return (
    <div className="demo demo-hang demo-show">
      {i < 2 ? ['🕰️', '🤍', '🏺'].map((e, k) => <span key={e} className={'idea-dot' + (i === 1 && k === 1 ? ' on bump' : '')}>{e}</span>)
        : i < 4 ? [0, 1, 2].map(k => <span key={k} className={k <= i - 1 ? 'pic bump' : 'gap'} style={k <= i - 1 ? { background: ['#7fb3a6', '#5f8f9f', '#a8493a'][k] } : undefined} />)
          : <span className="star-row big">{[0, 1, 2].map(k => <i key={k} className={k < (i - 3) * 1.5 ? 'on bump' : ''}>★</i>)}</span>}
    </div>
  );
}
const DEMO: Record<LessonId, () => ReactNode> = { auction: AuctionDemo, charm: CharmDemo, dig: DigDemo, build: BuildDemo, hang: HangDemo, gallery: HangDemo, show: ShowDemo };

export function Lesson({ id, done, label = 'Got it' }: { id: LessonId; done: () => void; label?: string }) {
  const Demo = DEMO[id];
  return (
    <div className="lesson">
      <h2>{TITLE[id]}</h2>
      <Demo />
      <Steps id={id} />
      <button className="btn big primary" onClick={() => { markLesson(id); done(); }}>{label}</button>
    </div>
  );
}
export function Steps({ id }: { id: LessonId }) {
  return (
    <ol className="steps">
      {LESSON_STEPS[id].map(([ico, text], i) => <li key={i} style={{ animationDelay: 0.12 + i * 0.12 + 's' }}><i>{ico}</i><span>{text}</span></li>)}
    </ol>
  );
}
