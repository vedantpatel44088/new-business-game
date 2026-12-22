import { useState } from 'react';
import { BOARD, GROUP_COLORS, groupMembers, type Square } from '../../../shared/board';
import type { Action, GameState } from '../../../shared/engine';
import { Icon } from '../icons';
import { PieceIcon, money } from './ui';

interface Props {
  g: GameState;
  me: string;
  onClose: () => void;
  run: (a: Action) => Promise<boolean>;
}

const dot = (s: Square) => (s.group ? GROUP_COLORS[s.group] : s.kind === 'utility' ? '#0C8FA8' : '#6B4A66');

export default function TradePanel({ g, me, onClose, run }: Props) {
  const others = g.players.filter((p) => p.id !== me && !p.bankrupt);
  const meP = g.players.find((p) => p.id === me)!;
  const [to, setTo] = useState(others[0]?.id ?? '');
  const [give, setGive] = useState<number[]>([]);
  const [get, setGet] = useState<number[]>([]);
  const [giveMoney, setGiveMoney] = useState(0);
  const [getMoney, setGetMoney] = useState(0);
  const other = others.find((p) => p.id === to) ?? others[0];

  if (!other) return null;

  const tradable = (owner: string) =>
    BOARD.filter((s) => {
      const ps = g.props[s.id];
      if (!ps || ps.owner !== owner) return false;
      return !(s.group && groupMembers(s.group).some((m) => g.props[m].houses > 0));
    });

  const toggle = (list: number[], set: (v: number[]) => void, id: number) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const value = (sqs: number[], cash: number) => sqs.reduce((sum, id) => sum + (BOARD[id].price ?? 0), 0) + cash;
  const giveValue = value(give, giveMoney);
  const getValue = value(get, getMoney);
  const empty = giveValue === 0 && getValue === 0;
  const gap = Math.abs(giveValue - getValue);
  const verdict = empty
    ? 'Pick what each side gives.'
    : gap <= Math.max(giveValue, getValue) * 0.15
      ? 'Looks like an even deal.'
      : giveValue > getValue
        ? `You give ${money(gap)} more than you get.`
        : `You get ${money(gap)} more than you give.`;

  const send = async () => {
    if (await run({ type: 'proposeTrade', to: other.id, giveProps: give, getProps: get, giveMoney, getMoney })) onClose();
  };

  const side = (title: string, owner: string, list: number[], set: (v: number[]) => void, cash: number, setCash: (n: number) => void, max: number) => (
    <div className="trade-side">
      <h3>{title}</h3>
      <div className="trade-chips">
        {tradable(owner).length === 0 && <span className="muted">No cities to trade.</span>}
        {tradable(owner).map((s) => (
          <button key={s.id} type="button" className={`pick ${list.includes(s.id) ? 'on' : ''}`} aria-pressed={list.includes(s.id)} onClick={() => toggle(list, set, s.id)}>
            <i style={{ background: dot(s) }} />
            {s.name}
            <small>{money(s.price ?? 0)}</small>
          </button>
        ))}
      </div>
      <div className="stepper">
        <span>Cash</span>
        <button type="button" aria-label="Less cash" disabled={cash <= 0} onClick={() => setCash(Math.max(0, cash - 50))}>
          <Icon name="minus" size={16} />
        </button>
        <b>{money(cash)}</b>
        <button type="button" aria-label="More cash" disabled={cash >= max} onClick={() => setCash(Math.min(max, cash + 50))}>
          <Icon name="plus" size={16} />
        </button>
      </div>
    </div>
  );

  return (
    <div className="trade">
      <div className="trade-with" role="tablist" aria-label="Trade with">
        {others.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={p.id === other.id}
            className={p.id === other.id ? 'on' : ''}
            onClick={() => {
              setTo(p.id);
              setGet([]);
              setGetMoney(0);
            }}
          >
            <PieceIcon color={p.color} size={20} /> {p.name}
          </button>
        ))}
      </div>
      <div className="trade-cols">
        {side('You give', me, give, setGive, giveMoney, setGiveMoney, meP.money)}
        {side(`${other.name} gives`, other.id, get, setGet, getMoney, setGetMoney, other.money)}
      </div>
      <p className="verdict">
        <b>
          {money(giveValue)} for {money(getValue)}.
        </b>{' '}
        {verdict}
      </p>
      <div className="row">
        <button className="btn" type="button" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" type="button" disabled={empty} onClick={send}>Send offer</button>
      </div>
    </div>
  );
}
