export class IdleBlink {
  private next = 0;
  private until = 0;

  closed(now: number, enabled: boolean): boolean {
    if (!enabled) {
      this.next = this.until = 0;
      return false;
    }
    if (!this.next || now >= this.next) {
      if (this.next) this.until = now + 150;
      this.next = now + 3000 + Math.random() * 3000;
    }
    return now < this.until;
  }
}
