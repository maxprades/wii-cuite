import { io, type Socket } from 'socket.io-client';
import type { PublicRoom } from '@wii-cuite/shared';

let n = 0;
const action = () => `auto-${Date.now()}-${++n}`;

/**
 * Téléphone sans navigateur : une vraie connexion Socket.IO qui joue toute
 * seule (dés, chemins, cases, mystères, mini-jeux, fiches). Permet de remplir
 * une salle de 15 sans ouvrir 15 navigateurs.
 */
export class SocketPhone {
  readonly socket: Socket;
  id = '';
  room: PublicRoom | null = null;
  priv: any = null;
  /** Mis à faux : ce téléphone garde sa connexion mais ne touche plus à rien. */
  active = true;
  readonly errors: string[] = [];
  private busy = false;
  private timer: NodeJS.Timeout;

  constructor(base: string, private index: number) {
    this.socket = io(base, { transports: ['websocket'], forceNew: true });
    this.socket.on('room:state', (r: PublicRoom) => { this.room = r; });
    this.socket.on('player:private', (p: unknown) => { this.priv = p; });
    this.timer = setInterval(() => void this.step(), 250 + index * 7);
  }

  call(ev: string, p: unknown = {}): Promise<any> { return this.socket.timeout(5000).emitWithAck(ev, p); }

  async join(code: string, name: string, avatarId: string) {
    const r = await this.call('player:join', { code, name, avatarId });
    if (r.ok) { this.id = r.playerId; await this.call('player:ready', { ready: true }); }
    return r;
  }

  close() { clearInterval(this.timer); this.socket.close(); }

  private other() {
    const ids = this.room!.board!.order.filter((x) => x !== this.id);
    return ids[(this.index + n) % ids.length]!;
  }

  private async step() {
    if (this.busy || !this.active || !this.room || !this.id) return;
    this.busy = true;
    try { await this.play(this.room); } catch (e) { this.errors.push(String(e)); } finally { this.busy = false; }
  }

  private async play(r: PublicRoom) {
    const sheet = this.priv?.sheets?.[0];
    if (sheet) { await this.call('player:sheet', { sheetId: sheet.id, decision: 'validated' }); return; }
    if (r.pause.frozenAt !== null) return;
    if (r.phase === 'order') {
      const o = r.order!;
      if (o.rollers.includes(this.id) && o.current[this.id] === undefined) await this.call('player:roll', { actionId: action(), round: o.round });
      return;
    }
    const b = r.board;
    if (r.phase !== 'board' || !b) return;
    const mine = b.order[b.current] === this.id;
    if (b.step === 'roll' && mine) await this.call('player:boardRoll', { actionId: action(), turn: b.turn });
    else if (b.step === 'fork' && mine) await this.call('player:choose', { actionId: action(), turn: b.turn, choice: 0 });
    else if (b.step === 'effect' && b.effect) await this.effect(b.effect, b.turn, mine);
    else if (b.step === 'minigame' && b.game?.phase === 'play') await this.game(b.game, b.turn);
  }

  private async effect(e: any, turn: number, mine: boolean) {
    const fx = (act: unknown) => this.call('player:effect', { actionId: action(), turn, act });
    if (e.phase === 'give') { if ((e.giver ?? e.player) === this.id) await fx({ type: 'give', to: this.other() }); return; }
    if (e.phase !== 'play' && e.phase !== 'wait') return;
    const m = e.mystery;
    if (m) {
      const players: string[] = m.type === 'des' ? m.round.players : m.participants;
      if (!players.includes(this.id) || m.done.includes(this.id)) return;
      if (m.type === 'buzzer') { if (Date.now() > m.goAt) await fx({ type: 'buzz', reactionMs: 200 + this.index * 10 }); }
      else if (m.type === 'des') await fx({ type: 'roll' });
      else if (m.type === 'coffres') await fx({ type: 'chest', value: this.index % 3 });
      else await fx({ type: 'answer', answer: { choice: this.index % 4 } });
      return;
    }
    if (!mine) return;
    // Essaie les actions possibles : le serveur refuse celles qui ne conviennent pas à la case.
    for (const act of [{ type: 'answer', answer: { choice: 0, sequence: [0, 1, 2, 3], reactionMs: 300 } }, { type: 'go' }, { type: 'pick', value: 0 }, { type: 'guess', value: 'plus' }]) {
      if ((await fx(act)).ok) return;
    }
  }

  private async game(g: any, turn: number) {
    const send = (act: unknown) => this.call('player:game', { actionId: action(), turn, act });
    const play = (act: unknown) => send({ type: 'play', act });
    if (g.gives.some((x: any) => x.giver === this.id)) { await send({ type: 'give', to: this.other() }); return; }
    if (g.gives.length) return;
    const v = g.view, p = this.priv?.game;
    if (!v || !p && g.id !== 'pyramide') return;
    switch (g.id) {
      case 'quiz': if (v.phase === 'question' && !v.answered.includes(this.id)) await play({ choice: this.index % 4 }); break;
      case 'jamais': if (v.phase === 'vote' && !p.vote) await play({ vote: this.index % 3 ? 'deja' : 'jamais' }); break;
      case 'imposteur':
        if (v.phase === 'clues' && v.order[v.speaker] === this.id) await play({ done: true });
        else if (v.phase === 'vote' && !v.voted.includes(this.id)) await play({ vote: v.candidates.find((c: string) => c !== this.id) });
        break;
      case 'tribunal':
        if (v.phase === 'pick' && !p.judge && !p.submitted) await play({ card: p.hand[0].id });
        else if (v.phase === 'judge' && p.judge) await play({ pick: 0 });
        break;
      case 'roulette': if (v.phase === 'bet' && !p.locked) await play({ bets: [{ kind: 'plein', numbers: [this.index], stake: 1 }, { kind: 'cheval', numbers: [this.index + 1, this.index + 4], stake: 1 }] }); break;
      case 'pmu': if (v.phase === 'pick' && !p.pick) await play({ horse: this.index % 4, cards: [{ rank: 2 + (this.index % 12), suit: 0 }, { rank: 2 + (this.index % 12), suit: 1 }] }); break;
      case 'nonante':
        if (!p.myTurn) break;
        { const c = p.hand.find((x: any) => x.legal.length); await play(c ? { card: c.id, choice: c.legal[0] ?? undefined } : { giveUp: true }); }
        break;
      case 'pyramide': if (v.phase === 'choose' && v.active === this.id) await play({ slot: v.slots.findIndex((x: any) => !x.card), color: 'rouge' }); break;
      case 'carre':
        if (v.phase === 'announce' && !p.answered) await play(this.index % 3 ? { claim: { target: this.other(), slot: 0 } } : { pass: true });
        else if (v.phase === 'decide' && p.mustDecide) await play({ verdict: this.index % 2 ? 'menteur' : 'crois' });
        break;
    }
  }
}
