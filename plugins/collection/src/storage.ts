import { decode } from './model.ts';
import type { Library } from './model.ts';

export interface Slot { read(): Promise<string | null>; write(text: string): Promise<void> }

/** One discrete edit at a time. An acknowledgement, not an optimistic render, makes it current. */
export class CollectionStore {
  private readonly slot: Slot;
  private previous: Library | null = null;
  private writing = false;
  value: Library;
  private constructor(slot: Slot, value: Library) { this.slot = slot; this.value = value; }
  static async open(slot: Slot) { return new CollectionStore(slot, decode(await slot.read())); }
  async change(edit: (doc: Library) => Library): Promise<boolean> {
    return this.save(edit(this.value), false);
  }
  async undo(): Promise<boolean> { return this.previous !== null && this.save(this.previous, true); }
  private async save(next: Library, undo: boolean): Promise<boolean> {
    if (this.writing) throw new Error('正在保存，请稍后再试。');
    if (next === this.value) return false;
    const text = JSON.stringify(next);
    this.writing = true;
    try {
      await this.slot.write(text);
      this.previous = undo ? null : this.value;
      this.value = next;
      return true;
    } finally { this.writing = false; }
  }
}
