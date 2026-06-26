/** 把 worker 回填后的 output.json 归一化成播放器用的模型。纯函数，不做 IO / 不改写 URL。 */

const WINDOW_MS = 20000 // clip 取节点前后各 20s（与 test/full-test 默认 --window-sec 一致）

function okAssetUrl(stageNode) {
  // stageNode 形如 { status, result:{ asset_url } } 或 { vid2vid:{ status, result } }
  if (!stageNode) return null
  if (stageNode.status === 'success' && stageNode.result?.asset_url) {
    return stageNode.result.asset_url
  }
  return null
}

function vid2vidNode(itemNode) {
  return itemNode?.vid2vid || null
}

function extractVariants(stageNode) {
  if (!stageNode) return null
  const variants = {}
  
  // 1. 如果它自己就是一个合法的任务对象（旧版结构）
  const directUrl = okAssetUrl(stageNode)
  if (directUrl) variants['默认'] = { url: directUrl }
  
  // 2. 如果包含 before_60s / after_60s 结构
  if (stageNode['before_60s']) {
    const url = okAssetUrl(stageNode['before_60s'])
    if (url) variants['before_60s'] = { url }
  }
  if (stageNode['after_60s']) {
    const url = okAssetUrl(stageNode['after_60s'])
    if (url) variants['after_60s'] = { url }
  }
  
  const keys = Object.keys(variants)
  if (keys.length === 0) return null
  
  // 默认顺序：默认 > before_60s > after_60s > 其他
  const defaultKey = keys.includes('默认') ? '默认' : (keys.includes('before_60s') ? 'before_60s' : keys[0])
  
  return {
    ...variants[defaultKey],
    variants,
    currentKey: defaultKey
  }
}

export function parseConfig(raw) {
  const stagesRaw = raw?.['各个阶段的输出playload'] || {}
  const q = raw?.['题干'] || {}
  const warnings = []

  const nodeTimeMs = typeof raw?.node_time_ms === 'number' ? raw.node_time_ms : 0
  const nodeMarkMs = Math.min(nodeTimeMs, WINDOW_MS)

  const idleNode = stagesRaw['等待态']
  
  // 提取所有可能存在的等待态视频，供外部切换
  let defaultIdleUrl = null
  let defaultDuration = null
  const idleVariants = {}

  if (idleNode) {
    // 情况1：直接是任务对象
    const directUrl = okAssetUrl(idleNode)
    if (directUrl) {
      idleVariants['默认'] = { url: directUrl, durationMs: idleNode.result?.duration_ms ?? null }
    }
    
    // 情况2：包含嵌套结构
    if (idleNode['节点帧']) {
      const url = okAssetUrl(idleNode['节点帧'])
      if (url) idleVariants['节点帧'] = { url, durationMs: idleNode['节点帧'].result?.duration_ms ?? null }
    }
    if (idleNode['参考帧']) {
      const url = okAssetUrl(idleNode['参考帧'])
      if (url) idleVariants['参考帧'] = { url, durationMs: idleNode['参考帧'].result?.duration_ms ?? null }
    }
  }

  // 取一个默认的等待态（优先取“默认”，其次“节点帧”，最后“参考帧”）
  const idleKeys = Object.keys(idleVariants)
  const defaultIdleKey = idleKeys.includes('默认') ? '默认' : (idleKeys.includes('节点帧') ? '节点帧' : idleKeys[0])
  
  const idle = defaultIdleKey ? { 
    ...idleVariants[defaultIdleKey],
    variants: idleVariants,       // 把所有可用变体抛出去
    currentKey: defaultIdleKey 
  } : null

  const guidance = extractVariants(vid2vidNode(stagesRaw.guidance))
  const waitingPrompt = extractVariants(vid2vidNode(stagesRaw.waiting))

  const feedback = {}
  const fbRaw = stagesRaw.feedback || {}
  const optText = q['选项反馈'] || {}
  for (const key of Object.keys(fbRaw)) {
    const fbObj = extractVariants(vid2vidNode(fbRaw[key]))
    if (fbObj) {
      feedback[key] = { ...fbObj, text: optText[key] ?? null }
    }
  }

  if (!raw?.node_video_url) warnings.push('缺少 node_video_url（无法加载底视频）')
  if (!raw?.bbox) warnings.push('缺少 bbox（无法合成片段）')
  if (!guidance) warnings.push('缺少引导语片段')
  if (!idle) warnings.push('缺少等待态片段')
  if (Object.keys(feedback).length === 0) warnings.push('缺少任何反馈语片段')

  return {
    nodeVideoUrl: raw?.node_video_url ?? null,
    bbox: raw?.bbox ?? null,
    nodeMarkMs,
    question: {
      引导语: q['引导语'] ?? null,
      题目: q['题目'] ?? null,
      选项反馈: { A: null, B: null, C: null, D: null, ...optText },
      等待轮次: q['等待轮次'] ?? 0,
      等待话术: q['等待话术'] ?? null,
    },
    stages: { idle, guidance, feedback, waitingPrompt },
    warnings,
  }
}
