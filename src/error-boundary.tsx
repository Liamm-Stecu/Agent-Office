import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props { children: ReactNode }
interface State { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{
          padding: 32, fontFamily: "'Inter', system-ui, sans-serif", color: '#b42318',
          background: '#f4f5f8', minHeight: '100vh', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: 16, textAlign: 'center'
        }}>
          <h1 style={{ fontSize: 20, letterSpacing: '-0.01em' }}>Something broke</h1>
          <p style={{ fontSize: 13, color: '#667085', maxWidth: 480, lineHeight: 1.6 }}>
            {this.state.error.message}
          </p>
          <button
            onClick={() => { this.setState({ error: null }) }}
            style={{
              fontFamily: 'inherit', fontSize: 13, fontWeight: 600, padding: '9px 18px',
              borderRadius: 9, background: '#ffffff', border: '1px solid #d3dae5', color: '#141a24', cursor: 'pointer'
            }}
          >
            Try again
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
