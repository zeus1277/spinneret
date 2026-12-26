import { Component, type ReactNode } from "react";

/** Keeps a problem inside one plugin's editor from taking the whole of Spinneret down with it. */
export class EditorBoundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error(`${this.props.name} stopped working:`, error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="hint" style={{ padding: 16 }}>
        <p>
          {this.props.name} stopped working: {this.state.error.message}
        </p>
        <p>The rest of Spinneret is fine, and the file is as it was last saved.</p>
        <button onClick={() => this.setState({ error: null })}>Open it again</button>
      </div>
    );
  }
}
