// SPDX-License-Identifier: GPL-3.0-only
// Adapted for Breezze from Convx ReadWindow.kt, revision
// 00377fe3b6ff63dfaa8abb385c6035eb137a596f.
// Copyright Convx contributors; original GPL-3.0 license retained.
// https://github.com/cosmictaserdev-creator/Convx/blob/00377fe3b6ff63dfaa8abb385c6035eb137a596f/feature/network-storage/domain/src/commonMain/kotlin/com/convx/storage/playback/ReadWindow.kt
// Modified 2026-12-07: TypeScript port with safe-integer and request bounds.

/** Tracks a bounded sequential byte window; -1 denotes an unknown length. */
export class ReadWindow {
  #position: number;
  #remaining: number;

  constructor(position: number, requestedLength: number, fileLength: number) {
    if (![position, requestedLength, fileLength].every(Number.isSafeInteger) ||
        position < 0 || requestedLength < -1 || fileLength < -1 ||
        (fileLength >= 0 && position > fileLength)) {
      throw new RangeError("Invalid remote read window");
    }
    this.#position = position;
    this.#remaining = fileLength >= 0
      ? (requestedLength >= 0 ? Math.min(fileLength - position, requestedLength) : fileLength - position)
      : requestedLength;
  }

  get position(): number { return this.#position; }
  get remaining(): number { return this.#remaining; }

  readLength(requested: number): number {
    if (!Number.isSafeInteger(requested) || requested < 0) {
      throw new RangeError("Invalid remote read length");
    }
    const safeRemaining = Number.MAX_SAFE_INTEGER - this.#position;
    const requestedSafe = Math.min(requested, safeRemaining);
    return this.#remaining < 0 ? requestedSafe : Math.min(requestedSafe, this.#remaining);
  }

  advance(count: number): void {
    if (!Number.isSafeInteger(count) || count < 0 ||
        (this.#remaining >= 0 && count > this.#remaining) ||
        count > Number.MAX_SAFE_INTEGER - this.#position) {
      throw new RangeError("Remote read exceeded its window");
    }
    this.#position += count;
    if (this.#remaining >= 0) this.#remaining -= count;
  }
}
