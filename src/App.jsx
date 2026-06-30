import { useState } from 'react'
import { parseConfig } from './lib/parseConfig.js'
import NodePlayer from './player/NodePlayer.jsx'

export default function App() {
  const [raw, setRaw] = useState('')
  const [model, setModel] = useState(null)
  const [error, setError] = useState(null)
  const [options, setOptions] = useState({
    playTail: true, minSpeed: 0.7, maxSpeed: 0.95, exitThresholdSec: 4, waitingMode: 'pingpong'
  })

  const load = (text) => {
    setError(null)
    try {
      const json = JSON.parse(text)
      setModel(parseConfig(json))
    } catch (e) {
      setModel(null)
      setError('JSON 解析失败：' + e.message)
    }
  }

  const onFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => { setRaw(String(reader.result)); load(String(reader.result)) }
    reader.readAsText(file)
  }

  const setOpt = (k, v) => setOptions((o) => ({ ...o, [k]: v }))

  return (
    <div className="h-full flex gap-4 p-4 bg-white">
      {/* 左栏：输入 + 控制 */}
      <div className="w-96 flex-shrink-0 flex flex-col gap-3 overflow-y-auto">
        <h1 className="text-lg font-bold text-slate-800">full-test 交互播放器</h1>

        <label className="flex items-center justify-center h-11 border-2 border-dashed border-indigo-300 rounded-lg text-indigo-600 hover:bg-indigo-50 cursor-pointer text-sm font-medium">
          上传 output.json
          <input type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
        </label>

        <textarea
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="或粘贴 output.json 内容…"
          className="h-32 p-2 border border-slate-300 rounded-lg text-xs font-mono resize-none focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button type="button" onClick={() => load(raw)}
          className="h-9 rounded-lg bg-slate-800 text-white text-sm font-medium hover:bg-slate-700">
          解析
        </button>

        {error && <p className="text-sm text-rose-600">{error}</p>}

        {model && (
          <>
            <div className="text-xs text-slate-600 space-y-1 border-t border-slate-200 pt-3">
              <div>题目：{model.question.题目 || '（无）'}</div>
              <div>选项：{Object.keys(model.stages.feedback).join(' / ') || '（无）'}</div>
              <div>引导语：{model.stages.guidance ? '✅' : '—'} | 等待态：{model.stages.idle ? '✅' : '—'} | 话术：{model.stages.waitingPrompt ? '✅' : '—'}</div>
              {model.warnings.map((w) => <div key={w} className="text-amber-600">⚠ {w}</div>)}
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-2 text-sm text-slate-700">
              {/* 等待态版本选择 */}
              {model.stages.idle?.variants && Object.keys(model.stages.idle.variants).length > 1 && (
                <div className="flex items-center gap-2 mb-2 pb-2 border-b border-slate-100">
                  <span className="font-medium text-indigo-700">等待态版本：</span>
                  {Object.keys(model.stages.idle.variants).map(k => (
                    <label key={k} className="flex items-center gap-1 cursor-pointer">
                      <input 
                        type="radio" 
                        name="idleVariant"
                        checked={model.stages.idle.currentKey === k}
                        onChange={() => {
                          const newIdle = { ...model.stages.idle.variants[k], variants: model.stages.idle.variants, currentKey: k };
                          setModel({ ...model, stages: { ...model.stages, idle: newIdle } });
                        }}
                      />
                      {k}
                    </label>
                  ))}
                </div>
              )}

              {/* 引导语版本选择 */}
              {model.stages.guidance?.variants && Object.keys(model.stages.guidance.variants).length > 1 && (
                <div className="flex items-center gap-2 mb-2 pb-2 border-b border-slate-100">
                  <span className="font-medium text-indigo-700">引导语版本：</span>
                  {Object.keys(model.stages.guidance.variants).map(k => (
                    <label key={k} className="flex items-center gap-1 cursor-pointer">
                      <input 
                        type="radio" 
                        name="guidanceVariant"
                        checked={model.stages.guidance.currentKey === k}
                        onChange={() => {
                          const newGuidance = { ...model.stages.guidance.variants[k], variants: model.stages.guidance.variants, currentKey: k };
                          setModel({ ...model, stages: { ...model.stages, guidance: newGuidance } });
                        }}
                      />
                      {k}
                    </label>
                  ))}
                </div>
              )}

              {/* 话术版本选择 */}
              {model.stages.waitingPrompt?.variants && Object.keys(model.stages.waitingPrompt.variants).length > 1 && (
                <div className="flex items-center gap-2 mb-2 pb-2 border-b border-slate-100">
                  <span className="font-medium text-indigo-700">话术版本：</span>
                  {Object.keys(model.stages.waitingPrompt.variants).map(k => (
                    <label key={k} className="flex items-center gap-1 cursor-pointer">
                      <input 
                        type="radio" 
                        name="waitingPromptVariant"
                        checked={model.stages.waitingPrompt.currentKey === k}
                        onChange={() => {
                          const newWaitingPrompt = { ...model.stages.waitingPrompt.variants[k], variants: model.stages.waitingPrompt.variants, currentKey: k };
                          setModel({ ...model, stages: { ...model.stages, waitingPrompt: newWaitingPrompt } });
                        }}
                      />
                      {k}
                    </label>
                  ))}
                </div>
              )}

              {/* 反馈版本选择 */}
              {Object.keys(model.stages.feedback).length > 0 && 
               Object.values(model.stages.feedback).some(fb => fb.variants && Object.keys(fb.variants).length > 1) && (
                <div className="flex items-start gap-2 mb-2 pb-2 border-b border-slate-100">
                  <span className="font-medium text-indigo-700 whitespace-nowrap">反馈版本：</span>
                  <div className="flex flex-col gap-1">
                    {Object.entries(model.stages.feedback).map(([fbKey, fb]) => {
                      if (!fb.variants || Object.keys(fb.variants).length <= 1) return null;
                      return (
                        <div key={fbKey} className="flex items-center gap-2">
                          <span className="text-slate-500 w-4">{fbKey}:</span>
                          {Object.keys(fb.variants).map(k => (
                            <label key={k} className="flex items-center gap-1 cursor-pointer">
                              <input 
                                type="radio" 
                                name={`feedbackVariant_${fbKey}`}
                                checked={fb.currentKey === k}
                                onChange={() => {
                                  const newFb = { ...fb.variants[k], text: fb.text, variants: fb.variants, currentKey: k };
                                  setModel({
                                    ...model,
                                    stages: {
                                      ...model.stages,
                                      feedback: { ...model.stages.feedback, [fbKey]: newFb }
                                    }
                                  });
                                }}
                              />
                              {k}
                            </label>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={options.playTail} onChange={(e) => setOpt('playTail', e.target.checked)} />
                反馈后继续播节点尾段
              </label>
              
              <div className="flex items-center gap-2 py-1">
                <span className="font-medium text-slate-700">等待态播放逻辑：</span>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input 
                    type="radio" 
                    name="waitingMode" 
                    checked={options.waitingMode === 'pingpong'} 
                    onChange={() => setOpt('waitingMode', 'pingpong')} 
                  />
                  来回乒乓(默认)
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input 
                    type="radio" 
                    name="waitingMode" 
                    checked={options.waitingMode === 'loop'} 
                    onChange={() => setOpt('waitingMode', 'loop')} 
                  />
                  播完回头
                </label>
              </div>

              <div className="text-xs text-slate-500">
                插等待话术：走满「等待轮次」= {model.question.等待轮次 ?? 0} 轮后插一次
                {!model.stages.waitingPrompt && '（本节点无话术片段，不插）'}
              </div>
              <label className="flex items-center justify-between gap-2">
                退场阈值(s)
                <input type="number" min="0" step="0.5" value={options.exitThresholdSec}
                  onChange={(e) => setOpt('exitThresholdSec', parseFloat(e.target.value) || 0)}
                  className="w-20 px-2 py-1 border border-slate-300 rounded text-sm" />
              </label>
              <p className="text-[11px] text-slate-400 -mt-1">选项后：距 0 ≤ 阈值则倒放回 0 再进反馈；&gt; 阈值直接跳出接反馈</p>
              <div className="flex gap-2">
                <label className="flex-1 flex items-center justify-between gap-1">最小降速
                  <input type="number" min="0.1" max="1" step="0.05" value={options.minSpeed}
                    onChange={(e) => setOpt('minSpeed', parseFloat(e.target.value) || 0.7)}
                    className="w-16 px-2 py-1 border border-slate-300 rounded text-sm" />
                </label>
                <label className="flex-1 flex items-center justify-between gap-1">最大降速
                  <input type="number" min="0.1" max="1" step="0.05" value={options.maxSpeed}
                    onChange={(e) => setOpt('maxSpeed', parseFloat(e.target.value) || 0.95)}
                    className="w-16 px-2 py-1 border border-slate-300 rounded text-sm" />
                </label>
              </div>
            </div>
          </>
        )}
      </div>

      {/* 右栏：播放舞台 */}
      <div className="flex-1 min-w-0">
        {model && model.nodeVideoUrl
          ? <NodePlayer key={raw} model={model} options={options} />
          : <div className="h-full flex items-center justify-center text-slate-400">上传或粘贴 output.json 开始</div>}
      </div>
    </div>
  )
}
