/** 播放控制条：播放/暂停 + 当前片段进度条（正向片段可点/拖 seek）+ 相位指示。 */

const PHASE_STEPS = [
  { key: 'nodeIntro', label: '节点' },
  { key: 'guidance', label: '引导' },
  { key: 'waiting', label: '等待' },
  { key: 'feedback', label: '反馈' },
  { key: 'nodeTail', label: '尾段' },
]

function phaseIndex(phase) {
  if (phase === 'waitingPrompt') return 2 // 话术插播归在「等待」
  return PHASE_STEPS.findIndex((s) => s.key === phase)
}

function fmt(sec) {
  if (!sec || !Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function ControlBar({ playing, onToggle, cur, dur, seekable, onSeek, phase, onJumpToPhase }) {
  const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0
  const active = phaseIndex(phase)

  const seekFromEvent = (e) => {
    if (!seekable || dur <= 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    onSeek(frac * dur)
  }

  const onBarPointerDown = (e) => {
    if (!seekable) return
    seekFromEvent(e)
    const move = (ev) => seekFromEvent(ev)
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggle}
          className="w-9 h-9 flex items-center justify-center rounded-full bg-indigo-600 text-white hover:bg-indigo-700"
          aria-label={playing ? '暂停' : '播放'}
        >
          {playing ? '⏸' : '▶'}
        </button>
        <div
          onPointerDown={onBarPointerDown}
          className={`relative flex-1 h-2.5 rounded-full bg-slate-200 ${seekable ? 'cursor-pointer' : 'cursor-default'}`}
        >
          <div className="absolute inset-y-0 left-0 rounded-full bg-indigo-500" style={{ width: `${pct}%` }} />
          {seekable && (
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white border-2 border-indigo-500 shadow"
              style={{ left: `${pct}%` }}
            />
          )}
        </div>
        <span className="text-xs font-mono text-slate-500 w-20 text-right">{fmt(cur)} / {fmt(dur)}</span>
      </div>
      <div className="flex items-center gap-1.5 text-xs">
        {PHASE_STEPS.map((s, i) => (
          <span
            key={s.key}
            onClick={() => onJumpToPhase?.(s.key)}
            className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${i === active ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700'}`}
          >
            {s.label}
          </span>
        ))}
        {!seekable && active === 2 && (
          <span className="text-slate-400 ml-1">（等待态不可拖拽）</span>
        )}
      </div>
    </div>
  )
}
