import { useEffect, useRef, useState, useCallback } from 'react'
import { proxyUrl } from '../lib/proxyUrl.js'
import { extractFrames } from '../lib/frameExtractor.js'
import { createWaitingMachine, advance } from '../lib/waitingEngine.js'
import { playVideoToCanvas, playFrameSegment } from './compositor.js'
import OptionOverlay from './OptionOverlay.jsx'
import ControlBar from './ControlBar.jsx'

const CANVAS_W = 1920
const CANVAS_H = 1080
const PING_T1 = 1 // intro 段时长（秒）

// 随机降速（仅 B 段用）：把 [t1,t2] 切成 0.5~1.5s 的小段，
// 各段 80% 概率降速到 [min,max]，20% 保持原速。
function makeSlowdown(t1, t2, minSpeed, maxSpeed) {
  const lo = Math.min(t1, t2), hi = Math.max(t1, t2)
  const zones = []
  let cur = lo
  while (cur < hi) {
    const next = Math.min(cur + 0.5 + Math.random() * 1.0, hi)
    const slow = Math.random() > 0.2
    zones.push({ start: cur, end: next, speed: slow ? minSpeed + Math.random() * (maxSpeed - minSpeed) : 1 })
    cur = next
  }
  return (t) => (zones.find((z) => t >= z.start && t <= z.end)?.speed ?? 1)
}

export default function NodePlayer({ model, options }) {
  const canvasRef = useRef(null)
  const videosRef = useRef([])           // 隐藏的两个 <video>，交替使用
  const activeVideoRef = useRef(null)    // 当前正在播的 <video>
  const loadingPromises = useRef({})     // URL -> Promise (避免重复加载)
  const baseFrameRef = useRef(null)      // 冻结的节点底帧 ImageBitmap
  const idleFramesRef = useRef(null)     // 等待态帧数组
  const idleLoadRef = useRef(null)       // 等待态抽帧 Promise（去重，供预加载）
  const ctrlRef = useRef(null)           // 当前播放驱动 controller
  const waitStateRef = useRef(null)      // 等待态状态机
  const waitDurRef = useRef(0)           // 等待态视频总时长（秒），进度条 span
  const waitPosRef = useRef(0)           // 等待态当前播放位置（秒），供退场判定
  const roundsRef = useRef(0)            // 等待态已完成的「来回」轮数
  const exitRef = useRef(false)          // 用户已点选项
  const promptedRef = useRef(false)      // 本轮等待是否已插过话术
  const selectedRef = useRef(null)

  const [phase, setPhase] = useState('idle')
  const [prep, setPrep] = useState(0)
  const [idleReady, setIdleReady] = useState(false)
  const [selected, setSelected] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState({ cur: 0, dur: 0, seekable: false })

  const optionKeys = Object.keys(model.stages.feedback)

  const clearCancel = () => { ctrlRef.current?.cancel?.(); ctrlRef.current = null }

  const makeTick = (seekable) => (cur, dur) => setProgress({ cur, dur, seekable })

  // 智能分配空闲 <video> 进行预加载或直接加载
  const loadVideo = useCallback((url) => {
    const proxied = proxyUrl(url)

    // 1. 如果已经加载好
    const loadedV = videosRef.current.find(v => v && v._targetSrc === proxied && v.readyState >= 3)
    if (loadedV) return Promise.resolve(loadedV)

    // 2. 如果正在加载
    if (loadingPromises.current[proxied]) {
      return loadingPromises.current[proxied]
    }

    // 3. 找一个空闲的 <video>
    let freeV = videosRef.current.find(v => v && v !== activeVideoRef.current)
    if (!freeV) freeV = videosRef.current[0] // 兜底

    freeV._targetSrc = proxied
    const p = new Promise((resolve, reject) => {
      freeV.src = proxied
      const ok = () => { 
        freeV.removeEventListener('canplay', ok); 
        freeV.removeEventListener('error', err);
        delete loadingPromises.current[proxied];
        resolve(freeV) 
      }
      const err = () => { 
        freeV.removeEventListener('canplay', ok); 
        freeV.removeEventListener('error', err);
        delete loadingPromises.current[proxied];
        reject(new Error('加载失败: ' + url)) 
      }
      freeV.addEventListener('canplay', ok, { once: true })
      freeV.addEventListener('error', err, { once: true })
      freeV.load()
    })
    loadingPromises.current[proxied] = p
    return p
  }, [])

  // 预加载等待态帧（去重）：在 start 时就开抽，进等待相位时直接用
  const ensureIdleFrames = useCallback(() => {
    if (idleFramesRef.current) return Promise.resolve(idleFramesRef.current)
    if (!model.stages.idle) return Promise.resolve(null)
    if (!idleLoadRef.current) {
      idleLoadRef.current = extractFrames(proxyUrl(model.stages.idle.url), setPrep)
        .then(({ frames }) => { idleFramesRef.current = frames; setIdleReady(true); return frames })
        .catch((e) => { console.error('[NodePlayer] 等待态抽帧失败', e); return null })
    }
    return idleLoadRef.current
  }, [model.stages.idle?.url])

  // 当等待态版本切换时，重置帧缓存，使其重新抽帧
  useEffect(() => {
    if (idleFramesRef.current) {
      idleFramesRef.current.forEach(f => f.close?.())
      idleFramesRef.current = null
    }
    idleLoadRef.current = null
    setIdleReady(false)
    setPrep(0)
    // 自动触发预加载
    if (model.stages.idle?.url) {
      ensureIdleFrames()
    }
  }, [model.stages.idle?.url, ensureIdleFrames])

  // 捕获当前 canvas 内容作为冻结底帧
  const freezeBase = useCallback(async () => {
    baseFrameRef.current = await createImageBitmap(canvasRef.current)
  }, [])

  // —— 各相位 ——
  const playNodeIntro = useCallback(async () => {
    setPhase('nodeIntro')
    const v = await loadVideo(model.nodeVideoUrl)
    activeVideoRef.current = v
    setPlaying(true)
    ctrlRef.current = playVideoToCanvas(
      v, canvasRef.current, 'full',
      () => { freezeBase().then(playGuidance) },
      { onTick: makeTick(true), startSec: 0, stopAtSec: model.nodeMarkMs / 1000 },
    )
    
    // 提前预加载引导片段
    if (model.stages.guidance) {
      loadVideo(model.stages.guidance.url).catch(() => {})
    }
  }, [model, loadVideo, freezeBase])

  const playGuidance = useCallback(async () => {
    if (!model.stages.guidance) return enterWaiting()
    setPhase('guidance')
    const v = await loadVideo(model.stages.guidance.url)
    activeVideoRef.current = v
    setPlaying(true)
    ctrlRef.current = playVideoToCanvas(
      v, canvasRef.current,
      { bbox: model.bbox, baseSource: baseFrameRef.current },
      enterWaiting,
      { onTick: makeTick(true) },
    )
  }, [model, loadVideo])

  const enterWaiting = useCallback(async () => {
    setPhase('waiting')
    exitRef.current = false
    promptedRef.current = false
    roundsRef.current = 0

    // 提前预加载等待态话术（如果有）
    if (model.stages.waitingPrompt && (model.question?.等待轮次 ?? 0) > 0) {
      loadVideo(model.stages.waitingPrompt.url).catch(() => {})
    }

    const frames = await ensureIdleFrames()
    if (!frames) return // 无等待态：停在引导语末帧，等用户点选（handleSelect 兜底直接进反馈）
    const dur = (frames.length - 1) / 30
    waitDurRef.current = dur
    const t1 = Math.min(PING_T1, dur / 3)
    waitStateRef.current = createWaitingMachine({ t1, t2: dur, mode: options.waitingMode })
    runWaitingSegment()
  }, [ensureIdleFrames, model, loadVideo, options.waitingMode])

  const playWaitingPrompt = useCallback(async () => {
    promptedRef.current = true
    clearCancel()
    setPhase('waitingPrompt')
    const v = await loadVideo(model.stages.waitingPrompt.url)
    activeVideoRef.current = v
    setPlaying(true)
    ctrlRef.current = playVideoToCanvas(
      v, canvasRef.current,
      { bbox: model.bbox, baseSource: baseFrameRef.current },
      () => { setPhase('waiting'); runWaitingSegment() },
      { onTick: makeTick(true) },
    )
  }, [model, loadVideo])

  // 等待态进度回报：记录当前位置 + 进度条（不可拖拽，反放往回走）
  const waitTick = (cur, span) => { waitPosRef.current = cur; setProgress({ cur, dur: span, seekable: false }) }

  const runWaitingSegment = useCallback(() => {
    const st = waitStateRef.current
    const { from, to } = st.segment
    // 降速逻辑：如果是在 loop 模式下（从头播到尾），也给予降速；如果是 pingpong 模式下的来回，也给予降速。
    const getSpeed = st.phase === 'loop'
      ? makeSlowdown(from, to, options.minSpeed ?? 0.7, options.maxSpeed ?? 0.95)
      : () => 1
    setPlaying(true)
    ctrlRef.current = playFrameSegment({
      canvas: canvasRef.current,
      frames: idleFramesRef.current,
      baseSource: baseFrameRef.current,
      bbox: model.bbox,
      fromSec: from, toSec: to, getSpeed,
      spanSec: waitDurRef.current,           // 进度条按整段等待态计，反放时往回走
      onTick: waitTick,
      onComplete: () => {
        // 退场由 handleSelect 立刻接管（cancel 当前段，不会走到这里）；这里只管乒乓/循环续播
        const prev = waitStateRef.current
        
        // 完成一轮的定义：
        // pingpong 模式：完成一次「t2→t1」的反放（且处于 loop）
        // loop 模式：完成一次「0→t2」的正放（且处于 loop）
        let roundDone = false
        if (prev.phase === 'loop') {
          if (prev.mode === 'loop' && prev.segment.to === prev.t2) {
            roundDone = true
          } else if (prev.mode !== 'loop' && prev.segment.from === prev.t2 && prev.segment.to === prev.t1) {
            roundDone = true
          }
        }

        waitStateRef.current = advance(prev, { exitRequested: false })
        if (roundDone) roundsRef.current += 1
        
        // 用「等待轮次」控制插话术：走满 N 轮且有话术，插一次
        const waitRounds = model.question?.等待轮次 ?? 0
        if (!promptedRef.current && waitRounds > 0 && model.stages.waitingPrompt && roundsRef.current >= waitRounds) {
          return playWaitingPrompt()
        }
        runWaitingSegment()
      },
    })
  }, [model, options])

  // 退场：从当前位置倒放回 0（线性变速），完成后进反馈
  const playEnding = useCallback((fromSec) => {
    const threshold = options.exitThresholdSec ?? 4
    // 距 0 越远倒放越快。如果大于阈值，则使用更快的倍速，确保在较短时间（如1.5秒）内回退完毕
    let targetSpeed = Math.max(1, 1 + (fromSec - 1) / 3) 
    if (fromSec > threshold) {
      targetSpeed = Math.max(targetSpeed, fromSec / 1.5)
    }

    setPlaying(true)
    ctrlRef.current = playFrameSegment({
      canvas: canvasRef.current,
      frames: idleFramesRef.current,
      baseSource: baseFrameRef.current,
      bbox: model.bbox,
      fromSec, toSec: 0,
      getSpeed: () => targetSpeed,
      spanSec: waitDurRef.current,
      onTick: waitTick,
      onComplete: () => playFeedback(selectedRef.current),
    })
  }, [model, options])

  const handleSelect = useCallback((key) => {
    if (exitRef.current) return
    setSelected(key); selectedRef.current = key
    exitRef.current = true
    clearCancel() // 立刻停掉当前乒乓段，从当前位置接管退场

    // 提前预加载反馈视频
    const fb = model.stages.feedback[key]
    if (fb) loadVideo(fb.url).catch(() => {})

    if (!waitStateRef.current) return playFeedback(key) // 无等待态片段 → 直接进反馈
    const approxTime = waitPosRef.current ?? 0
    
    // 无论距离多远，都不直接跳出，而是倍速倒放回 0 再接反馈
    playEnding(approxTime)
  }, [model, loadVideo, playEnding])

  const playFeedback = useCallback(async (key) => {
    setPhase('feedback')
    const fb = model.stages.feedback[key]
    if (!fb) return playNodeTailOrDone()
    const v = await loadVideo(fb.url)
    activeVideoRef.current = v
    setPlaying(true)
    ctrlRef.current = playVideoToCanvas(
      v, canvasRef.current,
      { bbox: model.bbox, baseSource: baseFrameRef.current },
      playNodeTailOrDone,
      { onTick: makeTick(true) },
    )

    // 提前预加载尾段视频
    if (options.playTail) {
      loadVideo(model.nodeVideoUrl).catch(() => {})
    }
  }, [model, loadVideo, options])

  const playNodeTailOrDone = useCallback(async () => {
    if (!options.playTail) { setPhase('done'); setPlaying(false); return }
    setPhase('nodeTail')
    const v = await loadVideo(model.nodeVideoUrl)
    activeVideoRef.current = v
    setPlaying(true)
    ctrlRef.current = playVideoToCanvas(
      v, canvasRef.current, 'full',
      () => { setPhase('done'); setPlaying(false) },
      { onTick: makeTick(true), startSec: model.nodeMarkMs / 1000 },
    )
  }, [model, loadVideo, options])

  const jumpToPhase = useCallback((targetPhase) => {
    clearCancel()
    setSelected(null); selectedRef.current = null
    exitRef.current = false
    
    switch (targetPhase) {
      case 'nodeIntro':
        playNodeIntro()
        break
      case 'guidance':
        playGuidance()
        break
      case 'waiting':
        enterWaiting()
        break
      case 'feedback':
        if (optionKeys.length > 0) {
          playFeedback(optionKeys[0])
        } else {
          playNodeTailOrDone()
        }
        break
      case 'nodeTail':
        playNodeTailOrDone()
        break
      default:
        break
    }
  }, [playNodeIntro, playGuidance, enterWaiting, playFeedback, playNodeTailOrDone, optionKeys])

  const start = useCallback(() => {
    clearCancel()
    baseFrameRef.current = null
    setSelected(null); selectedRef.current = null
    setProgress({ cur: 0, dur: 0, seekable: false })
    ensureIdleFrames() // 预加载等待态帧，避免进等待相位时卡顿
    playNodeIntro()
  }, [playNodeIntro, ensureIdleFrames])

  const togglePlay = useCallback(() => {
    const c = ctrlRef.current
    if (!c) return
    if (playing) { c.pause(); setPlaying(false) }
    else { c.resume(); setPlaying(true) }
  }, [playing])

  const seek = useCallback((sec) => { ctrlRef.current?.seek?.(sec) }, [])

  useEffect(() => {
    const c = canvasRef.current
    c.width = CANVAS_W; c.height = CANVAS_H
    return () => {
      clearCancel()
      idleFramesRef.current?.forEach((f) => f.close?.())
      baseFrameRef.current?.close?.()
    }
  }, [])

  const started = phase !== 'idle' && phase !== 'done'
  const idleLoading = phase === 'waiting' && model.stages.idle && !idleReady

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      <div className="flex gap-2 items-center">
        <button type="button" onClick={start}
          className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700">
          {phase === 'idle' || phase === 'done' ? '播放' : '重新播放'}
        </button>
        <span className="text-sm text-slate-500">相位：<b className="text-slate-700">{phase}</b></span>
      </div>

      <div className="relative flex-1 min-h-0 bg-black rounded-xl overflow-hidden flex items-center justify-center">
        <canvas ref={canvasRef} className="w-full h-full object-contain" />
        <video ref={el => { videosRef.current[0] = el }} className="hidden" crossOrigin="anonymous" playsInline preload="auto" />
        <video ref={el => { videosRef.current[1] = el }} className="hidden" crossOrigin="anonymous" playsInline preload="auto" />
        {(phase === 'waiting' || phase === 'waitingPrompt') && optionKeys.length > 0 && (
          <OptionOverlay
            question={model.question}
            optionKeys={optionKeys}
            onSelect={handleSelect}
            disabled={selected !== null}
          />
        )}
        {idleLoading && (
          <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center gap-3">
            <div className="w-10 h-10 border-4 border-white/30 border-t-white rounded-full animate-spin" />
            <span className="text-white text-sm">等待态加载中 {prep}%</span>
          </div>
        )}
      </div>

      {started && (
        <ControlBar
          playing={playing}
          onToggle={togglePlay}
          cur={progress.cur}
          dur={progress.dur}
          seekable={progress.seekable}
          onSeek={seek}
          phase={phase}
          onJumpToPhase={jumpToPhase}
        />
      )}
    </div>
  )
}
