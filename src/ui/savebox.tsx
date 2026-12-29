/* ============================================================
   SAVES AND VERSION — the part of the options that answers "is my
   game safe?" and "am I on the newest one?".
   ============================================================ */
import { useEffect, useRef, useState } from 'react';
import { S, hasState, setState, setUi, saveNow, toast, exportSaves, importSaves } from '../engine/store';
import { vault, openVault, openWithout, takeTheirs, keepMine } from '../engine/vault';
import { loadGame } from '../engine/game';
import { Modal } from './common';
import { VERSION, niceDate, newestVersion, refreshToNewest } from './version';

function ago(t: number, now: number): string {
  if (!t) return 'not saved yet';
  const s = Math.max(0, Math.round((now - t) / 1000));
  return s < 10 ? 'just now' : s < 90 ? `${s} seconds ago` : s < 5400 ? `${Math.round(s / 60)} minutes ago` : new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function SaveBox() {
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t); }, []);
  const save = async () => {
    setBusy(true);
    const ok = await saveNow();
    setBusy(false); setNow(Date.now());
    toast(ok ? 'good' : 'bad', ok ? 'Saved, and checked.' : 'That save did not go through. Try again, or save to a file.');
  };
  const toFile = async () => {
    await saveNow();
    const file = new File([exportSaves()], `museum-wars-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    // on a tablet the share sheet can put it in Files; elsewhere it simply downloads
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
    const a = document.createElement('a'), url = URL.createObjectURL(file);
    a.href = url; a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  const fromFile = async (f?: File) => {
    if (!f) return;
    const n = importSaves(await f.text());
    if (!n) { toast('bad', 'That file does not hold any Museum Wars saves.'); return; }
    setUi({ modal: null, panel: null, selected: null, placing: null });
    setState(null);
    toast('good', `${n} museum${n > 1 ? 's' : ''} loaded. Choose one to continue.`);
  };
  return (
    <div className="saves">
      {hasState() && <div className="small"><b>Last saved {ago(vault.lastSaved, now)}</b><br /><span className="muted">It also saves by itself every day.</span></div>}
      {hasState() && <button className="btn big" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save now'}</button>}
      <div className="row gap6">
        <button className="btn" onClick={toFile}>Save to a file</button>
        <button className="btn" onClick={() => pick.current?.click()}>Load from a file</button>
      </div>
      <input ref={pick} type="file" accept=".json,application/json" hidden onChange={e => { void fromFile(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

export function VersionBox() {
  const [say, setSay] = useState('');
  const check = async () => {
    setSay('Looking…');
    const n = await newestVersion();
    if (!n) { setSay('No answer from the site. You may be offline.'); return; }
    if (n.v <= VERSION.v) { setSay('You are on the newest version.'); return; }
    setSay(`Version ${n.v} is out. Saving first…`);
    if (hasState() && S().started && !await saveNow()) { setSay('Your game could not be saved, so nothing was changed.'); return; }
    await refreshToNewest();
  };
  return (
    <div className="center-text">
      <div className="small muted">Version {VERSION.v} · {niceDate(VERSION.date)}</div>
      <button className="link" onClick={check}>Look for a newer version</button>
      {say && <div className="small" role="status">{say}</div>}
    </div>
  );
}

/** shown instead of the menu until the saves have been read: never as "no games" */
export function VaultDoor() {
  const slow = vault.state === 'slow';
  return (
    <div className="title-screen">
      <div className="title-card">
        <div className="title-logo">🏛</div>
        <h1>Museum Wars</h1>
        {slow ? (
          <>
            <p><b>Your saved museums are not answering yet.</b></p>
            <p className="muted">They are not lost. This can happen when a tablet has just woken up.</p>
            <button className="btn big primary" onClick={() => void openVault()}>Try again</button>
            <button className="link center-text" onClick={openWithout}>Play without them for now</button>
          </>
        ) : <><p className="muted">Opening your museums…</p><div className="loading-dots"><i /><i /><i /></div></>}
      </div>
    </div>
  );
}

/** the two ways saving can go wrong while playing */
export function SaveTrouble() {
  const [busy, setBusy] = useState(false);
  if (vault.conflict) {
    const act = (f: () => Promise<void>, after?: () => void) => async () => {
      setBusy(true);
      try { await f(); after?.(); } catch { toast('bad', 'No answer from the saves. Try again.'); }
      setBusy(false);
    };
    return (
      <Modal>
        <div className="event-ico">🪟</div>
        <h2>Open in two windows</h2>
        <p>This museum was played further somewhere else. Nothing has been overwritten.</p>
        <button className="btn big primary" disabled={busy} onClick={act(takeTheirs, () => {
          const s = S(), r = loadGame(s.mode, s.scenarioId ?? undefined);
          setUi({ modal: null, panel: null, selected: null, placing: null });
          setState(r.state?.started ? r.state : null);
        })}>Open the newer game</button>
        <button className="btn big" disabled={busy} onClick={act(keepMine)}>Keep this one instead</button>
      </Modal>
    );
  }
  if (!vault.trouble) return null;
  return <div className="save-warn"><span className="grow">Your game is not being saved.</span>
    <button className="btn" onClick={() => setUi({ modal: { type: 'settings' } })}>Fix it</button></div>;
}
