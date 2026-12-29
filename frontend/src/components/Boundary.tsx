import { Component, type ReactNode } from 'react'

/* One broken view shouldn't take the whole case file down with it. */
export default class Boundary extends Component<{ children: ReactNode; label: string }, { err: Error | null }> {
  state = { err: null as Error | null }
  static getDerivedStateFromError(err: Error) {
    return { err }
  }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="sheet rounded-[3px] p-6" role="alert">
        <div className="caps c-red">Objection: this exhibit failed to render</div>
        <p className="ink-2 mt-2 text-sm">
          {this.props.label} hit an error: <span className="font-mono">{this.state.err.message}</span>. The other sections still work.
        </p>
        <button className="mt-3 font-mono text-[0.78rem] underline decoration-dotted" onClick={() => this.setState({ err: null })}>
          Try again
        </button>
      </div>
    )
  }
}
