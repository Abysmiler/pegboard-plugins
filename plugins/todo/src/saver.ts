// Keeps Pegboard's copy of 待办's data up to date. Pegboard may close the page at any moment, so nothing waits for a
// pause: the newest text goes at once. One write is out at a time; what changes meanwhile goes, as one write, when
// it returns. Whether a text is new is judged against what was last sent, not what was last confirmed, so a change
// back to an earlier text while a write is out is still sent.

export class Saver {
  private latest: string | null = null;
  private writing = false;
  private sent: string | null;
  private readonly write: (text: string) => Promise<void>;
  private readonly report: (problem: string | null) => void;

  /** `sent`: the text Pegboard holds now (as read). `report`: a failure's message, or null once a write succeeds. */
  constructor(sent: string | null, write: (text: string) => Promise<void>, report: (problem: string | null) => void) {
    this.sent = sent;
    this.write = write;
    this.report = report;
  }

  /** The text to keep from now on. */
  keep(text: string): void {
    this.latest = text;
    this.send();
  }

  /** Sends the newest text again after a failure. A failure is not retried on its own. */
  retry(): void {
    this.sent = null;
    this.send();
  }

  private send(): void {
    const text = this.latest;
    if (this.writing || text === null || text === this.sent) return;
    this.writing = true;
    this.sent = text;
    this.write(text).then(
      () => { this.writing = false; this.report(null); this.send(); },
      (e: unknown) => { this.writing = false; this.sent = null; this.report(e instanceof Error ? e.message : String(e)); },
    );
  }
}
