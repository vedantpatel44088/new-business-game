import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { GameState } from '../../../shared/engine';
import type { BoardScene, Sfx, View } from './BoardScene';

interface Props {
  /** The state to show when the scene is first ready. Later changes go through `scene.transition`. */
  game: GameState;
  me?: string;
  view?: View;
  demo?: boolean;
  onSelect?: (square: number) => void;
  onSfx?: (s: Sfx) => void;
  /** 3D could not start or stopped working: show the flat board instead. */
  onFail?: () => void;
  sceneRef?: MutableRefObject<BoardScene | null>;
  onReady?: () => void;
}

/** The 3D table. The three.js code loads on demand so the first screen stays light. */
export default function Board3D({ game, me, view = 'angle', demo, onSelect, onSfx, onFail, sceneRef, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const local = useRef<BoardScene | null>(null);
  const [ready, setReady] = useState(false);
  const live = useRef({ game, me, onSelect, onSfx, onFail, onReady });
  live.current = { game, me, onSelect, onSfx, onFail, onReady };

  useEffect(() => {
    let gone = false;
    let scene: BoardScene | null = null;
    import('./BoardScene')
      .then(({ BoardScene }) => {
        if (gone || !host.current) return;
        scene = new BoardScene(host.current, {
          demo,
          onSelect: (sq) => live.current.onSelect?.(sq),
          onSfx: (s) => live.current.onSfx?.(s),
          onLost: () => live.current.onFail?.(),
        });
        scene.sync(live.current.game, live.current.me);
        local.current = scene;
        if (sceneRef) sceneRef.current = scene;
        (window as unknown as { __nbgScene?: BoardScene }).__nbgScene = scene;
        setReady(true);
        live.current.onReady?.();
      })
      .catch(() => live.current.onFail?.());
    return () => {
      gone = true;
      scene?.dispose();
      local.current = null;
      if (sceneRef) sceneRef.current = null;
    };
    // The scene is created once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (ready) local.current?.setView(view);
  }, [view, ready]);

  // In demo mode there are no transitions, so follow the prop directly.
  useEffect(() => {
    if (ready && demo) local.current?.sync(game, me);
  }, [game, me, demo, ready]);

  return (
    <div ref={host} className={`stage3d ${ready ? 'ready' : ''}`}>
      {!ready && <div className="stage-loading">Setting the table…</div>}
    </div>
  );
}
