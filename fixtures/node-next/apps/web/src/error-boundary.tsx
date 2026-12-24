import { Component, type ReactNode } from "react";
import { reportError } from "./error-reports.ts";

/** What a person sees in place of a part that failed. Without a boundary React removes the whole page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    reportError(error);
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert">
        <h2>This part of the page has a problem</h2>
        <p>
          The rest of the page still works. <button onClick={() => this.setState({ failed: false })}>Try again</button>
        </p>
      </section>
    );
  }
}
