/**
 * WHAT: Pure functional state reducer for screenplay undo and redo history.
 * WHY:  Eliminates mutable array side effects and ambient global state, modeling
 *       history progression as an explicit transition: (historyState, action) => nextHistoryState.
 */

const MAXIMUM_UNDO_STACK_CAPACITY = 40;

/**
 * WHAT: Returns a fresh, empty history state object.
 * WHY:  Ensures explicit initialization without ambient closures.
 */
function create_initial_undo_history_state() {
  return Object.freeze({
    past: Object.freeze([]),
    future: Object.freeze([])
  });
}

/**
 * WHAT: Deterministic transition function for undo / redo history progression.
 * WHY:  Adheres to Pure Functional Architecture: given identical inputs, returns a new immutable state.
 *
 * @param {Readonly<{past: ReadonlyArray<any>, future: ReadonlyArray<any>}>} current_history_state
 * @param {Readonly<{type: 'PUSH_SNAPSHOT'|'UNDO'|'REDO', label?: string, snapshot?: any, current_snapshot?: any}>} history_action
 * @returns {Readonly<{past: ReadonlyArray<any>, future: ReadonlyArray<any>, restored_snapshot?: any}>} Next immutable history state.
 */
/**
 * WHAT: Safely deep-clones a screenplay snapshot without corrupting values or
 *       leaking mutable references back into stored undo/redo history.
 * WHY:  Uses native structuredClone when available (faster and preserves NaN,
 *       undefined, Dates) with a guarded JSON fallback for older runtimes.
 *
 * @param {any} snapshot_value
 * @returns {any}
 */
function clone_history_snapshot(snapshot_value) {
  if (snapshot_value === undefined || snapshot_value === null) {
    return snapshot_value;
  }
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(snapshot_value);
    } catch (_) {
      // Fall back to JSON clone for objects with non-cloneable properties.
    }
  }
  return JSON.parse(JSON.stringify(snapshot_value));
}

function transition_script_undo_history(current_history_state, history_action) {
  const safe_history_state = current_history_state || create_initial_undo_history_state();
  if (!history_action || typeof history_action !== 'object' || !history_action.type) {
    return safe_history_state;
  }

  switch (history_action.type) {
    case 'PUSH_SNAPSHOT': {
      if (history_action.snapshot === undefined || history_action.snapshot === null) {
        return safe_history_state;
      }
      const new_history_entry = Object.freeze({
        label: history_action.label || 'Script Edit',
        snapshot: clone_history_snapshot(history_action.snapshot)
      });

      const updated_past_stack = [...safe_history_state.past, new_history_entry].slice(-MAXIMUM_UNDO_STACK_CAPACITY);

      return Object.freeze({
        past: Object.freeze(updated_past_stack),
        future: Object.freeze([])
      });
    }

    case 'UNDO': {
      if (safe_history_state.past.length === 0) {
        return safe_history_state;
      }
      const previous_state_entry = safe_history_state.past[safe_history_state.past.length - 1];
      const remaining_past_stack = safe_history_state.past.slice(0, -1);

      const redo_entry = Object.freeze({
        label: previous_state_entry.label,
        snapshot: clone_history_snapshot(history_action.current_snapshot !== undefined ? history_action.current_snapshot : [])
      });

      return Object.freeze({
        past: Object.freeze(remaining_past_stack),
        future: Object.freeze([redo_entry, ...safe_history_state.future]),
        restored_snapshot: clone_history_snapshot(previous_state_entry.snapshot)
      });
    }

    case 'REDO': {
      if (safe_history_state.future.length === 0) {
        return safe_history_state;
      }
      const next_state_entry = safe_history_state.future[0];
      const remaining_future_stack = safe_history_state.future.slice(1);

      const undo_entry = Object.freeze({
        label: next_state_entry.label,
        snapshot: clone_history_snapshot(history_action.current_snapshot !== undefined ? history_action.current_snapshot : [])
      });

      const updated_past_stack = [...safe_history_state.past, undo_entry].slice(-MAXIMUM_UNDO_STACK_CAPACITY);

      return Object.freeze({
        past: Object.freeze(updated_past_stack),
        future: Object.freeze(remaining_future_stack),
        restored_snapshot: clone_history_snapshot(next_state_entry.snapshot)
      });
    }

    case 'RESET':
    case 'CLEAR': {
      return create_initial_undo_history_state();
    }

    default:
      return safe_history_state;
  }
}

// Universal Module Definition for CommonJS (Node/Jest) and Browser Global
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    MAXIMUM_UNDO_STACK_CAPACITY,
    create_initial_undo_history_state,
    transition_script_undo_history
  };
} else if (typeof window !== 'undefined') {
  window.EditorUndoHistory = {
    MAXIMUM_UNDO_STACK_CAPACITY,
    create_initial_undo_history_state,
    transition_script_undo_history
  };
}

