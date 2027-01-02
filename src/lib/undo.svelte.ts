/** Short messages at the bottom of the screen. They wait while a finger or pointer is on them, and can be pushed aside. */
import type { GlyphName } from '$lib/ui/icons';

export interface UndoToast {
  label: string;
  durationMs?: number;
  onUndo?: () => void;
  /** A button other than Undo. */
  action?: { label: string; run: () => void };
  icon?: GlyphName;
}
export interface Toast { id: number; label: string; lasts: number; icon: GlyphName; action?: { label: string; run: () => void } }

let nextId = 1;
class Toasts {
  items = $state<Toast[]>([]);
  /** Nothing is taken away from under a hand. */
  held = $state(false);
  #clocks = new Map<number, { timer: ReturnType<typeof setTimeout>; ends: number }>();

  show(t: UndoToast): void {
    const action = t.onUndo ? { label: 'Undo', run: t.onUndo } : t.action;
    const toast = { id: nextId++, label: t.label, lasts: t.durationMs ?? (action ? 7000 : 3500), icon: t.icon ?? (t.onUndo ? 'undo' : 'check'), action } satisfies Toast;
    // The same message twice in a row is one message, and an undo always belongs to the last change.
    this.items = [...this.items.filter((item) => item.label !== toast.label && !(item.action?.label === 'Undo' && action?.label === 'Undo')), toast].slice(-3);
    for (const [id, clock] of this.#clocks) if (!this.items.some((item) => item.id === id)) { clearTimeout(clock.timer); this.#clocks.delete(id); }
    if (this.held) this.#clocks.set(toast.id, { timer: setTimeout(() => undefined), ends: toast.lasts }); else this.#wind(toast.id, toast.lasts);
  }
  dismiss(id: number): void {
    clearTimeout(this.#clocks.get(id)?.timer); this.#clocks.delete(id);
    this.items = this.items.filter((t) => t.id !== id);
    if (!this.items.length) this.held = false;
  }
  clear(): void { for (const { id } of this.items) this.dismiss(id); }
  hold(): void {
    if (this.held) return;
    this.held = true;
    const now = Date.now();
    for (const clock of this.#clocks.values()) { clearTimeout(clock.timer); clock.ends -= now; }
  }
  release(): void {
    if (!this.held) return;
    this.held = false;
    for (const [id, { ends }] of this.#clocks) this.#wind(id, Math.max(600, ends));
  }
  #wind(id: number, ms: number): void { this.#clocks.set(id, { timer: setTimeout(() => this.dismiss(id), ms), ends: Date.now() + ms }); }
}
export const toasts = new Toasts();
export const showUndoToast = (t: UndoToast): void => toasts.show(t);
export const currentToast = (): Toast | null => toasts.items.at(-1) ?? null;
export const dismissUndoToast = (): void => toasts.clear();
