/** 等待相位叠加在 canvas 上的题目 + 选项按钮。只渲染传入的选项 key。 */
export default function OptionOverlay({ question, optionKeys, onSelect, disabled }) {
  return (
    <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/80 to-transparent">
      {question?.题目 && (
        <p className="text-white text-base font-medium mb-3 drop-shadow">{question.题目}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {optionKeys.map((key) => (
          <button
            key={key}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(key)}
            className="px-4 py-2 rounded-lg bg-white/90 hover:bg-white text-slate-800 text-sm font-medium shadow disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <span className="font-bold mr-1.5 text-indigo-600">{key}</span>
            <span className="text-slate-600">{question?.选项反馈?.[key] ?? ''}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
