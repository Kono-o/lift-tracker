<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import {
    db,
    formatDbError,
    type Routine,
    type RoutineWithOwner,
    type UserRoutineListItem,
  } from '$lib/db';
  import { runDbActivityBatch } from '$lib/dbActivity';
  import GeneratedAvatar from '$lib/components/GeneratedAvatar.svelte';
  import ConfirmDeletePopup from '$lib/components/ConfirmDeletePopup.svelte';
  import { listItemSlideIn, listItemSlideOut } from '$lib/menuTransitions';
  import { touchReorder } from '$lib/touchReorder';
  import { hapticLight, hapticMedium, hapticPlace, hapticWarning } from '$lib/haptics';
  import {
    ArrowLeft,
    Plus,
    Pencil,
    Trash2,
    Bookmark,
    Copy,
    Check,
    Download,
    BookmarkX,
    Upload,
  } from '@lucide/svelte';

  let {
    onBack = () => {},
    onEditRoutine = (_routineId: string) => {},
    onViewRoutine = (_routineId: string) => {},
    onDownload = (_routineId: string) => {},
    /** Called after a successful import + activate so parent can refresh templates. */
    onImported = (_routineId: string) => {},
    onActivate = (_routineId: string) => {},
    onListChange = (_list: UserRoutineListItem[], _activeId: string | null) => {},
    currentUserId = '',
    activeRoutineId = $bindable<string | null>(null),
    initialList = [] as UserRoutineListItem[],
    initialAllRoutines = [] as RoutineWithOwner[],
    initialBookmarkIds = [] as string[],
  }: {
    onBack?: () => void;
    onEditRoutine?: (routineId: string) => void;
    onViewRoutine?: (routineId: string) => void;
    onDownload?: (routineId: string) => void;
    onImported?: (routineId: string) => void;
    onActivate?: (routineId: string) => void;
    onListChange?: (list: UserRoutineListItem[], activeId: string | null) => void;
    currentUserId?: string;
    activeRoutineId?: string | null;
    initialList?: UserRoutineListItem[];
    initialAllRoutines?: RoutineWithOwner[];
    initialBookmarkIds?: string[];
  } = $props();

  /** Local source of truth while menu is open — never clobber from stale parent props. */
  // The props seed local state once when the menu is created; later parent prop
  // updates must not overwrite in-progress edits, so the reads are intentionally
  // untracked.
  let myList = $state<UserRoutineListItem[]>(untrack(() => [...initialList]));
  let allRoutines = $state<RoutineWithOwner[]>(
    untrack(() =>
      currentUserId
        ? initialAllRoutines.filter((r) => r.user_id !== currentUserId)
        : [...initialAllRoutines],
    ),
  );
  let bookmarks = $state<Set<string>>(untrack(() => new Set(initialBookmarkIds)));
  let busyAction = $state<string | null>(null);
  let errorMsg = $state<string | null>(null);
  let renamingId = $state<string | null>(null);
  let renameValue = $state('');
  let renameInputEl = $state<HTMLInputElement | undefined>(undefined);
  let selectedAllId = $state<string | null>(null);
  let loading = $state(untrack(() => initialList.length === 0));

  /** Stable each keys so temp→real id swaps don't remount/flash rows. */
  let routineListKeyById = $state<Record<string, string>>(
    untrack(() => Object.fromEntries(initialList.map((r) => [r.id, r.id]))),
  );
  let suppressListEnterAnim = $state(false);
  function routineListKey(id: string): string {
    return routineListKeyById[id] ?? id;
  }
  function rememberRoutineKey(id: string, key: string = id) {
    if (routineListKeyById[id] === key) return;
    routineListKeyById = { ...routineListKeyById, [id]: key };
  }
  function promoteRoutineKey(fromId: string, toId: string) {
    if (fromId === toId) return;
    const key = routineListKeyById[fromId] ?? fromId;
    const next = { ...routineListKeyById };
    delete next[fromId];
    next[toId] = key;
    routineListKeyById = next;
  }
  function forgetRoutineKey(id: string) {
    if (!(id in routineListKeyById)) return;
    const next = { ...routineListKeyById };
    delete next[id];
    routineListKeyById = next;
  }
  function withSuppressedListEnter(run: () => void) {
    suppressListEnterAnim = true;
    run();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        suppressListEnterAnim = false;
      });
    });
  }
  function listRowIn(node: Element) {
    if (suppressListEnterAnim) return { duration: 0 };
    return listItemSlideIn(node);
  }
  function listRowOut(_node: Element) {
    // Instant remove — long outros stack as ghosts when adding/deleting quickly.
    return { duration: 0 };
  }

  let refreshTimer: ReturnType<typeof setInterval> | null = null;
  let destroyed = false;
  /**
   * Bumped on every local list mutation. In-flight reloads that started before the
   * bump must not apply — that was flashing deleted/old rows after create/delete.
   */
  let listGen = 0;

  /** Single-press delete: popup confirm anchored to the pressed button. */
  let deleteConfirmOpen = $state(false);
  let deleteConfirmId = $state<string | null>(null);
  let deleteConfirmAnchorEl = $state<HTMLElement | null>(null);
  const deleteConfirmItem = $derived(
    deleteConfirmId ? myList.find((r) => r.id === deleteConfirmId) ?? null : null,
  );

  function openDeleteConfirm(e: Event, id: string) {
    e.stopPropagation();
    if (busyAction !== null) return;
    if (id.startsWith('temp-')) return;
    deleteConfirmAnchorEl = e.currentTarget as HTMLElement | null;
    deleteConfirmId = id;
    deleteConfirmOpen = true;
  }

  function bumpListGen(): number {
    listGen += 1;
    return listGen;
  }

  const ROW_TOTAL = 40;
  /** Index into ownedRoutines (not myList — bookmarks break 1:1 mapping). */
  let draggedOwnedIndex = $state<number | null>(null);
  let dragOverOwnedIndex = $state<number | null>(null);
  let routineListBody = $state<HTMLDivElement | undefined>();
  let routineRowDragged = $state(false);
  /** True while a reorder is persisting; periodic reloads must not clobber it. */
  let reorderBusy = false;

  const ownedRoutines = $derived(myList.filter((r) => r.source === 'owned'));
  const canDeleteOwned = $derived(ownedRoutines.length > 1);

  /** Community routines grouped by owner for tree UI (one avatar/username line per user). */
  type UserRoutineGroup = {
    user_id: string;
    username: string;
    avatar_seed: string | null;
    routines: RoutineWithOwner[];
  };

  const allUsersGrouped = $derived.by((): UserRoutineGroup[] => {
    const order: string[] = [];
    const map = new Map<string, UserRoutineGroup>();
    for (const r of allRoutines) {
      // Already in your list as a bookmark — hide from discovery
      if (bookmarks.has(r.id)) continue;
      let g = map.get(r.user_id);
      if (!g) {
        g = {
          user_id: r.user_id,
          username: r.owner_username || 'unknown',
          avatar_seed: r.owner_avatar_seed ?? null,
          routines: [],
        };
        map.set(r.user_id, g);
        order.push(r.user_id);
      }
      g.routines.push(r);
    }
    // Drop empty user groups; stable username order
    return order
      .map((id) => map.get(id)!)
      .filter((g) => g.routines.length > 0)
      .sort((a, b) => a.username.localeCompare(b.username));
  });

  function emitListChange() {
    onListChange(myList, activeRoutineId);
  }

  function dragShift(draggedIdx: number | null, overIdx: number | null, itemIdx: number): number {
    if (draggedIdx == null || overIdx == null || draggedIdx === overIdx) return 0;
    if (itemIdx === draggedIdx) return 0;
    if (draggedIdx < overIdx) {
      if (itemIdx > draggedIdx && itemIdx <= overIdx) return -ROW_TOTAL;
    } else {
      if (itemIdx >= overIdx && itemIdx < draggedIdx) return ROW_TOTAL;
    }
    return 0;
  }

  /** Drop target from real owned-row geometry. Rows sit inside .list-row-shell. */
  function computeOwnedDropIndex(e: DragEvent, container: HTMLElement, ownedCount: number): number {
    if (ownedCount <= 0) return 0;
    const maxIndex = ownedCount - 1;
    const ownedRows = Array.from(
      container.querySelectorAll<HTMLElement>('[data-list-row][data-routine-source="owned"]'),
    ).filter((el) => el.getClientRects().length > 0);

    if (ownedRows.length > 0) {
      const y = e.clientY;
      for (let i = 0; i < ownedRows.length; i++) {
        const r = ownedRows[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) return Math.max(0, Math.min(maxIndex, i));
      }
      return Math.max(0, Math.min(maxIndex, ownedRows.length - 1));
    }
    const rect = container.getBoundingClientRect();
    const y = e.clientY - rect.top + container.scrollTop;
    const idx = Math.floor(y / ROW_TOTAL);
    return Math.max(0, Math.min(maxIndex, idx));
  }

  function handleDragStart(e: DragEvent, _listIndex: number, item: UserRoutineListItem) {
    if (item.source !== 'owned' || item.id.startsWith('temp-')) {
      e.preventDefault();
      return;
    }
    const t = e.target as HTMLElement | null;
    if (t?.closest?.('button, input, a, [data-no-drag], .touch-reorder--engaged')) {
      e.preventDefault();
      return;
    }
    const ownedIdx = ownedRoutines.findIndex((r) => r.id === item.id);
    if (ownedIdx < 0) {
      e.preventDefault();
      return;
    }
    draggedOwnedIndex = ownedIdx;
    dragOverOwnedIndex = ownedIdx;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', item.id);
    }
  }

  function handleDragOver(e: DragEvent) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    if (!routineListBody || draggedOwnedIndex === null) return;
    const idx = computeOwnedDropIndex(e, routineListBody, ownedRoutines.length);
    if (dragOverOwnedIndex !== idx) dragOverOwnedIndex = idx;
  }

  async function commitOwnedRoutineReorder(from: number, targetIndex: number) {
    if (reorderBusy) return;
    const ownedAll = [...ownedRoutines];
    if (from < 0 || from >= ownedAll.length || targetIndex < 0 || targetIndex >= ownedAll.length) {
      return;
    }
    if (from === targetIndex) {
      void hapticLight();
      return;
    }

    const nextOwned = [...ownedAll];
    const [moved] = nextOwned.splice(from, 1);
    if (!moved || moved.source !== 'owned') {
      // Bad splice would insert undefined and look like a deleted row
      return;
    }
    nextOwned.splice(targetIndex, 0, moved);

    const bookmarked = myList.filter((r) => r.source === 'bookmarked');
    myList = [...nextOwned, ...bookmarked];
    emitListChange();

    const orders = nextOwned
      .filter((r) => !r.id.startsWith('temp-'))
      .map((r, i) => ({ id: r.id, display_order: i }));
    if (orders.length === 0) return;
    reorderBusy = true;
    let failed: unknown = null;
    try {
      await runDbActivityBatch(() => db.updateRoutineDisplayOrders(orders));
    } catch (err) {
      failed = err;
    } finally {
      reorderBusy = false;
    }
    if (failed) {
      console.error('Failed to persist routine reorder', failed);
      errorMsg = 'Failed to reorder routines';
      // Reload only after the flag clears, otherwise reloadList skips it.
      await reloadList();
      void hapticWarning();
      return;
    }
    void hapticPlace();
  }

  async function handleDrop(e: DragEvent) {
    e.preventDefault();
    dragOverOwnedIndex = null;
    if (draggedOwnedIndex === null || !routineListBody) {
      draggedOwnedIndex = null;
      return;
    }
    const from = draggedOwnedIndex;
    draggedOwnedIndex = null;
    await commitOwnedRoutineReorder(from, computeOwnedDropIndex(e, routineListBody, ownedRoutines.length));
  }

  async function handleTouchDrop(from: number, to: number) {
    draggedOwnedIndex = null;
    dragOverOwnedIndex = null;
    await commitOwnedRoutineReorder(from, to);
  }

  function handleDragEnd() {
    const wasDragging = draggedOwnedIndex !== null;
    draggedOwnedIndex = null;
    dragOverOwnedIndex = null;
    if (wasDragging) {
      routineRowDragged = true;
      setTimeout(() => { routineRowDragged = false; }, 100);
    }
  }

  // A refresh must never overwrite rows the user is holding or a reorder that
  // has not landed on the server yet — the stale list looks like a lost row.
  function listIsMutable() {
    return busyAction !== null || reorderBusy || draggedOwnedIndex !== null;
  }

  async function reloadList() {
    // Don't clobber in-flight copy/create/delete optimistic rows
    if (listIsMutable()) return;
    const gen = listGen;
    try {
      const list = await db.getUserRoutineList();
      if (destroyed || listIsMutable() || gen !== listGen) return;
      // Preserve in-progress pending rows (should be none when busy is null, but be safe)
      const pending = myList.filter(
        (r) =>
          r.id.startsWith('temp-') ||
          r.name.startsWith('COPYING ') ||
          r.name.startsWith('IMPORTING '),
      );
      const serverIds = new Set(list.map((r) => r.id));
      const next = [
        ...list,
        ...pending.filter((p) => !serverIds.has(p.id)),
      ];
      withSuppressedListEnter(() => {
        let keys = { ...routineListKeyById };
        for (const r of next) {
          if (!keys[r.id]) keys[r.id] = r.id;
        }
        routineListKeyById = keys;
        myList = next;
      });
      bookmarks = new Set(list.filter((r) => r.source === 'bookmarked').map((r) => r.id));
      emitListChange();
    } catch (e) {
      console.error('reloadList', e);
    }
  }

  async function loadAllUsersSection() {
    if (listIsMutable()) return;
    const gen = listGen;
    try {
      const [routines, bm] = await Promise.all([
        db.getAllUsersAndRoutines(),
        db.getUserBookmarks(),
      ]);
      if (destroyed || listIsMutable() || gen !== listGen) return;
      allRoutines = currentUserId
        ? routines.filter((r) => r.user_id !== currentUserId)
        : routines;
      // Don't overwrite bookmark set during copy; only refresh when idle
      bookmarks = new Set(bm.map((b) => b.routine_id));
      if (myList.some((r) => r.source === 'bookmarked')) {
        await reloadList();
      }
    } catch (e) {
      errorMsg = 'Failed to load community routines';
      console.error('loadAllUsersSection', e);
    }
  }

  async function loadAll() {
    const hadRows = myList.length > 0;
    if (!hadRows) loading = true;
    errorMsg = null;
    const gen = listGen;
    try {
      const list = await db.getUserRoutineList();
      if (destroyed || gen !== listGen || busyAction !== null) return;
      withSuppressedListEnter(() => {
        let keys: Record<string, string> = {};
        for (const r of list) keys[r.id] = r.id;
        routineListKeyById = keys;
        myList = list;
      });
      bookmarks = new Set(list.filter((r) => r.source === 'bookmarked').map((r) => r.id));
      emitListChange();
      await loadAllUsersSection();
    } catch (e) {
      errorMsg = 'Failed to load routines';
      console.error('loadAll', e);
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    // Prefer soft refresh when parent already preloaded — avoids empty→full flash
    if (initialList.length > 0) {
      void reloadList();
      void loadAllUsersSection();
    } else {
      void loadAll();
    }
    refreshTimer = setInterval(() => {
      if (busyAction !== null) return;
      void loadAllUsersSection();
    }, 15000);
  });

  onDestroy(() => {
    destroyed = true;
    if (refreshTimer) clearInterval(refreshTimer);
  });

  async function addRoutine() {
    if (busyAction !== null) return;
    errorMsg = null;
    busyAction = 'create';
    bumpListGen();
    const optimistic: UserRoutineListItem = {
      id: 'temp-' + Date.now(),
      user_id: currentUserId,
      name: 'NEW ROUTINE',
      created_at: '',
      template_count: 0,
      source: 'owned',
      is_readonly: false,
    };
    rememberRoutineKey(optimistic.id, optimistic.id);
    myList = [...myList, optimistic];
    emitListChange();
    try {
      const r = await runDbActivityBatch(() => db.createRoutine('NEW ROUTINE'));
      if (destroyed) return;
      // Replace optimistic row in place (same position); never full-list swap
      const stillThere = myList.some((x) => x.id === optimistic.id);
      if (stillThere) {
        promoteRoutineKey(optimistic.id, r.id);
        myList = myList.map((x) =>
          x.id === optimistic.id
            ? { ...r, source: 'owned' as const, is_readonly: false }
            : x,
        );
      } else if (!myList.some((x) => x.id === r.id)) {
        rememberRoutineKey(r.id, r.id);
        myList = [...myList, { ...r, source: 'owned' as const, is_readonly: false }];
      }
      emitListChange();
      renameRoutine(r.id);
    } catch (e) {
      forgetRoutineKey(optimistic.id);
      myList = myList.filter((x) => x.id !== optimistic.id);
      emitListChange();
      errorMsg = 'Failed to create routine';
      console.error(e);
    } finally {
      busyAction = null;
    }
  }

  function renameRoutine(id: string) {
    const r = myList.find((r) => r.id === id);
    if (!r || r.source !== 'owned') return;
    renamingId = id;
    renameValue = r.name ?? '';
    void tick().then(() => {
      if (renamingId !== id) return;
      renameInputEl?.focus();
      renameInputEl?.select();
    });
  }

  async function saveRename(id: string) {
    const item = myList.find((r) => r.id === id);
    if (!item || item.source !== 'owned') {
      renamingId = null;
      return;
    }
    const value = renameValue.trim().toUpperCase() || item.name;
    const prev = item.name;
    myList = myList.map((r) => (r.id === id ? { ...r, name: value } : r));
    emitListChange();
    try {
      await runDbActivityBatch(() => db.renameRoutine(id, value));
    } catch (e) {
      myList = myList.map((r) => (r.id === id ? { ...r, name: prev } : r));
      emitListChange();
      console.error(e);
    } finally {
      renamingId = null;
      renameValue = '';
    }
  }

  async function deleteOwnedRoutine(id: string) {
    if (busyAction !== null) return;
    const item = myList.find((r) => r.id === id);
    if (!item || item.source !== 'owned') return;
    if (item.id.startsWith('temp-')) return;
    if (ownedRoutines.length <= 1) {
      errorMsg = 'Keep at least one owned routine, or create a new one first';
      return;
    }
    errorMsg = null;
    busyAction = 'delete:' + id;
    bumpListGen();
    const snapshot = [...myList];
    const prevActive = activeRoutineId;
    // Optimistic remove first so UI never waits on network with the old row
    forgetRoutineKey(id);
    myList = myList.filter((r) => r.id !== id);
    emitListChange();

    try {
      if (activeRoutineId === id) {
        const nextOwned = myList.find((r) => r.source === 'owned' && !r.id.startsWith('temp-'));
        const nextAny = myList.find((r) => !r.id.startsWith('temp-'));
        const nextActive = nextOwned?.id ?? nextAny?.id ?? null;
        activeRoutineId = nextActive;
        emitListChange();
        if (nextActive) {
          await runDbActivityBatch(() => db.setActiveRoutine(nextActive));
          onActivate(nextActive);
        } else {
          await runDbActivityBatch(() => db.setActiveRoutine(null));
        }
      }
      await runDbActivityBatch(() => db.deleteRoutine(id));
      // Ensure deleted id stays gone even if something partial reappeared
      if (myList.some((r) => r.id === id)) {
        forgetRoutineKey(id);
        myList = myList.filter((r) => r.id !== id);
        emitListChange();
      }
    } catch (e) {
      const activeChanged = activeRoutineId !== prevActive;
      myList = snapshot;
      activeRoutineId = prevActive;
      // restore keys for snapshot rows
      let keys = { ...routineListKeyById };
      for (const r of snapshot) keys[r.id] = keys[r.id] ?? r.id;
      routineListKeyById = keys;
      emitListChange();
      errorMsg = 'Failed to delete routine';
      console.error(e);
      if (activeChanged) {
        const restored = await restoreActiveRoutine(prevActive);
        if (!restored) {
          errorMsg = 'Failed to delete routine — active routine could not be restored.';
        }
      }
    } finally {
      busyAction = null;
      void hapticMedium();
    }
  }

  /** Bookmarked routines: remove from list only — never delete source. */
  async function removeBookmark(routineId: string) {
    if (busyAction !== null) return;
    errorMsg = null;
    busyAction = 'unbookmark:' + routineId;
    bumpListGen();
    const snapshot = [...myList];
    const prevActive = activeRoutineId;
    const wasActive = activeRoutineId === routineId;
    forgetRoutineKey(routineId);
    myList = myList.filter((r) => !(r.source === 'bookmarked' && r.id === routineId));
    bookmarks.delete(routineId);
    bookmarks = new Set(bookmarks);
    emitListChange();

    try {
      if (wasActive) {
        const nextOwned = myList.find((r) => r.source === 'owned' && !r.id.startsWith('temp-'));
        const nextAny = myList.find((r) => !r.id.startsWith('temp-'));
        const nextActive = nextOwned?.id ?? nextAny?.id ?? null;
        activeRoutineId = nextActive;
        emitListChange();
        if (nextActive) {
          await runDbActivityBatch(() => db.setActiveRoutine(nextActive));
          onActivate(nextActive);
        } else {
          await runDbActivityBatch(() => db.setActiveRoutine(null));
        }
      }
      await runDbActivityBatch(() => db.removeBookmarkFromList(routineId));
    } catch (e) {
      const activeChanged = activeRoutineId !== prevActive;
      myList = snapshot;
      bookmarks.add(routineId);
      bookmarks = new Set(bookmarks);
      activeRoutineId = prevActive;
      emitListChange();
      errorMsg = 'Failed to remove bookmark';
      console.error(e);
      if (activeChanged) {
        const restored = await restoreActiveRoutine(prevActive);
        if (!restored) {
          errorMsg = 'Failed to remove bookmark — active routine could not be restored.';
        }
      }
    } finally {
      busyAction = null;
    }
  }

  /**
   * Best-effort compensation when a destructive routine action failed after the
   * active routine had already been switched. Keeps server and local state aligned.
   */
  async function restoreActiveRoutine(prevActive: string | null): Promise<boolean> {
    try {
      await runDbActivityBatch(() => db.setActiveRoutine(prevActive));
      if (prevActive) onActivate(prevActive);
      return true;
    } catch (e) {
      console.error('Failed to restore previous active routine', e);
      return false;
    }
  }

  async function activateRoutine(id: string) {    if (busyAction !== null) return;
    if (id.startsWith('temp-')) return;
    busyAction = id;
    errorMsg = null;
    const prevActive = activeRoutineId;
    activeRoutineId = id;
    emitListChange();
    try {
      await runDbActivityBatch(() => db.setActiveRoutine(id));
      onActivate(id);
    } catch (e) {
      activeRoutineId = prevActive;
      emitListChange();
      errorMsg = 'Failed to activate routine';
      console.error(e);
    } finally {
      busyAction = null;
    }
  }

  async function toggleBookmark(routineId: string) {
    errorMsg = null;
    const wasBookmarked = bookmarks.has(routineId);
    if (wasBookmarked) {
      await removeBookmark(routineId);
      return;
    }
    // Optimistic add
    bookmarks.add(routineId);
    bookmarks = new Set(bookmarks);
    const community = allRoutines.find((r) => r.id === routineId);
    if (community) {
      const optimistic: UserRoutineListItem = {
        id: community.id,
        user_id: community.user_id,
        name: community.name,
        created_at: community.created_at,
        template_count: community.template_count ?? 0,
        source: 'bookmarked',
        is_readonly: true,
        owner_username: community.owner_username,
        owner_avatar_seed: community.owner_avatar_seed,
      };
      if (!myList.some((r) => r.id === routineId)) {
        myList = [...myList, optimistic];
        emitListChange();
      }
    }
    try {
      await runDbActivityBatch(() => db.bookmarkRoutine(routineId));
      await reloadList();
    } catch (e) {
      bookmarks.delete(routineId);
      bookmarks = new Set(bookmarks);
      myList = myList.filter((r) => !(r.source === 'bookmarked' && r.id === routineId));
      emitListChange();
      errorMsg = 'Failed to bookmark routine';
      console.error(e);
    }
  }

  /** Status label while copy/import runs, e.g. "COPYING [PUSH PULL]…" */
  function pendingActionLabel(kind: 'COPYING' | 'IMPORTING', rawName: string): string {
    const n = (rawName || 'ROUTINE').trim().toUpperCase() || 'ROUTINE';
    return `${kind} [${n}]…`;
  }

  /** Best-effort name from a routine file before full import (JSON or legacy CSV). */
  function peekRoutineNameFromText(text: string): string {
    const t = String(text ?? '').replace(/^\uFEFF/, '').trim();
    if (!t) return 'ROUTINE';
    if (t.startsWith('{')) {
      try {
        const j = JSON.parse(t) as { meta?: { name?: string }; name?: string };
        const n = j?.meta?.name ?? j?.name;
        if (n != null && String(n).trim()) return String(n).trim();
      } catch {
        /* fall through */
      }
    }
    const m = t.match(/^#\s*name\s*,\s*(.+)$/im);
    if (m) {
      let v = m[1].trim();
      if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
        v = v.slice(1, -1).replace(/""/g, '"');
      }
      if (v) return v;
    }
    return 'ROUTINE';
  }

  async function copyRoutine(routineId: string) {
    if (busyAction !== null) return;
    errorMsg = null;
    const wasBookmarked =
      bookmarks.has(routineId) ||
      myList.some((r) => r.id === routineId && r.source === 'bookmarked');
    const existingBm = myList.find((r) => r.id === routineId && r.source === 'bookmarked');
    const sourceRow = myList.find((r) => r.id === routineId);
    const sourceName = sourceRow?.name ?? existingBm?.name ?? 'ROUTINE';
    const snapshot = [...myList];
    const bookmarksSnapshot = new Set(bookmarks);
    const prevActive = activeRoutineId;
    const tempId = 'temp-copy-' + Date.now();
    busyAction = 'copy:' + routineId;

    const pendingRow: UserRoutineListItem = {
      id: tempId,
      user_id: currentUserId,
      name: pendingActionLabel('COPYING', sourceName),
      created_at: '',
      template_count: 0,
      source: 'owned',
      is_readonly: false,
    };
    rememberRoutineKey(tempId, tempId);

    if (existingBm) {
      // Replace the bookmarked row in place (no extra row)
      promoteRoutineKey(routineId, tempId);
      myList = myList.map((r) =>
        r.id === routineId
          ? {
              ...pendingRow,
              created_at: r.created_at,
              template_count: r.template_count ?? 0,
              display_order: r.display_order,
            }
          : r,
      );
      bookmarks.delete(routineId);
      bookmarks = new Set(bookmarks);
      if (activeRoutineId === routineId) activeRoutineId = tempId;
    } else {
      // Duplicate owned (or other): insert COPYING… right after the source row
      const srcIdx = myList.findIndex((r) => r.id === routineId);
      if (srcIdx >= 0) {
        const src = myList[srcIdx];
        pendingRow.template_count = src.template_count ?? 0;
        myList = [
          ...myList.slice(0, srcIdx + 1),
          pendingRow,
          ...myList.slice(srcIdx + 1),
        ];
      } else {
        myList = [...myList, pendingRow];
      }
    }
    emitListChange();

    let bookmarkRemovalFailed = false;
    try {
      // Don't nest under extra busy guards; copy is the slow path
      const result = (await db.copyRoutine(routineId)) as Routine & {
        source_name: string;
        source_username: string;
      };

      if (wasBookmarked) {
        try {
          await db.removeBookmarkFromList(routineId);
        } catch (e) {
          console.error('Failed to remove bookmark after copy', e);
          // The copy succeeded, but the bookmark still exists server-side. Keep it
          // visible locally instead of pretending it was removed.
          bookmarkRemovalFailed = true;
          errorMsg = 'Routine copied, but the bookmark could not be removed.';
        }
      }

      const ownedItem: UserRoutineListItem = {
        ...result,
        source: 'owned',
        is_readonly: false,
      };
      // Swap COPYING row → real owned routine (keep position)
      promoteRoutineKey(tempId, result.id);
      myList = myList
        .map((r) => (r.id === tempId ? ownedItem : r))
        .filter((r) => !(r.source === 'bookmarked' && r.id === routineId));
      if (!myList.some((r) => r.id === result.id)) {
        rememberRoutineKey(result.id, result.id);
        myList = [...myList, ownedItem];
      }
      bookmarks.delete(routineId);
      bookmarks = new Set(bookmarks);
      if (bookmarkRemovalFailed) {
        bookmarks.add(routineId);
        bookmarks = new Set(bookmarks);
        if (existingBm && !myList.some((r) => r.source === 'bookmarked' && r.id === routineId)) {
          myList = [...myList, existingBm];
          rememberRoutineKey(routineId, routineId);
        }
      }
      emitListChange();

      // Clear busy *before* activate — activateRoutine no-ops while busyAction is set
      busyAction = null;
      await activateRoutine(result.id);
    } catch (e) {
      myList = snapshot;
      bookmarks = bookmarksSnapshot;
      activeRoutineId = prevActive;
      emitListChange();
      errorMsg = 'Failed to copy routine';
      console.error(e);
      busyAction = null;
    } finally {
      if (busyAction?.startsWith('copy:')) busyAction = null;
    }
  }

  function handleRowClick(routine: UserRoutineListItem) {
    if (routineRowDragged) return;
    if (busyAction !== null) return;
    if (routine.id.startsWith('temp-')) return;
    activateRoutine(routine.id);
  }

  /** Open routine editor (owned) or read-only view (bookmarked). */
  function handleEdit(routineId: string) {
    const item = myList.find((r) => r.id === routineId);
    if (!item || item.id.startsWith('temp-')) return;
    // Open editor immediately; activate/sync schedule in the background
    activeRoutineId = routineId;
    emitListChange();
    if (item.source === 'bookmarked') {
      onViewRoutine(routineId);
    } else {
      onEditRoutine(routineId);
    }
    if (busyAction === null) {
      void activateRoutine(routineId);
    }
  }

  /** List display: routine names always shown as [NAME] (or [NAME - USER] for bookmarks). */
  function displayRoutineName(routine: UserRoutineListItem): string {
    if (routine.source === 'bookmarked' && routine.owner_username) {
      return `[${routine.name} - ${routine.owner_username}]`.toUpperCase();
    }
    const n = (routine.name || 'ROUTINE').trim() || 'ROUTINE';
    return `[${n}]`.toUpperCase();
  }

  const activeRoutine = $derived(
    activeRoutineId ? myList.find((r) => r.id === activeRoutineId) ?? null : null,
  );
  const activeDownloadLabel = $derived(
    activeRoutine ? displayRoutineName(activeRoutine) : null,
  );

  let importInputEl = $state<HTMLInputElement | undefined>();

  function openImportPicker() {
    if (busyAction !== null) return;
    importInputEl?.click();
  }

  /**
   * Import a routine file (JSON v2 / legacy CSV) with the same optimistic UX as copy:
   * append IMPORTING NAME… row (breathe), batch-create, swap in real row, activate.
   */
  async function onImportFileChange(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (busyAction !== null) return;

    errorMsg = null;
    const snapshot = [...myList];
    const prevActive = activeRoutineId;
    const tempId = 'temp-import-' + Date.now();
    busyAction = 'import:' + tempId;

    let text = '';
    try {
      text = await file.text();
    } catch (err) {
      busyAction = null;
      errorMsg = 'Could not read file';
      console.error(err);
      return;
    }
    if (!String(text ?? '').trim()) {
      busyAction = null;
      errorMsg = 'File is empty';
      return;
    }

    const peekName = peekRoutineNameFromText(text);
    rememberRoutineKey(tempId, tempId);
    myList = [
      ...myList,
      {
        id: tempId,
        user_id: currentUserId,
        name: pendingActionLabel('IMPORTING', peekName),
        created_at: '',
        template_count: 0,
        source: 'owned' as const,
        is_readonly: false,
      },
    ];
    emitListChange();

    try {
      const result = await db.importRoutineFromText(text);
      const ownedItem: UserRoutineListItem = {
        ...result,
        source: 'owned',
        is_readonly: false,
      };
      promoteRoutineKey(tempId, result.id);
      myList = myList.map((r) => (r.id === tempId ? ownedItem : r));
      if (!myList.some((r) => r.id === result.id)) {
        rememberRoutineKey(result.id, result.id);
        myList = [...myList, ownedItem];
      }
      emitListChange();

      // Clear busy before activate (activate no-ops while busy)
      busyAction = null;
      await activateRoutine(result.id);
      onImported(result.id);
    } catch (err) {
      myList = snapshot;
      activeRoutineId = prevActive;
      emitListChange();
      errorMsg = formatDbError(err) || 'Failed to import routine';
      console.error('import routine failed', err);
      busyAction = null;
    } finally {
      if (busyAction?.startsWith('import:')) busyAction = null;
    }
  }
</script>

<div class="flex flex-col gap-3 min-h-0 flex-1">
  <div class="flex items-center gap-2 border-b border-app-outline-subtle pb-2 min-h-8">
    <button
      type="button"
      class="w-8 h-8 shrink-0 rounded-lg border border-app-outline-subtle bg-transparent text-app-fg-primary flex items-center justify-center"
      onclick={onBack}
      title="Go back"
    >
      <ArrowLeft class="app-icon-control" />
    </button>
    <span class="text-xs font-bold tracking-wider text-app-fg-secondary leading-none shrink-0">ROUTINES</span>
    <div class="flex-1 min-w-0"></div>
    <input
      bind:this={importInputEl}
      type="file"
      accept=".lift.json,application/json,.json,text/json,.csv,text/csv,text/plain,*/*"
      class="hidden"
      onchange={onImportFileChange}
    />
    {#if activeRoutineId}
      <button
        type="button"
        class="h-8 max-w-[min(100%,12rem)] shrink min-w-0 rounded-lg border border-app-outline-subtle bg-transparent text-app-fg-secondary hover:text-app-fg-primary hover:bg-app-surface-2 flex items-center justify-center gap-1.5 px-2 transition-colors"
        title={activeDownloadLabel
          ? `Export ${activeDownloadLabel} (.lift.json)`
          : 'Export selected routine (.lift.json)'}
        onclick={() => { if (activeRoutineId) onDownload?.(activeRoutineId); }}
        disabled={busyAction !== null}
      >
        <span class="text-app-micro font-bold tracking-wide truncate leading-none min-w-0 uppercase">
          {activeDownloadLabel ?? 'ROUTINE'}
        </span>
        <Upload class="app-icon-control shrink-0" />
      </button>
    {/if}
    <button
      type="button"
      class="h-8 shrink-0 rounded-lg border border-app-outline-subtle bg-transparent text-app-fg-secondary hover:text-app-fg-primary hover:bg-app-surface-2 flex items-center justify-center gap-1.5 px-2 transition-colors disabled:opacity-50"
      title="Import routine (.lift.json or legacy CSV)"
      onclick={openImportPicker}
      disabled={busyAction !== null}
    >
      <Download class="app-icon-control shrink-0" />
      <span class="text-app-micro font-bold tracking-wide leading-none shrink-0">IMPORT</span>
    </button>
  </div>

  {#if errorMsg}
    <div class="text-app-micro text-red-400 text-center">{errorMsg}</div>
  {/if}

  <!-- YOUR ROUTINES (owned + bookmarked) -->
  <div class="min-w-0">
    <div class="flex items-center gap-2 mb-1.5">
      <span class="text-app-micro uppercase tracking-[2px] text-app-fg-muted leading-none">YOUR ROUTINES</span>
    </div>

    {#if loading && myList.length === 0}
      <div class="text-app-micro text-app-fg-disabled text-center py-4">Loading…</div>
    {:else if myList.length === 0}
      <div class="text-app-micro text-app-fg-disabled text-center py-4">No routines yet</div>
    {:else}
      <div
        class="flex flex-col gap-1 min-w-0 overflow-x-hidden"
        role="list"
        bind:this={routineListBody}
        ondrop={handleDrop}
        ondragover={handleDragOver}
      >
        {#each myList as routine, index (routineListKey(routine.id))}
          {@const isActive = activeRoutineId === routine.id}
          {@const isOwned = routine.source === 'owned'}
          {@const isBookmarked = routine.source === 'bookmarked'}
          {@const isPending =
            routine.id.startsWith('temp-copy-') ||
            routine.id.startsWith('temp-import-') ||
            routine.name.startsWith('COPYING ') ||
            routine.name.startsWith('IMPORTING ')}
          {@const ownedIdx = isOwned ? ownedRoutines.findIndex((r) => r.id === routine.id) : -1}
          {@const tc = Number(routine.template_count) || 0}
          <div class="list-row-shell" in:listRowIn out:listRowOut>
          <div
            class="flex items-stretch gap-1 h-9 min-w-0 {isOwned && !isPending ? 'cursor-grab active:cursor-grabbing' : ''}"
            role="listitem"
            aria-roledescription="Reorderable routine"
            data-routine-source={routine.source}
            data-list-row
            style="transform: translateY({isOwned && !isPending && ownedIdx >= 0 ? dragShift(draggedOwnedIndex, dragOverOwnedIndex, ownedIdx) : 0}px); transition: transform 150ms ease; {draggedOwnedIndex !== null && ownedIdx === draggedOwnedIndex ? 'opacity: 0.25;' : ''}"
            draggable={isOwned && !isPending}
            ondragstart={(e) => handleDragStart(e, index, routine)}
            ondragend={handleDragEnd}
            use:touchReorder={{
              index: ownedIdx,
              container: () => routineListBody,
              rowCount: () => ownedRoutines.length,
              disabled: () => busyAction !== null || reorderBusy || !isOwned || isPending || ownedIdx < 0,
              filterRow: (el) => el.getAttribute('data-routine-source') === 'owned',
              onStart: (i) => {
                draggedOwnedIndex = i;
                dragOverOwnedIndex = i;
              },
              onOver: (i) => {
                if (dragOverOwnedIndex !== i) dragOverOwnedIndex = i;
              },
              onDrop: (from, to) => {
                void handleTouchDrop(from, to);
              },
              onCancel: () => {
                draggedOwnedIndex = null;
                dragOverOwnedIndex = null;
              },
            }}
          >
            <button
              type="button"
              class="w-6 h-9 shrink-0 flex items-center justify-center border rounded-md text-app-micro font-medium leading-none transition-colors {isActive ? '' : 'bg-app-surface-1 border-app-outline-subtle text-app-fg-secondary hover:border-app-outline hover:text-app-fg-secondary-strong'}"
              style={isActive ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary)` : ''}
              title={isActive ? 'Assigned' : undefined}
              aria-label={isActive ? `Assigned routine ${index + 1}` : `Routine ${index + 1}`}
              onclick={() => handleRowClick(routine)}
            >
              {#if isActive}
                <Check class="app-icon-small" strokeWidth={2.5} />
              {:else}
                {index + 1}
              {/if}
            </button>

            <div
              class="flex-1 h-9 min-w-0 px-1.5 border rounded-md text-xs flex items-center transition-colors cursor-pointer {isActive ? '' : 'bg-app-surface-0 border-app-outline-subtle hover:bg-app-surface-1 hover:border-app-outline'}"
              style={isActive ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary)` : ''}
              role="button"
              tabindex="0"
              onclick={() => handleRowClick(routine)}
              onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleRowClick(routine); } }}
            >
              <div class="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
                {#if isBookmarked}
                  <span class="shrink-0 inline-flex text-emerald-400" title="Bookmarked (live link)">
                    <Bookmark class="app-icon-small" fill="currentColor" strokeWidth={2} />
                  </span>
                {/if}

                {#if renamingId === routine.id && isOwned}
                  <div
                    class="flex items-center min-w-0 flex-1 font-medium text-xs uppercase leading-none"
                    style={isActive ? `color: var(--app-fg-primary)` : `color: var(--app-fg-secondary)`}
                  >
                    <span class="shrink-0 select-none">[</span>
                    <input
                      autocomplete="off"
                      class="font-medium bg-transparent border-0 p-0 m-0 focus:outline-none focus:ring-0 text-xs uppercase flex-1 min-w-0 truncate leading-none"
                      style={isActive ? `color: var(--app-fg-primary)` : `color: var(--app-fg-secondary)`}
                      bind:value={renameValue}
                      bind:this={renameInputEl}
                      onclick={(e) => e.stopPropagation()}
                      onmousedown={(e) => e.stopPropagation()}
                      onfocus={(e) => (e.currentTarget as HTMLInputElement).select()}
                      onkeydown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          saveRename(routine.id);
                        }
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          renamingId = null;
                          renameValue = '';
                        }
                      }}
                      onblur={() => saveRename(routine.id)}
                    />
                    <span class="shrink-0 select-none">]</span>
                  </div>
                {:else if routine.id.startsWith('temp-copy-') || routine.name.startsWith('COPYING ')}
                  <span
                    class="routine-copying-breathe font-medium text-xs flex-1 min-w-0 truncate leading-none uppercase {isActive ? 'text-app-fg-primary' : 'text-app-fg-secondary'}"
                    title={routine.name}
                  >{routine.name}</span>
                {:else if routine.id.startsWith('temp-import-') || routine.name.startsWith('IMPORTING ')}
                  <span
                    class="routine-copying-breathe font-medium text-xs flex-1 min-w-0 truncate leading-none uppercase {isActive ? 'text-app-fg-primary' : 'text-app-fg-secondary'}"
                    title={routine.name}
                  >{routine.name}</span>
                {:else}
                  <span
                    class="font-medium text-xs flex-1 min-w-0 truncate leading-none select-none uppercase {isActive ? 'text-app-fg-primary' : 'text-app-fg-secondary'} {isOwned ? 'cursor-text' : ''}"
                    role="button"
                    tabindex="0"
                    aria-label="Rename routine {displayRoutineName(routine)}"
                    title={isOwned ? 'Tap to rename' : displayRoutineName(routine)}
                    onclick={(e) => {
                      // Active owned row: single tap on the name renames it.
                      if (isOwned && isActive) {
                        e.stopPropagation();
                        renameRoutine(routine.id);
                      }
                    }}
                    ondblclick={(e) => {
                      e.stopPropagation();
                      if (isOwned) renameRoutine(routine.id);
                    }}
                    onkeydown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        if (isOwned) renameRoutine(routine.id);
                      }
                    }}
                  >{displayRoutineName(routine)}</span>
                {/if}

                <span
                  class="text-app-micro shrink-0 px-1.5 py-0.5 rounded-md border leading-none"
                  style={isActive
                    ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary);`
                    : `background-color: var(--app-surface-1); border-color: var(--app-outline); color: var(--app-fg-secondary);`}
                >
                  {tc} TEMPLATE{tc === 1 ? '' : 'S'}
                </span>

                {#if isActive}
                  {#if isOwned}
                    <button
                      type="button"
                      class="w-7 h-7 shrink-0 flex items-center justify-center rounded-md border transition-colors"
                      style="background-color: var(--app-surface-1); color: var(--app-fg-primary); border-color: var(--app-outline);"
                      title="Open routine editor"
                      onclick={(e) => { e.stopPropagation(); handleEdit(routine.id); }}
                      disabled={busyAction !== null}
                    >
                      <Pencil class="app-icon-small pointer-events-none" />
                    </button>
                    <button
                      type="button"
                      class="w-7 h-7 shrink-0 flex items-center justify-center rounded-md border border-blue-900/80 bg-blue-950/50 text-blue-400 hover:text-blue-300 hover:border-blue-800 transition-colors"
                      title="Duplicate routine"
                      onclick={(e) => { e.stopPropagation(); copyRoutine(routine.id); }}
                      disabled={busyAction !== null || routine.id.startsWith('temp-')}
                    >
                      <Copy class="app-icon-small pointer-events-none" />
                    </button>
                    {#if canDeleteOwned}
                      <button
                        type="button"
                        data-no-drag
                        draggable="false"
                        class="w-7 h-7 shrink-0 flex items-center justify-center rounded-md border border-red-900/80 bg-red-950/50 text-red-400 hover:text-red-300 hover:border-red-800 transition-colors disabled:opacity-50"
                        title="Delete routine"
                        aria-label="Delete routine {displayRoutineName(routine)}"
                        disabled={busyAction !== null}
                        onmousedown={(e) => e.stopPropagation()}
                        ontouchstart={(e) => e.stopPropagation()}
                        onclick={(e) => openDeleteConfirm(e, routine.id)}
                      >
                        <Trash2 class="app-icon-small pointer-events-none" />
                      </button>
                    {/if}
                  {:else if isBookmarked}
                    <button
                      type="button"
                      class="w-7 h-7 shrink-0 flex items-center justify-center rounded-md border transition-colors"
                      style="background-color: var(--app-surface-1); color: var(--app-fg-primary); border-color: var(--app-outline);"
                      title="View routine (read-only)"
                      onclick={(e) => { e.stopPropagation(); handleEdit(routine.id); }}
                      disabled={busyAction !== null}
                    >
                      <Pencil class="app-icon-small pointer-events-none" />
                    </button>
                    <button
                      type="button"
                      class="w-7 h-7 shrink-0 flex items-center justify-center rounded-md border border-emerald-900/80 bg-emerald-950/50 text-emerald-400 hover:text-emerald-300 hover:border-emerald-800 transition-colors"
                      title="Copy into your account (editable duplicate)"
                      onclick={(e) => { e.stopPropagation(); copyRoutine(routine.id); }}
                      disabled={busyAction !== null}
                    >
                      <Plus class="app-icon-small pointer-events-none" strokeWidth={2.5} />
                    </button>
                    <button
                      type="button"
                      class="w-7 h-7 shrink-0 flex items-center justify-center rounded-md border border-amber-900/80 bg-amber-950/40 text-amber-400 hover:text-amber-300 hover:border-amber-800 transition-colors"
                      title="Remove from your list (does not delete the source)"
                      onclick={(e) => { e.stopPropagation(); removeBookmark(routine.id); }}
                      disabled={busyAction !== null}
                    >
                      <BookmarkX class="app-icon-small pointer-events-none" />
                    </button>
                  {/if}
                {/if}
              </div>
            </div>
          </div>
          </div>
        {/each}
      </div>
    {/if}

    <div class="library-actions mt-1.5">
      <button
        type="button"
        class="library-action-btn library-action-btn--new"
        onclick={addRoutine}
        disabled={busyAction !== null}
        title="Create a new routine"
        aria-label="Create new routine"
      >
        <Plus class="app-icon-small" strokeWidth={3} />
        <span>NEW</span>
      </button>
    </div>
  </div>

  <!-- ALL USERS: username line → nested routines (one avatar per user) -->
  <div class="min-w-0">
    <div class="flex items-center gap-2 mb-1.5">
      <span class="text-app-micro uppercase tracking-[2px] text-app-fg-muted leading-none">ALL USERS</span>
    </div>

    {#if allUsersGrouped.length === 0}
      <div class="text-app-micro text-app-fg-disabled text-center py-4">No community routines found</div>
    {:else}
      <div class="flex flex-col gap-2.5 min-w-0">
        {#each allUsersGrouped as group (group.user_id)}
          <div class="min-w-0 flex flex-col gap-1">
            <!-- User header -->
            <div class="flex items-center gap-1.5 min-h-7 px-0.5">
              <GeneratedAvatar
                userId={group.user_id}
                seed={group.avatar_seed ?? undefined}
                size={22}
                rounded={5}
                className="rounded shrink-0"
              />
              <span class="text-app-caption font-bold tracking-wide text-app-fg-secondary-strong truncate leading-none">
                @{group.username}
              </span>
              <span class="text-app-micro shrink-0 px-1.5 py-0.5 rounded-md border border-app-outline bg-app-surface-1 text-app-fg-muted leading-none">
                {group.routines.length} ROUTINE{group.routines.length === 1 ? '' : 'S'}
              </span>
            </div>

            <!-- Nested routines -->
            <div class="flex flex-col gap-1 min-w-0 ml-2.5 pl-2.5 border-l border-app-outline-subtle">
              {#each group.routines as routine, index (routine.id)}
                {@const isSelected = selectedAllId === routine.id}
                {@const isBm = bookmarks.has(routine.id)}
                {@const allTc = Number(routine.template_count) || 0}
                <div
                  class="flex items-stretch gap-1 h-9 min-w-0 cursor-pointer"
                  onclick={() => { selectedAllId = selectedAllId === routine.id ? null : routine.id; }}
                  role="button"
                  tabindex="0"
                  onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectedAllId = selectedAllId === routine.id ? null : routine.id; } }}
                >
                  <div
                    class="w-6 h-9 shrink-0 flex items-center justify-center border rounded-md text-app-micro font-medium leading-none transition-colors {isSelected ? '' : 'bg-app-surface-1 border-app-outline-subtle text-app-fg-secondary'}"
                    style={isSelected ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary)` : ''}
                  >
                    {index + 1}
                  </div>
                  <div
                    class="flex-1 h-9 min-w-0 px-1.5 border rounded-md text-xs flex items-center transition-colors {isSelected ? '' : 'bg-app-surface-0 border-app-outline-subtle'}"
                    style={isSelected ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary)` : ''}
                  >
                    <div class="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
                      <span class="font-medium text-xs truncate leading-none min-w-0 flex-1 uppercase {isSelected ? 'text-app-fg-primary' : 'text-app-fg-secondary'}">[{routine.name}]</span>
                      <span
                        class="text-app-micro shrink-0 px-1.5 py-0.5 rounded-md border leading-none"
                        style={isSelected
                          ? `background-color: var(--selected-fill); border-color: var(--selected-line); color: var(--app-fg-primary);`
                          : `background-color: var(--app-surface-1); border-color: var(--app-outline); color: var(--app-fg-secondary);`}
                      >
                        {allTc} TEMPLATE{allTc === 1 ? '' : 'S'}
                      </span>
                      {#if isBm}
                        <span class="shrink-0 inline-flex text-emerald-400" title="In your list">
                          <Bookmark class="app-icon-control" fill="currentColor" strokeWidth={2} />
                        </span>
                      {/if}
                      {#if isSelected}
                        <button
                          type="button"
                          class="w-7 h-7 shrink-0 flex items-center justify-center rounded-md border transition-colors"
                          style={isBm
                            ? `background-color: color-mix(in srgb, rgb(52 211 153) 18%, #1e1e1e); color: rgb(52 211 153); border-color: rgb(52 211 153);`
                            : `background-color: transparent; color: #888; border-color: #333;`}
                          title={isBm ? 'Remove from your list' : 'Bookmark (live read-only link)'}
                          onclick={(e) => { e.stopPropagation(); toggleBookmark(routine.id); }}
                        >
                          {#if isBm}
                            <Bookmark class="app-icon-control pointer-events-none text-emerald-400" fill="currentColor" />
                          {:else}
                            <Bookmark class="app-icon-control pointer-events-none" />
                          {/if}
                        </button>
                        <button
                          type="button"
                          class="w-7 h-7 shrink-0 flex items-center justify-center rounded-md border border-emerald-900/80 bg-emerald-950/50 text-emerald-400 hover:text-emerald-300 hover:border-emerald-800 transition-colors"
                          title="Copy routine into your account"
                          onclick={(e) => { e.stopPropagation(); copyRoutine(routine.id); }}
                        >
                          <Plus class="app-icon-small pointer-events-none" strokeWidth={2.5} />
                        </button>
                      {/if}
                    </div>
                  </div>
                </div>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>

<ConfirmDeletePopup
  bind:open={deleteConfirmOpen}
  label={deleteConfirmItem ? displayRoutineName(deleteConfirmItem) : ''}
  message="Routine and its templates will be removed."
  anchorEl={deleteConfirmAnchorEl}
  busy={busyAction !== null}
  onConfirm={(close) => {
    close();
    const id = deleteConfirmId;
    deleteConfirmId = null;
    if (id) void deleteOwnedRoutine(id);
  }}
/>
