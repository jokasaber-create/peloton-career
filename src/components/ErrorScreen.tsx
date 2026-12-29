import React from 'react';
import { activeSaveText } from '../storage/careerStorage';

/** Stands in when a page breaks, so the rider always has a way back to his career. */
export class ErrorScreen extends React.Component<{ children: React.ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  private saveCopy = async () => {
    const raw = await activeSaveText();
    if (!raw) return;
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'peloton-career-copy.json';
    a.click();
    // Safari reads the file a moment after the click
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  render() {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <div role="alert" className="menus min-h-screen flex items-center justify-center p-6">
        <div className="max-w-xl space-y-5">
          <h1 className="font-display text-head text-5xl font-extrabold leading-tight">We had a puncture</h1>
          <p className="text-xl">Something went wrong on this page. Your career is saved up to your last race or choice.</p>
          <div className="flex flex-wrap gap-3">
            <button type="button" autoFocus onClick={() => window.location.reload()} className="min-h-[48px] rounded-lg bg-maillot px-6 text-lg font-bold text-print cursor-pointer hover:bg-maillot-hot">
              Back on the bike
            </button>
            <button type="button" onClick={this.saveCopy} className="min-h-[48px] rounded-lg border border-current px-6 text-lg font-bold">
              Save a copy of the career
            </button>
          </div>
        </div>
      </div>
    );
  }
}
