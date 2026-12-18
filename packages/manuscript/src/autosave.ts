export type SaveStatus =
  { kind: 'clean' } | { kind: 'dirty' } | { kind: 'saving' } | { kind: 'error'; message: string }

export type AutoSaverOptions = {
  delayMs: number
  /** 저장할 때 현재 내용을 읽는다 (바뀔 때마다 직렬화하지 않도록). */
  read: () => string
  write: (text: string) => Promise<void>
  /** IME 조합 중이면 true — 조합이 끝날 때까지 저장을 미룬다. */
  isComposing?: () => boolean
  onStatus?: (s: SaveStatus) => void
  /** 이미 디스크에 있는 내용 (같은 내용이면 쓰지 않는다). */
  initial?: string
}

/**
 * 문서 하나의 자동 저장. clean → dirty → saving → clean | error.
 * 저장 중에 또 바뀌면 저장이 끝난 뒤 바로 한 번 더 저장한다.
 */
export class AutoSaver {
  private status: SaveStatus = { kind: 'clean' }
  private timer: ReturnType<typeof setTimeout> | undefined
  private inflight: Promise<void> | undefined
  private changedDuringSave = false
  private lastSaved: string | undefined
  private disposed = false

  constructor(private readonly o: AutoSaverOptions) {
    this.lastSaved = o.initial
  }

  get current(): SaveStatus {
    return this.status
  }

  markDirty(): void {
    if (this.disposed) return
    if (this.inflight) this.changedDuringSave = true
    else this.set({ kind: 'dirty' })
    this.schedule()
  }

  /**
   * 기다리던 저장을 지금 한다 (탭 닫기, 창 닫기, 포커스 잃음). 조합 중이어도 저장한다.
   * 저장 중에 바뀌어 이어지는 저장까지 기다린다. 다 저장했으면 true, 실패했으면 false.
   */
  async flush(): Promise<boolean> {
    if (this.disposed) return true
    this.clearTimer()
    let retried = false
    for (;;) {
      if (this.inflight) {
        await this.inflight
        continue
      }
      const retry = this.status.kind === 'error' && !retried
      if (this.status.kind !== 'dirty' && !this.changedDuringSave && !retry) break
      retried = true
      await this.save()
      if (this.status.kind === 'error') break
    }
    return this.status.kind !== 'error'
  }

  /** 디스크에 이미 이 글이 있다고 알린다 (나중에 읽어 온 처음 글). 같은 글이면 쓰지 않는다. */
  markSaved(text: string): void {
    this.lastSaved = text
  }

  /** 더 저장하지 않는다 (지운 장면처럼 다시 쓰면 안 될 때도 이걸로 끊는다). */
  dispose(): void {
    this.disposed = true
    this.clearTimer()
  }

  private schedule(): void {
    this.clearTimer()
    this.timer = setTimeout(() => {
      this.timer = undefined
      if (this.o.isComposing?.()) {
        this.schedule()
        return
      }
      void this.save()
    }, this.o.delayMs)
  }

  private clearTimer(): void {
    if (this.timer !== undefined) clearTimeout(this.timer)
    this.timer = undefined
  }

  private save(): Promise<void> {
    if (this.inflight) return this.inflight
    const run = async () => {
      this.changedDuringSave = false
      const text = this.o.read()
      if (text === this.lastSaved) {
        this.set({ kind: 'clean' })
        return
      }
      this.set({ kind: 'saving' })
      try {
        await this.o.write(text)
        this.lastSaved = text
        this.set({ kind: 'clean' })
      } catch (e) {
        this.set({ kind: 'error', message: String(e) })
      }
    }
    this.inflight = run().finally(() => {
      this.inflight = undefined
      if (this.changedDuringSave && !this.disposed) {
        this.set({ kind: 'dirty' })
        void this.save()
      }
    })
    return this.inflight
  }

  private set(s: SaveStatus): void {
    this.status = s
    this.o.onStatus?.(s)
  }
}
