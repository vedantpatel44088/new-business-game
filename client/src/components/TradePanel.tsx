import { useState } from 'react';
import { BOARD, groupMembers } from '../../../shared/board';
import type { Action, GameState } from '../../../shared/engine';

interface Props {
  g: GameState;
  me: string;
  onClose: () => void;
  run: (a: Action) => Promise<void> | void;
}

export default function TradePanel({ g, me, onClose, run }: Props) {
  const others = g.players.filter((p) => p.id !== me && !p.bankrupt);
  const [to, setTo] = useState(others[0]?.id ?? '');
  const [give, setGive] = useState<number[]>([]);
  const [get, setGet] = useState<number[]>([]);
  const [giveMoney, setGiveMoney] = useState(0);
  const [getMoney, setGetMoney] = useState(0);

  const tradable = (owner: string) =>
    BOARD.filter((s) => {
      const ps = g.props[s.id];
      if (!ps || ps.owner !== owner) return false;
      return !(s.group && groupMembers(s.group).some((m) => g.props[m].houses > 0));
    });

  const toggle = (list: number[], set: (v: number[]) => void, id: number) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const send = async () => {
    await run({ type: 'proposeTrade', to, giveProps: give, getProps: get, giveMoney, getMoney });
    onClose();
  };

  if (!others.length) return null;

  return (
    <div className="trade">
      <b>New trade</b>
      <label>
        With
        <select value={to} onChange={(e) => { setTo(e.target.value); setGet([]); }}>
          {others.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <div className="trade-cols">
        <div>
          <p className="muted">You give</p>
          {tradable(me).map((s) => (
            <label key={s.id} className="check">
              <input type="checkbox" checked={give.includes(s.id)} onChange={() => toggle(give, setGive, s.id)} />
              {s.name}
            </label>
          ))}
          <input type="number" min={0} step={10} value={giveMoney} onChange={(e) => setGiveMoney(Math.max(0, Math.floor(+e.target.value || 0)))} />
        </div>
        <div>
          <p className="muted">You get</p>
          {tradable(to).map((s) => (
            <label key={s.id} className="check">
              <input type="checkbox" checked={get.includes(s.id)} onChange={() => toggle(get, setGet, s.id)} />
              {s.name}
            </label>
          ))}
          <input type="number" min={0} step={10} value={getMoney} onChange={(e) => setGetMoney(Math.max(0, Math.floor(+e.target.value || 0)))} />
        </div>
      </div>
      <button className="primary" onClick={send}>Send offer</button>
      <button className="link" onClick={onClose}>Cancel</button>
    </div>
  );
}
