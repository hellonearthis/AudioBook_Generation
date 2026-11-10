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
function transition_script_undo_history(current_history_state, history_action) {
  const safe_history_state = current_history_state || create_initial_undo_history_state();

  switch (history_action.type) {
    case 'PUSH_SNAPSHOT': {
      if (!history_action.snapshot) {
        return safe_history_state;
      }
      const new_history_entry = Object.freeze({
        label: history_action.label || 'Script Edit',
        snapshot: JSON.parse(JSON.stringify(history_action.snapshot))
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
        snapshot: JSON.parse(JSON.stringify(history_action.current_snapshot))
      });

      return Object.freeze({
        past: Object.freeze(remaining_past_stack),
        future: Object.freeze([redo_entry, ...safe_history_state.future]),
        restored_snapshot: previous_state_entry.snapshot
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
        snapshot: JSON.parse(JSON.stringify(history_action.current_snapshot))
      });

      const updated_past_stack = [...safe_history_state.past, undo_entry].slice(-MAXIMUM_UNDO_STACK_CAPACITY);

      return Object.freeze({
        past: Object.freeze(updated_past_stack),
        future: Object.freeze(remaining_future_stack),
        restored_snapshot: next_state_entry.snapshot
      });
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

