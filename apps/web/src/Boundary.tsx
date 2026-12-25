import { Component, type ReactNode } from "react";

import { DraftKeeper } from "./draft-keeper";

/** Without it, a draft that the editor can't open would leave the page empty at every visit. */
export class Boundary extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  override state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  override render() {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <main>
        <div className="failure" role="alert">
          <h1>The builder stopped working</h1>
          <p>
            Your draft is still in this browser, without the passwords in Server settings. Load the
            page again. If the builder stops again, throw the draft away.
          </p>
          <div className="about-actions">
            <button type="button" onClick={() => window.location.reload()}>
              Load the page again
            </button>
            <button
              type="button"
              onClick={() => {
                new DraftKeeper().throwAway();
                this.setState({ hasFailed: false });
              }}
            >
              Throw the draft away
            </button>
          </div>
        </div>
      </main>
    );
  }
}
