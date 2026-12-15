/** Something that happened, that scripts can listen for — like Godot signals. `button.pressed.connect(() => ...)` */
export class Signal<T extends unknown[] = []> {
  private listeners: ((...args: T) => void)[] = [];

  /** Listen. Returns a function that stops listening. */
  connect(fn: (...args: T) => void): () => void {
    this.listeners.push(fn);
    return () => this.disconnect(fn);
  }

  disconnect(fn: (...args: T) => void): void {
    this.listeners = this.listeners.filter((l) => l !== fn);
  }

  emit(...args: T): void {
    // Copy so listeners can disconnect (or remove the node) while we're emitting.
    for (const fn of [...this.listeners]) {
      try {
        fn(...args);
      } catch (e) {
        console.error("Error in signal listener", e);
      }
    }
  }
}
