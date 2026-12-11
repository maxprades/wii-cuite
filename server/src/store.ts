import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RoomSnapshot } from './room.ts';

/**
 * Persistance légère adaptée à une soirée : un fichier JSON par salle,
 * réécrit à chaque changement (écriture dans un fichier temporaire puis
 * renommage, pour ne jamais laisser un instantané à moitié écrit).
 */
export class RoomStore {
  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  private file(code: string) {
    return join(this.dir, `${code}.json`);
  }

  save(snap: RoomSnapshot) {
    const tmp = `${this.file(snap.code)}.tmp`;
    writeFileSync(tmp, JSON.stringify(snap));
    renameSync(tmp, this.file(snap.code));
  }

  remove(code: string) {
    rmSync(this.file(code), { force: true });
  }

  loadAll(): RoomSnapshot[] {
    const out: RoomSnapshot[] = [];
    for (const f of readdirSync(this.dir)) {
      if (!/^[A-Z]{4}\.json$/.test(f)) continue;
      try {
        const snap = JSON.parse(readFileSync(join(this.dir, f), 'utf8')) as RoomSnapshot;
        if (snap.format === 1) out.push(snap);
      } catch (e) {
        console.warn(`Instantané illisible ignoré : ${f} (${(e as Error).message})`);
      }
    }
    return out;
  }
}
