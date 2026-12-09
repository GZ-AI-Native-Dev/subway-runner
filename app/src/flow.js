// Flow state machine — ported from OpenGame's StateMachine.ts.
// owner + addState + setState + update + isState, no recursive transitions.
export class FlowMachine {
  constructor(owner, initialState) {
    this.owner = owner;
    this.states = new Map();
    this._entered = new Set();
    // Record the initial state without setState() — the state is not registered yet, so
    // addState() will fire its onEnter (and mark it entered) once the machine reaches it.
    this._state = initialState || null;
    this._changing = false;
  }

  addState(name, def) {
    this.states.set(name, def);
    // Enter the state if it is the machine's current state (e.g. the initial state, registered
    // after construction).
    if (this._state === name && !this._entered.has(name)) { this._entered.add(name); def.onEnter?.(this.owner); }
  }

  setState(name) {
    if (this._changing) return false;
    if (!this.states.has(name)) return false;
    if (this._state === name) return false;
    this._changing = true;
    try {
      const prev = this._state;
      if (prev) this.states.get(prev).onExit?.(this.owner);
      this._state = name;
      this.states.get(name).onEnter?.(this.owner);
    } finally {
      this._changing = false;
    }
    return true;
  }

  update() {
    const s = this._state ? this.states.get(this._state) : null;
    if (s?.onUpdate) s.onUpdate(this.owner);
  }

  get state() { return this._state; }
  isState(name) { return this._state === name; }
}
