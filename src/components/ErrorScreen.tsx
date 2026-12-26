import React from 'react';

/** Stands in when a page breaks, so the rider always has a way back to his career. */
export class ErrorScreen extends React.Component<{ children: React.ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  private saveCopy = () => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem('peloton-career-save-v1');
    } catch {
      // Nothing to copy then
    }
    if (!raw) return;
    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'peloton-career-copy.json';
    a.click();
    URL.revokeObjectURL(url);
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
